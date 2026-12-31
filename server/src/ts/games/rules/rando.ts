import type { RegisterUser } from "../../action/initial/register-user.js";
import * as Event from "../../event.js";
import * as ChatMessage from "../../events/lobby-event/chat-message.js";
import * as PresenceChanged from "../../events/lobby-event/presence-changed.js";
import * as Lobby from "../../lobby.js";
import type * as User from "../../user.js";
import * as Util from "../../util.js";
import type { Hand } from "../cards/hand.js";
import * as Player from "../player.js";
import * as TrashTalk from "./trash-talk.js";

/**
 * The maximum number of AI players allowed in a single game.
 */
export const max = 3;

/**
 * The default name for an AI.
 */
export const aiName = "Retard In Boy’s Room";

/**
 * Lines a virtual player may say the moment they join, by name.
 * One is picked at random each game.
 */
export const joinGreetings: { [name: string]: string[] } = {
  "Pope Leo XIV": ["Time for Pope Stuff! \u{1F64C}\u{1F3FC}"],
  "Paul Stanley": [
    "WOO! HOW YA DOIN’, PEOPLE!",
    "The rollercoaster is about to begin.",
  ],
  Ozzy: ["Let the madness begin!"],
  "The Big Thropper": ["Hello, Baaaaaaaaaby!"],
};

export const aiNames = new Set([
  "Mr. Rake Da Leaves",
  "Herb Bread",
  "Jack Noseworthy",
  "Gerardo",
  "Tito Blackwell",
  "Dickie Poncho",
  "Lou Rawls",
  "Tom Jones",
  "Pope Leo XIV",
  "Paul Anka",
  "Pitbull",
  "George Michael",
  "Tooj",
  "Diminutive Andrew",
  "Nicardo Joñez",
  "The Big Thropper",
  "Verdine White",
  "Barry White",
  "Dave Mustaine",
  "Josh Todd",
  "Paul Stanley",
  "Gene Simmons",
  "Bruce Kulick",
  "Nikki Sixx",
  "Ozzy",
]);

/**
 * The internal model of the Rando house rule.
 */
export interface Rando {
  /**
   * The ids of active AI players in the game.
   */
  current: User.Id[];
  /**
   * The names or ids of potential AI players that are not currently active in
   * the game.
   */
  unused: (User.Id | RegisterUser)[];
  /**
   * Names the owner explicitly picked (Advanced selector). Empty
   * or absent means fully random selection.
   */
  selected?: string[];
  /**
   * How many virtual players the owner configured. They are not
   * added to the lobby until the game starts, so picking names
   * in settings never ghosts anyone.
   */
  desired?: number;
}

/**
 * The public view of the Rando house rule.
 */
export interface Public {
  /**
   * The number of AI players to add to the game.
   * @TJS-type integer
   * @minimum 1
   * @maximum 3
   */
  number: number;
  /**
   * Virtual players the owner explicitly wants in the game, by
   * name. Any remaining slots fill randomly as usual.
   */
  names?: string[];
}

/**
 * Get the public view of the given internal model.
 */
export const censor = (rando: Rando): Public | undefined => {
  const number = Math.max(rando.desired ?? 0, rando.current.length);
  return number > 0
    ? {
        number,
        ...(rando.selected !== undefined && rando.selected.length > 0
          ? { names: rando.selected }
          : {}),
      }
    : undefined;
};

const isId = (ai: User.Id | RegisterUser): ai is User.Id =>
  typeof ai === "string";

export const createIfNeeded = (
  inLobby: Lobby.Lobby,
  ai: User.Id | RegisterUser,
): { user: User.Id; events: Iterable<Event.Distributor> } => {
  if (isId(ai)) {
    return {
      user: ai,
      events: [
        Event.targetAll(
          PresenceChanged.joined(ai, inLobby.users[ai] as User.User),
        ),
      ],
    };
  } else {
    return Lobby.addUser(inLobby, ai, "Player", (user) => ({
      ...user,
      control: "Computer",
    }));
  }
};

