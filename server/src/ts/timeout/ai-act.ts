import * as Event from "../event.js";
import { ContentDatabase } from "../database/database.js";
import * as ChatMessage from "../events/lobby-event/chat-message.js";
import * as TrashTalk from "../games/rules/trash-talk.js";
import * as Personality from "../games/rules/personality.js";
import type * as Lobby from "../lobby.js";
import type * as Change from "../lobby/change.js";
import * as PlayRevealed from "../events/game-event/play-revealed.js";
import * as PlaySubmitted from "../events/game-event/play-submitted.js";
import * as CardDiscarded from "../events/game-event/card-discarded.js";
import * as RoundFinished from "../events/game-event/round-finished.js";
import * as Card from "../games/cards/card.js";
import * as CloseVoting from "../games/game/close-voting.js";
import * as PlayLiked from "../events/game-event/play-liked.js";
import * as Play from "../games/cards/play.js";
import type * as Timeout from "../timeout.js";
import * as Util from "../util.js";
import * as FinishedPlaying from "./finished-playing.js";
import * as FinishedRevealing from "./finished-revealing.js";
import * as RoundStart from "./round-start.js";

/**
 * A computer player (the Retard In Boy's Room rule) taking its turn.
 *
 * Computer players have no connection, so nobody sends actions for
 * them. Instead, whenever a stage begins that needs something from
 * a computer player — submitting a play, picking a call, revealing
 * plays, judging — an AiAct is scheduled a few seconds out, and
 * this handler performs the same state transition the matching
 * human action would (see the Submit, PickCall, Reveal, and Judge
 * actions). The handler re-checks the game state when it fires:
 * the round may have moved on, the computer player may have been
 * removed in settings, or the game may have ended, in which case
 * it does nothing (or cleans up after a removed player).
 */
export interface AiAct {
  timeout: "AiAct";
  user: string;
  round: number;
  /** If set, the virtual player says this in game chat instead of acting. */
  say?: string;
  /** If set, the virtual player trash-talks for this situation instead of acting. */
  saySituation?: TrashTalk.Situation;
  /** If set, stay silent if the game has ended by the time this fires. */
  sayOnlyInGame?: boolean;
  /**
   * If set, this is an ambient general-trash-talk tick carrying
   * its chain token (see ambientTimeouts); `user`/`round` unused.
   */
  ambient?: number;
  /**
   * Address-reply chain depth of this spoken line: 0 for ordinary
   * trash talk, 1-2 for replies to being addressed by name. A
   * line at depth 2 never triggers another address reply.
   */
  hop?: number;
}

export const of = (user: string, round: number): AiAct => ({
  timeout: "AiAct",
  user,
  round,
});

/** Schedule a computer player to act after a human-ish delay. */
export const after = (
  user: string,
  round: number,
  minMs: number,
  maxMs: number,
): Timeout.After => ({
  timeout: of(user, round),
  after: Math.floor(minMs + Math.random() * (maxMs - minMs)),
});

const pick = <T>(items: readonly T[]): T =>
  items[Math.floor(Math.random() * items.length)] as T;

/** Schedule a virtual player to trash-talk for a situation. */
export const saySituationAfter = (
  user: string,
  round: number,
  situation: TrashTalk.Situation,
  minMs: number,
  maxMs: number,
): Timeout.After => ({
  timeout: { ...of(user, round), saySituation: situation },
  after: Math.floor(minMs + Math.random() * (maxMs - minMs)),
});

/**
 * Ambient general trash talk: while a game is running, a joined
 * virtual player drops one of their general lines every so often,
 * unprompted — general lines should not have to wait for a win,
 * a loss, or a Head Hobo moment to surface. One self-rescheduling
 * chain per lobby, roughly one line every 90-150 seconds across
 * all virtual players combined, so chat stays lively, not spammy.
 *
 * The chain carries a token: starting a new game (Play again)
 * registers a fresh token, so a tick left over from the previous
 * game sees a stale token and dies silently instead of doubling
 * the rate. The chain also stops on its own once the game is
 * over; while no human is connected (or the game is paused) it
 * keeps ticking silently so it can resume when someone returns.
 */
// The chain token lives on the lobby (persisted JSON), not keyed
// by the lobby object: under Postgres each operation rehydrates a
// fresh object, so an object-keyed token never matched and the
// chain died on its first tick. Random token so a stale tick from
// before a restart cannot match a new game's chain.
const newAmbientChain = (): number => Math.floor(Math.random() * 2 ** 31);

const ambientAfter = (
  chain: number,
  minMs: number,
  maxMs: number,
): Timeout.After => ({
  timeout: { timeout: "AiAct", user: "", round: -1, ambient: chain },
  after: Math.floor(minMs + Math.random() * (maxMs - minMs)),
});

/** Start the ambient chain for a newly started game. */
export const ambientTimeouts = (lobby: Lobby.Lobby): Timeout.After[] => {
  const chain = newAmbientChain();
  lobby.ambientChain = chain;
  // Fresh game: virtual lines retire per game, so reset the set.
  lobby.usedVirtualLines = [];
  // First line sooner, so a fresh game feels alive.
  return [ambientAfter(chain, 30000, 60000)];
};

/** Speaker weight follows the same chat-rate tiers as reactions. */
const ambientWeight = (name: string): number => TrashTalk.talkRate(name);

/**
 * No virtual player speaks twice in a row: whoever spoke last in
 * chat sits out until some other player (live or virtual) speaks,
 * or the game ends.
 */
const spokeLast = (lobby: Lobby.Lobby, user: string): boolean => {
  const chat = lobby.chat ?? [];
  return chat.length > 0 && chat[chat.length - 1]?.user === user;
};

const handleAmbient = (
  chain: number,
  lobby: Lobby.Lobby,
): Change.Change => {
  if (lobby.ambientChain !== chain) {
    // Stale tick from a previous game in this lobby; chain over.
    return {};
  }
  const game = lobby.game;
  if (game === undefined || game.winner !== undefined) {
    // Game over (or gone): do not reschedule, do not leak.
    delete lobby.ambientChain;
    return { lobby };
  }
  const next = [ambientAfter(chain, 90000, 150000)];
  const humanConnected = Object.values(lobby.users).some(
    (u) => u.control === "Human" && u.connection === "Connected",
  );
  if (!humanConnected || game.paused) {
    return { timeouts: next };
  }
  const joined = game.rules.houseRules.rando.current.filter(
    (id) =>
      lobby.users[id]?.presence === "Joined" &&
      lobby.users[id]?.control === "Computer",
  );
  // Weighted pick, retrying other virtuals if the first pick has
  // no fresh general lines left (retired lines stay retired).
  const candidates = joined.filter((id) => !spokeLast(lobby, id));
  while (candidates.length > 0) {
    const weights = candidates.map((id) =>
      ambientWeight(lobby.users[id]?.name ?? ""),
    );
    let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
    let index = candidates.length - 1;
    for (let i = 0; i < candidates.length; i++) {
      roll -= weights[i] as number;
      if (roll <= 0) {
        index = i;
        break;
      }
    }
    const speaker = candidates.splice(index, 1)[0] as string;
    const name = lobby.users[speaker]?.name ?? speaker;
    const text = TrashTalk.line(name, "general", lobby);
    if (text !== "") {
      const message = ChatMessage.of(speaker, name, text);
      lobby.chat = [...(lobby.chat ?? []), message].slice(-100);
      return {
        lobby,
        events: [Event.targetAll(message)],
        timeouts: [
          ...next,
          ...addressReplyTimeouts(lobby, speaker, text, 0),
          ...spokenReactionTimeouts(
            lobby,
            speaker,
            name,
            text,
            game.round.id,
          ),
        ],
      };
    }
  }
  return { timeouts: next };
};

/**
 * Direct-address replies: name a joined virtual player in chat —
 * full name, distinctive first name, or a known alias — and they
 * talk back with a general line. Applies to live players naming
 * a virtual and to virtuals naming each other, capped at two
 * hops so a chain cannot run away, with a per-virtual cooldown
 * so repeated name-drops do not turn into spam.
 *
 * First names match anywhere on a word boundary, no @ or
 * punctuation required: in game chat, "gene" means Gene. The
 * cost is the odd false positive ("herb" the noun, a pope verse
 * mentioning Paul), which reads as comedy and is cooldown-bound.
 * If both Pauls are at the table, "Paul" gets both of them.
 */
const addressAliases: { [name: string]: string[] } = {
  "Retard In Boy’s Room": ["retard"],
  "Mr. Rake Da Leaves": ["rake"],
  "Pope Leo XIV": ["pope", "leo"],
  "Diminutive Andrew": ["andrew"],
  "The Big Thropper": ["thropper", "throp"],
};