function* add(
  inLobby: Lobby.Lobby,
  config: Rando,
  number: number,
  preferred: string[] = [],
): Iterable<Event.Distributor> {
  // A virtual player may never share a name with someone already
  // in the game, so candidates whose name is taken by an existing
  // player are passed over. They stay in the pool, so the name
  // becomes available again if that player is no longer around
  // when a later virtual player is added.
  const taken = new Set(
    Object.values(inLobby.users).map((u) => u.name.trim().toLowerCase()),
  );
  const nameOf = (ai: User.Id | RegisterUser): string | undefined =>
    isId(ai) ? inLobby.users[ai]?.name : ai.name;
  const usable = config.unused
    .filter((ai) => isId(ai) || !taken.has(ai.name.trim().toLowerCase()))
    .sort((a, b) => {
      const ai = preferred.indexOf(nameOf(a) ?? "");
      const bi = preferred.indexOf(nameOf(b) ?? "");
      return (ai < 0 ? preferred.length : ai) - (bi < 0 ? preferred.length : bi);
    });
  const chosen: typeof usable = [];
  for (const ai of usable) {
    if (chosen.length >= number) {
      break;
    }
    const name = isId(ai) ? inLobby.users[ai]?.name : ai.name;
    const duplicate = chosen.some(
      (other) =>
        (isId(other) ? inLobby.users[other]?.name : other.name) === name,
    );
    if (!duplicate) {
      chosen.push(ai);
    }
  }
  config.unused = config.unused.filter((ai) => !chosen.includes(ai));
  const added = chosen.map((ai) => createIfNeeded(inLobby, ai));
  for (const { user, events } of added) {
    const userData = inLobby.users[user] as User.User;
    userData.presence = "Joined";
    config.current.push(user);
    yield* events;
    const greetings = joinGreetings[userData.name];
    if (greetings !== undefined && greetings.length > 0) {
      const greeting = greetings[
        Math.floor(Math.random() * greetings.length)
      ] as string;
      const message = ChatMessage.of(user, userData.name, greeting);
      inLobby.chat = [...(inLobby.chat ?? []), message].slice(-100);
      yield Event.targetAll(message);
    }
  }
}

/**
 * Create an empty model.
 *
 * Every candidate name, including the default, goes through the same
 * shuffle, so the first AI added is a random pick from the whole pool
 * rather than always the default name.
 */
export const empty: () => Rando = () => ({
  current: [],
  // The whole pool stays available, shuffled, so names are drawn
  // at random and a name taken by a live player can be skipped
  // without running dry. The cap is enforced when adding.
  // Pope Leo XIV is a well-developed virtual player, so he gets
  // extra entries in the pool and joins games more often.
  unused: Util.shuffled([
    aiName,
    ...aiNames,
    "Pope Leo XIV",
    "Pope Leo XIV",
  ]).map((name) => ({ name })),
});

/**
 * Create an initial model given some defaults.
 */
export const create = (_inLobby: Lobby.Lobby, initial?: Public): Rando => {
  const config = empty();
  // Virtual players join when the game starts, not when the
  // lobby is created or settings change.
  config.desired = initial === undefined ? 0 : Math.min(initial.number, max);
  config.selected =
    initial?.names !== undefined && initial.names.length > 0
      ? initial.names
      : undefined;
  return config;
};

/**
 * Add the configured virtual players to the lobby. Called when
 * the owner presses Start Game.
 */
export function* materialize(
  inLobby: Lobby.Lobby,
  config: Rando,
): Iterable<Event.Distributor> {
  yield* change(inLobby, config, {
    number: config.desired ?? config.current.length,
    ...(config.selected !== undefined ? { names: config.selected } : {}),
  });
}

/**
 * Change the internal model to match the given public representation.
 */