/** Surnames distinctive enough to count as address on their own. */
const addressSurnames = new Set([
  "noseworthy",
  "blackwell",
  "poncho",
  "rawls",
  "anka",
  "jonez",
  "mustaine",
  "stanley",
  "simmons",
  "kulick",
]);

const normalizeForAddress = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/’/g, "'");

const addressForms = (name: string): string[] => {
  const normalized = normalizeForAddress(name);
  const parts = normalized.split(/\s+/);
  const forms = new Set<string>([normalized]);
  for (const alias of addressAliases[name] ?? []) {
    forms.add(alias);
  }
  const first = parts[0] as string;
  if (first.length >= 3 && first !== "the" && first !== "mr.") {
    forms.add(first);
  }
  const last = parts[parts.length - 1] as string;
  if (addressSurnames.has(last)) {
    forms.add(last);
  }
  return [...forms];
};

/** Joined virtual players named in `text`, excluding the sender. */
export const addressedVirtuals = (
  lobby: Lobby.Lobby,
  sender: string,
  text: string,
): string[] => {
  const haystack = normalizeForAddress(text);
  return Object.entries(lobby.users)
    .filter(
      ([id, u]) =>
        id !== sender && u.control === "Computer" && u.presence === "Joined",
    )
    .filter(([, u]) =>
      addressForms(u.name).some((form) =>
        new RegExp(
          `(?<![a-z0-9])${form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`,
        ).test(haystack),
      ),
    )
    .map(([id]) => id);
};

/** Last address reply per virtual, stored on the lobby JSON. */
const ADDRESS_COOLDOWN_MS = 20000;
const ADDRESS_MAX_HOP = 2;
const ADDRESS_MAX_RESPONDERS = 3;

/**
 * Replies from virtuals addressed in a chat message. `hop` is
 * the chain depth of the message being answered (0 for a live
 * player's message or ordinary trash talk).
 */
/**
 * Scripted answer to an exact line just spoken (Paul's pope
 * line -> Pope Leo XIV; Paul's pistol line -> LOVE GUN), fired
 * only if a responder is actually at the table. Speak-time, so
 * a line suppressed by the no-two-in-a-row rule triggers
 * nothing.
 */
const spokenReactionTimeouts = (
  lobby: Lobby.Lobby,
  speaker: string,
  speakerName: string,
  text: string,
  round: number,
): Timeout.After[] => {
  const trigger = TrashTalk.reactions.find(
    (r) => r.speaker === speakerName && r.spoken === text,
  );
  if (trigger === undefined) {
    return [];
  }
  const candidates = Object.entries(lobby.users)
    .filter(
      ([id, u]) =>
        id !== speaker && u.control === "Computer" && u.presence === "Joined",
    )
    .filter(([, u]) =>
      Array.isArray(trigger.responder)
        ? trigger.responder.includes(u.name)
        : u.name === trigger.responder,
    )
    .map(([id]) => id);
  if (candidates.length === 0) {
    return [];
  }
  const reaction = TrashTalk.exactReactionFor(speakerName, text, lobby);
  if (reaction === undefined) {
    return [];
  }
  return [
    {
      timeout: {
        ...of(pick(candidates), round),
        say: reaction.text,
        sayOnlyInGame: round >= 0,
        hop: 2,
      },
      after: Math.floor(2500 + Math.random() * 2500),
    },
  ];
};

export const addressReplyTimeouts = (
  lobby: Lobby.Lobby,
  sender: string,
  text: string,
  hop: number,
): Timeout.After[] => {
  if (hop >= ADDRESS_MAX_HOP) {
    return [];
  }
  const senderName = lobby.users[sender]?.name ?? "";
  const exactTrigger = TrashTalk.reactions.find(
    (r) => r.speaker === senderName && r.spoken === text,
  );
  const addressed = addressedVirtuals(lobby, sender, text).filter(
    (id) =>
      exactTrigger === undefined ||
      (Array.isArray(exactTrigger.responder)
        ? !exactTrigger.responder.includes(lobby.users[id]?.name ?? "")
        : lobby.users[id]?.name !== exactTrigger.responder),
  );
  if (addressed.length === 0) {
    return [];
  }
  const now = Date.now();
  const cooldowns = new Map(Object.entries(lobby.addressCooldowns ?? {}));
  const timeouts: Timeout.After[] = [];
  for (const id of addressed.slice(0, ADDRESS_MAX_RESPONDERS)) {
    if (now - (cooldowns.get(id) ?? 0) < ADDRESS_COOLDOWN_MS) {
      continue;
    }
    const name = lobby.users[id]?.name ?? id;
    // Own general lines first; fall back to reply lines when
    // every general line is retired for this game.
    const line =
      TrashTalk.line(name, "general", lobby) ||
      TrashTalk.line(name, "reply", lobby);
    if (line === "") {
      continue;
    }
    cooldowns.set(id, now);
    timeouts.push(
      sayAfter(
        id,
        lobby.game?.round.id ?? -1,
        line,
        2000 + timeouts.length * 2500,
        4500 + timeouts.length * 2500,
        hop + 1,
      ),
    );
  }
  lobby.addressCooldowns = Object.fromEntries(cooldowns);
  return timeouts;
};

/**
 * Trash talk when the game ends: a winning virtual player gloats,
 * or a losing one is bitter about it. At most one line.
 */
export const gameEndTimeouts = (
  lobby: Lobby.Lobby,
  virtuals: string[],
  winners: string[],
): Timeout.After[] => {
  const joined = virtuals.filter(
    (id) => lobby.users[id]?.presence === "Joined",
  );
  const virtualWinner = joined.find((id) => winners.includes(id));
  if (virtualWinner !== undefined) {
    if (!TrashTalk.chance(0.6)) {
      return [];
    }
    const name = lobby.users[virtualWinner]?.name ?? virtualWinner;
    return [
      sayAfter(virtualWinner, -1, TrashTalk.line(name, "winGame", lobby), 1500, 4000),
    ];
  }
  if (joined.length === 0 || !TrashTalk.chance(0.35)) {
    return [];
  }
  const bitter = pick(joined);
  const name = lobby.users[bitter]?.name ?? bitter;
  return [sayAfter(bitter, -1, TrashTalk.line(name, "loseGame", lobby), 1500, 4000)];
};

/** Trash talk after a #NoHobo tie: nobody got the point. */
export const tieTimeouts = (
  lobby: Lobby.Lobby,
  virtuals: string[],
  round: number,
): Timeout.After[] => {
  const joined = virtuals.filter(
    (id) => lobby.users[id]?.presence === "Joined",
  );
  if (joined.length === 0) {
    return [];
  }
  const speaker = pick(joined);
  const name = lobby.users[speaker]?.name ?? speaker;
  if (!TrashTalk.chanceFor(name, 0.25)) {
    return [];
  }
  return [
    sayAfter(speaker, round, TrashTalk.line(name, "tieRound", lobby), 1500, 4000),
  ];
};

/** Reactions to a closed #NoHobo vote. */
export const voteReactions = (
  lobby: Lobby.Lobby,
  virtuals: string[],
  round: number,
  winner: string | undefined,
  winningText?: string,
): Timeout.After[] =>
  winner === undefined
    ? tieTimeouts(lobby, virtuals, round)
    : reactionTimeouts(lobby, virtuals, round, winner, winningText);

/**
 * When exactly one live player remains at a table with virtual
 * players, one of them always says so.
 */
export const soloLiveTimeouts = (
  lobby: Lobby.Lobby,
  virtuals: string[],
  round: number,
): Timeout.After[] => {
  const live = Object.values(lobby.users).filter(
    (u) =>
      u.control === "Human" && u.presence === "Joined" && u.role === "Player",
  );
  const joinedVirtuals = virtuals.filter(
    (id) => lobby.users[id]?.presence === "Joined",
  );
  if (live.length !== 1 || joinedVirtuals.length === 0) {
    return [];
  }
  // Whoever spoke last (e.g. a join greeting) sits out as the
  // first speaker: their line would be suppressed by the
  // no-two-in-a-row rule, leaving the congregate answer
  // replying to a line nobody saw.
  const eligible = joinedVirtuals.filter((id) => !spokeLast(lobby, id));
  const speaker = pick(eligible.length > 0 ? eligible : joinedVirtuals);
  const name = (live[0] as { name: string }).name;
  // Christopher, 2026-12-27: Bruce Kulick walks alone too,
  // whichever side of the exchange he is on.
  const opener =
    lobby.users[speaker]?.name === "Bruce Kulick"
      ? `You're the only live player, ${name}? Like a hobo, you were born to walk alone. I also walk alone. Can't you see?`
      : `You're the only live player, ${name}? Like a hobo, you were born to walk alone!`;
  const timeouts = [sayAfter(speaker, round, opener, 2000, 4000)];
  // A second virtual player always answers the first.
  const others = joinedVirtuals.filter((id) => id !== speaker);
  if (others.length > 0) {
    const speakerName = (lobby.users[speaker] as { name: string }).name;
    // Address the speaker by name; "Diminutive" is a descriptor,
    // not Andrew's first name, and "Mr." is a title, not Rake's.
    const firstName =
      speakerName === "Diminutive Andrew"
        ? "Andrew"
        : speakerName === "The Big Thropper"
          ? "Throp"
          : speakerName === "Mr. Rake Da Leaves"
            ? "Rake"
            : speakerName.split(" ")[0];
    const responder = pick(others);
    // Christopher, 2026-12-27: Bruce Kulick walks alone too.
    const answer =
      lobby.users[responder]?.name === "Bruce Kulick"
        ? `${firstName}, I walk alone, too. Does that make me a hobo? 🤔`
        : `${firstName}, don't you know that hobos congregate?`;
    timeouts.push(
      sayAfter(
        responder,
        round,
        answer,
        4500,
        7000,
        // Terminal: the line names the first speaker, but the
        // exchange ends here — they do not answer back.
        2,
      ),
    );
  }
  return timeouts;
};