export function* change(
  inLobby: Lobby.Lobby,
  config: Rando,
  changeTo?: Public,
  defer = false,
): Iterable<Event.Distributor> {
  const want = Math.min(changeTo !== undefined ? changeTo.number : 0, max);
  config.desired = want;
  const valid = new Set([aiName, ...aiNames]);
  const selected = [...new Set(changeTo?.names ?? [])]
    .filter((name) => valid.has(name))
    .slice(0, want);
  config.selected = selected.length > 0 ? selected : undefined;
  if (defer) {
    // Setting up (no running game): just record the choice.
    // Virtuals are added at Start Game, so nobody ghosts.
    return null;
  }
  const nameOfCurrent = (ai: User.Id): string =>
    inLobby.users[ai]?.name ?? "";
  // Explicitly picked players who aren't in yet get added first;
  // if that would exceed the count, unpicked virtuals make room.
  const missing = selected.filter(
    (name) => !config.current.some((ai) => nameOfCurrent(ai) === name),
  );
  if (missing.length > 0) {
    const overflow = config.current.length + missing.length - want;
    if (overflow > 0) {
      const removable = config.current.filter(
        (ai) => !selected.includes(nameOfCurrent(ai)),
      );
      const removed = removable.slice(removable.length - overflow);
      config.current = config.current.filter((ai) => !removed.includes(ai));
      for (const ai of removed) {
        const user = inLobby.users[ai] as User.User;
        user.presence = "Left";
        yield Event.targetAll(PresenceChanged.left(ai, "Left"));
      }
      config.unused.splice(0, 0, ...removed);
    }
    yield* add(inLobby, config, missing.length, missing);
  }
  const have = config.current.length;
  if (want === have) {
    return null;
  }
  if (want > have) {
    yield* add(inLobby, config, want - have, selected);
  } else if (have > want) {
    const toRemove = have - want;
    // Unpicked virtuals leave before explicitly picked ones.
    const ordered = [...config.current].sort((a, b) => {
      const aPicked = selected.includes(nameOfCurrent(a)) ? 1 : 0;
      const bPicked = selected.includes(nameOfCurrent(b)) ? 1 : 0;
      return aPicked - bPicked;
    });
    const removed = ordered.slice(ordered.length - toRemove);
    config.current = config.current.filter((ai) => !removed.includes(ai));
    for (const ai of removed) {
      const user = inLobby.users[ai] as User.User;
      user.presence = "Left";
      yield Event.targetAll(PresenceChanged.left(ai, "Left"));
    }
    config.unused.splice(0, 0, ...removed);
  }
}

/**
 * The minimum number of active players a round needs. If live
 * players leaving or going away drops a game below this at the
 * start of a round, virtual players join automatically to make
 * up the numbers (up to the cap), and stay for the rest of the
 * game even if the live players return.
 */
export const minPlayers = 3;

/** Deal a virtual player into a running game. */
export const dealIn = (
  game: {
    players: { [id: string]: Player.Player };
    playerOrder: User.Id[];
    decks: { responses: { draw: (n: number) => Hand } };
    rules: { handSize: number };
  },
  ai: User.Id,
): void => {
  if (game.players[ai] === undefined) {
    game.players[ai] = Player.initial(
      game.decks.responses.draw(game.rules.handSize),
    );
  }
  if (!game.playerOrder.includes(ai)) {
    game.playerOrder.push(ai);
  }
};

/**
 * Add virtual players until at least `minPlayers` active players
 * are ready for a round, announcing each arrival in game chat.
 * Pass the running game when topping up between rounds, or
 * undefined when topping up before a game starts.
 */
export function* topUp(
  inLobby: Lobby.Lobby,
  config: Rando,
  game:
    | {
        players: { [id: string]: Player.Player };
        playerOrder: User.Id[];
        decks: { responses: { draw: (n: number) => Hand } };
        rules: { handSize: number };
      }
    | undefined,
): Iterable<Event.Distributor> {
  const activeCount = (): number =>
    Object.entries(inLobby.users).filter(([id, user]) => {
      if (user.presence !== "Joined" || user.role !== "Player") {
        return false;
      }
      if (game === undefined) {
        return true;
      }
      const player = game.players[id];
      return player !== undefined && player.presence === "Active";
    }).length;

  while (activeCount() < minPlayers && config.current.length < max) {
    const before = config.current.length;
    yield* change(inLobby, config, {
        number: config.current.length + 1,
        ...(config.selected !== undefined ? { names: config.selected } : {}),
      });
    if (config.current.length === before) {
      // No usable name left in the pool; play short-handed rather
      // than spin.
      break;
    }
    const ai = config.current[config.current.length - 1] as User.Id;
    if (game !== undefined) {
      dealIn(game, ai);
    }
    const name = (inLobby.users[ai] as User.User).name;
    const message = ChatMessage.of(
      ai,
      name,
      `${name} has joined the game because there aren't enough players.`,
    );
    inLobby.chat = [...(inLobby.chat ?? []), message].slice(-100);
    yield Event.targetAll(message);
    if (TrashTalk.chanceFor(name, 0.4)) {
      const trash = ChatMessage.of(
        ai,
        name,
        TrashTalk.line(name, "join", inLobby),
      );
      inLobby.chat = [...(inLobby.chat ?? []), trash].slice(-100);
      yield Event.targetAll(trash);
    }
  }
}