/** Schedule a virtual player to say something in game chat. */
export const sayAfter = (
  user: string,
  round: number,
  text: string,
  minMs: number,
  maxMs: number,
  hop?: number,
): Timeout.After => ({
  timeout: { ...of(user, round), say: text, hop },
  after: Math.floor(minMs + Math.random() * (maxMs - minMs)),
});

/**
 * Append a response-trigger line (TrashTalk.reactions) after a
 * virtual player talks: if another joined virtual is scripted to
 * answer this speaker in this situation, they fire back a few
 * seconds later, provided the game is still running then.
 */
const withReaction = (
  lobby: Lobby.Lobby,
  joined: string[],
  round: number,
  speaker: string,
  speakerName: string,
  situation: TrashTalk.Situation,
  spokenText: string,
  spoken: Timeout.After[],
): Timeout.After[] => {
  // Exact-line triggers fire at speak time (spokenReactionTimeouts);
  // scheduling-time reactions are the situation-only ones. Several
  // may match (Bruce and Paul both answering a Gene win): each
  // present responder rolls their chance, and at most one speaks.
  // Absent responders are checked before rolling, so their line
  // is not burned for the game.
  const options = TrashTalk.reactions
    .filter(
      (r) =>
        r.speaker === speakerName &&
        r.situation === situation &&
        r.spoken === undefined,
    )
    .map((trigger) => ({
      trigger,
      candidates: joined.filter(
        (id) =>
          id !== speaker &&
          (Array.isArray(trigger.responder)
            ? trigger.responder.includes(lobby.users[id]?.name ?? "")
            : lobby.users[id]?.name === trigger.responder),
      ),
    }))
    .filter(
      ({ trigger, candidates }) =>
        candidates.length > 0 &&
        (!trigger.requiresSpeakerLine || spokenText !== "") &&
        (trigger.chance === undefined || Math.random() < trigger.chance),
    );
  if (options.length === 0) {
    return spoken;
  }
  const { trigger, candidates } = pick(options);
  const text = TrashTalk.reactionText(trigger, lobby);
  if (text === undefined) {
    return spoken;
  }
  return [
    ...spoken,
    {
      timeout: {
        ...of(pick(candidates), round),
        say: text,
        sayOnlyInGame: true,
        // Terminal: the line names the speaker, but the scripted
        // bit ends here rather than starting an address chain.
        hop: 2,
      },
      // After the speaker's 1.5-4s line, so it reads as a reply;
      // sooner when the speaker stayed silent.
      after:
        spoken.length > 0
          ? Math.floor(4500 + Math.random() * 2500)
          : Math.floor(2000 + Math.random() * 2000),
    },
  ];
};

/**
 * Trash-talk reactions to a round result: the winning virtual
 * player gloats, or a losing one complains. At most one line.
 */
export const reactionTimeouts = (
  lobby: Lobby.Lobby,
  virtuals: string[],
  round: number,
  winner: string,
  winningText?: string,
): Timeout.After[] => {
  const joined = virtuals.filter(
    (id) => lobby.users[id]?.presence === "Joined",
  );
  if (joined.length === 0) {
    return [];
  }
  if (joined.includes(winner)) {
    const name = lobby.users[winner]?.name ?? winner;
    // The winner may stay silent and still draw a scripted
    // reaction (Bruce on a Gene win), so the reaction check
    // runs either way.
    const text = TrashTalk.chanceFor(name, 0.2)
      ? TrashTalk.line(name, "winRound", lobby)
      : "";
    return withReaction(
      lobby,
      joined,
      round,
      winner,
      name,
      "winRound",
      text,
      text === "" ? [] : [sayAfter(winner, round, text, 1500, 4000)],
    );
  }
  const complainer = pick(joined);
  const name = lobby.users[complainer]?.name ?? complainer;
  // React to the actual winning card when it gives them something
  // specific to say; otherwise fall back to a situation line.
  const specific =
    winningText === undefined
      ? undefined
      : Personality.reactionToWinningCard(name, winningText);
  if (specific !== undefined) {
    if (!TrashTalk.chanceFor(name, 0.35)) {
      return [];
    }
    return withReaction(lobby, joined, round, complainer, name, "loseRound", specific, [
      sayAfter(complainer, round, specific, 1500, 4000),
    ]);
  }
  if (!TrashTalk.chanceFor(name, 0.15)) {
    return [];
  }
  const text = TrashTalk.line(name, "loseRound", lobby);
  if (text === "") {
    return [];
  }
  return withReaction(lobby, joined, round, complainer, name, "loseRound", text, [
    sayAfter(complainer, round, text, 1500, 4000),
  ]);
};

/**
 * A small grudge: a player who has won either of the last two
 * rounds gets slightly down-weighted when a virtual player judges
 * or votes. Rivalry, not rigging — the factor is mild and the
 * randomness stays in charge.
 */
const grudgeFactor = (
  game: { history: { winner?: string }[] },
  playedBy: string,
): number =>
  game.history.slice(0, 2).some((past) => past.winner === playedBy)
    ? 0.75
    : 1;

/** Plain text of a Black Card, slots shown as blanks. */
const callText = (call: Card.Call): string =>
  call.parts
    .map((parts) =>
      parts
        .map((part) =>
          typeof part === "string"
            ? part
            : "text" in part
              ? part.text
              : "____",
        )
        .join(""),
    )
    .join(" ");

/** Whether a White Card is (partly) an italic title. */
const isTitle = (card: Card.Response): boolean =>
  typeof card.text !== "string" &&
  card.text.some(
    (segment) => typeof segment !== "string" && segment.style === "Em",
  );

/** Prompts a computer Head Hobo uses when it must write its own call. */
const customPrompts: Card.Part[][][] = [
  [["Behold: ", {}]],
  [["The Head Hobo demands ", {}]],
  [["Nothing says class like ", {}]],
  [["Coming soon to a theater near you: ", {}]],
];

export const handle: Timeout.Handler<AiAct> = (server, timeout, gameCode, lobby) => {
  if (timeout.ambient !== undefined) {
    return handleAmbient(timeout.ambient, lobby);
  }
  if (timeout.say !== undefined || timeout.saySituation !== undefined) {
    const speaker = lobby.users[timeout.user];
    const humanConnected = Object.values(lobby.users).some(
      (u) => u.control === "Human" && u.connection === "Connected",
    );
    if (
      speaker === undefined ||
      speaker.control !== "Computer" ||
      speaker.presence !== "Joined" ||
      !humanConnected ||
      (timeout.sayOnlyInGame === true &&
        (lobby.game === undefined || lobby.game.winner !== undefined)) ||
      spokeLast(lobby, timeout.user)
    ) {
      return {};
    }
    const text =
      timeout.say ??
      TrashTalk.line(speaker.name, timeout.saySituation as TrashTalk.Situation, lobby);
    if (text === "") {
      // Every fitting line is retired for this game; stay silent.
      return {};
    }
    const message = ChatMessage.of(timeout.user, speaker.name, text);
    lobby.chat = [...(lobby.chat ?? []), message].slice(-100);
    return {
      lobby,
      events: [Event.targetAll(message)],
      timeouts: [
        ...addressReplyTimeouts(lobby, timeout.user, text, timeout.hop ?? 0),
        ...spokenReactionTimeouts(
          lobby,
          timeout.user,
          speaker.name,
          text,
          timeout.round,
        ),
      ],
    };
  }
  const game = lobby.game;
  if (game === undefined || game.winner !== undefined) {
    return {};
  }
  const round = game.round;
  if (round.id !== timeout.round) {
    return {};
  }
  const user = lobby.users[timeout.user];
  if (user === undefined || user.control !== "Computer") {
    return {};
  }

  // Do not play to an empty room. If every human has disconnected,
  // wait and check again later instead of running the game (which
  // may have no score limit) forever with nobody watching.
  const humanConnected = Object.values(lobby.users).some(
    (u) => u.control === "Human" && u.connection === "Connected",
  );
  if (!humanConnected) {
    return { timeouts: [after(timeout.user, timeout.round, 30000, 30000)] };
  }

  const removed = user.presence === "Left";

  switch (round.stage) {
    case "Playing": {
      if (!round.players.has(timeout.user)) {
        return {};
      }
      if (round.plays.some((play) => play.playedBy === timeout.user)) {
        return {};
      }
      if (removed) {
        // Removed in settings while the round was waiting on them:
        // take them out of the round so it can finish.
        const result = game.removeFromRound(timeout.user, server);
        return { lobby, timeouts: result.timeouts };
      }
      const player = game.players[timeout.user];
      if (player === undefined) {
        return {};
      }
      // Occasionally Bushwick a card before playing, like a human
      // would: publicly discard a random White Card and draw a
      // replacement, then come back to submit a moment later.
      // Kept rare: at 15% a table of virtuals Bushwicked constantly.
      if (
        game.rules.houseRules.neverHaveIEver !== undefined &&
        player.hand.length > 0 &&
        Math.random() < 0.05
      ) {
        const card = pick(player.hand);
        const [replacement] = game.decks.responses.replace(card);
        player.hand[player.hand.findIndex((c) => c.id === card.id)] =
          replacement;
        server.database?.noteBushwick(gameCode, {
          playerName: user.name,
          isVirtual: true,
          roundNumber: round.id,
          discarded: ContentDatabase.discardedCardSeen(card),
          usedWildcard: false,
        });
        return {
          lobby,
          events: [
            Event.playerSpecificAddition(
              CardDiscarded.of(timeout.user, card),
              (to) => (timeout.user === to ? { replacement } : {}),
            ),
          ],
          timeouts: [after(timeout.user, round.id, 1500, 3500)],
        };
      }
      const slotCount = Card.slotCount(round.call);
      // Fit first, personality second: a card that answers the
      // Black Card beats an on-theme card that doesn't, but the
      // weighting keeps every card live.
      const black = callText(round.call);
      const play = Personality.weightedSample(
        player.hand,
        player.hand.map((card) =>
          Personality.choiceWeight(
            user.name,
            black,
            Card.responseText(card),
            isTitle(card),
          ),
        ),
        slotCount,
      );
      round.plays.push({
        id: Play.id(),
        play,
        playedBy: timeout.user,
        revealed: false,
        likes: [],
      });
      const timeouts: Timeout.After[] = [
        ...(Util.asOptionalIterable(
          FinishedPlaying.ifNeeded(game.rules, round),
        ) ?? []),
      ];
      if (TrashTalk.chanceFor(user.name, 0.04)) {
        timeouts.push(
          sayAfter(
            timeout.user,
            round.id,
            TrashTalk.line(user.name, "submit", lobby),
            500,
            2000,
          ),
        );
      }
      return {
        lobby,
        events: [Event.targetAll(PlaySubmitted.of(timeout.user))],
        timeouts,
      };
    }
    case "Starting": {
      if (round.czar !== timeout.user) {
        return {};
      }
      if (removed) {
        const result = game.startNewRound(server, lobby);
        return { lobby, ...result };
      }
      const choices = round.calls.filter((call) => !Card.isCustom(call));
      const chosen = choices.length > 0 ? pick(choices) : pick(round.calls);
      const fill = Card.isCustom(chosen) ? pick(customPrompts) : undefined;
      const { round: playing, events, timeouts } = round.advance(
        server,
        game,
        chosen.id,
        fill,
      );
      game.round = playing;
      return {
        lobby,
        events,
        timeouts: [
          ...(timeouts ?? []),
          ...(TrashTalk.chanceFor(user.name, 0.1)
            ? [
                sayAfter(
                  timeout.user,
                  round.id,
                  TrashTalk.line(user.name, "czarPick", lobby),
                  500,
                  1500,
                ),
              ]
            : []),
        ],
      };
    }
    case "Revealing": {
      if (round.czar !== timeout.user) {
        return {};
      }
      if (removed) {
        const result = game.startNewRound(server, lobby);
        return { lobby, ...result };
      }
      const next = round.plays.find((play) => !play.revealed);
      if (next === undefined) {
        return {};
      }
      next.revealed = true;
      const more = round.plays.some((play) => !play.revealed);
      return {
        lobby,
        events: [Event.targetAll(PlayRevealed.of(next.id, next.play))],
        timeouts: more
          ? [after(timeout.user, timeout.round, 1200, 2000)]
          : [FinishedRevealing.of(game.rules.stages)],
      };
    }
    case "Judging": {
      if (game.rules.houseRules.noHobo !== undefined) {
        // #NoHobo: the virtual player votes with its like, using
        // the same taste weighting as virtual judging.
        if (
          removed ||
          !round.plays.some((play) => play.playedBy === timeout.user) ||
          CloseVoting.hasVoted(round, timeout.user)
        ) {
          return {};
        }
        const candidates = round.plays.filter(
          (play) => play.playedBy !== timeout.user,
        );
        if (candidates.length === 0) {
          return {};
        }
        const weights = candidates.map((play) => {
          const text = play.play
            .map((card) => Card.responseText(card))
            .join(" ");
          return (
            (1 + Math.min(text.length, 80) / 80) *
            Personality.choiceWeight(user.name, callText(round.call), text) *
            grudgeFactor(game, play.playedBy)
          );
        });
        let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
        let choice = candidates[candidates.length - 1] as (typeof candidates)[number];
        for (let i = 0; i < candidates.length; i++) {
          roll -= weights[i] as number;
          if (roll <= 0) {
            choice = candidates[i] as (typeof candidates)[number];
            break;
          }
        }
        choice.likes.push(timeout.user);
        if (CloseVoting.allVoted(round)) {
          const closed = CloseVoting.closeVoting(lobby, game, round);
          return {
            lobby,
            events: [
              Event.targetAll(PlayLiked.of(choice.id)),
              ...closed.events,
            ],
            timeouts: [
              ...closed.timeouts,
              ...voteReactions(
                lobby,
                game.rules.houseRules.rando.current,
                round.id,
                closed.winner,
                closed.winner === undefined
                  ? undefined
                  : round.plays
                      .find((play) => play.playedBy === closed.winner)
                      ?.play.map((card) => Card.responseText(card))
                      .join(" + "),
              ),
            ],
          };
        }
        return {
          lobby,
          events: [Event.targetAll(PlayLiked.of(choice.id))],
        };
      }
      if (round.czar !== timeout.user) {
        return {};
      }
      if (removed) {
        const result = game.startNewRound(server, lobby);
        return { lobby, ...result };
      }
      if (round.plays.length === 0) {
        return {};
      }
      // A virtual Head Hobo has taste: plays other players liked
      // are much more likely to win, and longer, meatier cards get
      // a small edge. Still random enough to keep everyone honest.
      const weights = round.plays.map((play) => {
        const text = play.play
          .map((card) => Card.responseText(card))
          .join(" ");
        return (
          (1 + play.likes.length * 2 + Math.min(text.length, 80) / 80) *
          Personality.choiceWeight(user.name, callText(round.call), text) *
          grudgeFactor(game, play.playedBy)
        );
      });
      let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
      let winningPlay = round.plays[round.plays.length - 1] as (typeof round.plays)[number];
      for (let i = 0; i < round.plays.length; i++) {
        roll -= weights[i] as number;
        if (roll <= 0) {
          winningPlay = round.plays[i] as (typeof round.plays)[number];
          break;
        }
      }
      for (const play of round.plays) {
        if (play.likes.length > 0) {
          const player = game.players[play.playedBy];
          if (player !== undefined) {
            player.likes += play.likes.length;
          }
        }
      }
      const winner = game.players[winningPlay.playedBy];
      if (winner !== undefined) {
        winner.score += 1;
      }
      if (game.rules.houseRules.winnersPick) {
        game.rules.houseRules.winnersPick.roundWinner = winningPlay.playedBy;
      }
      const completedRound = round.advance(winningPlay.playedBy);
      game.round = completedRound;
      game.history.splice(0, 0, completedRound.public());
      return {
        lobby,
        events: [Event.targetAll(RoundFinished.of(completedRound))],
        timeouts: [
          {
            timeout: RoundStart.of(),
            after: game.rules.stages.judging.after * 1000,
          },
          ...reactionTimeouts(
            lobby,
            game.rules.houseRules.rando.current,
            round.id,
            winningPlay.playedBy,
            winningPlay.play
              .map((card) => Card.responseText(card))
              .join(" + "),
          ),
        ],
      };
    }
    default:
      return {};
  }
};
