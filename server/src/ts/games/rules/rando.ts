import type { RegisterUser } from "../../action/initial/register-user.js";
import * as Event from "../../event.js";
import * as ChatMessage from "../../events/lobby-event/chat-message.js";
import type { Hand } from "../cards/hand.js";
import * as Player from "../player.js";
import * as PresenceChanged from "../../events/lobby-event/presence-changed.js";
import * as Lobby from "../../lobby.js";
import type * as User from "../../user.js";
import * as Util from "../../util.js";

/**
 * The maximum number of AI players allowed in a single game.
 */
export const max = 3;

/**
 * The default name for an AI.
 */
export const aiName = "Retard In Boy’s Room";

export const aiNames = new Set([
  "Mr. Rake Da Leaves",
  "Herb Bread",
  "Jack Noseworthy",
  "Gerardo",
  "Tito Blackwell",
  "Dickie Poncho",
  "Lou Rawls",
  "Tom Jones",
  "Marco Mendoza",
  "Velvet Insane",
  "Pope Leo XIV",
  "Paul Anka",
  "Pitbull",
  "George Michael",
  "Raymundo",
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
}

/**
 * Get the public view of the given internal model.
 */
export const censor = (rando: Rando): Public | undefined =>
  rando.current.length > 0 ? { number: rando.current.length } : undefined;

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
): Iterable<Event.Distributor> {
  const added = config.unused
    .splice(0, number)
    .map((ai) => createIfNeeded(inLobby, ai));
  for (const { user, events } of added) {
    const userData = inLobby.users[user] as User.User;
    userData.presence = "Joined";
    config.current.push(user);
    yield* events;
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
  unused: Util.shuffled([aiName, ...aiNames])
    .slice(0, max)
    .map((name) => ({ name })),
});

/**
 * Create an initial model given some defaults.
 */
export const create = (inLobby: Lobby.Lobby, initial?: Public): Rando => {
  const number = initial === undefined ? 0 : initial.number;
  const config = empty();
  // We intentionally ignore the events because we are creating the lobby here, so there won't be any clients connected yet.
  add(inLobby, config, number);
  return config;
};

/**
 * Change the internal model to match the given public representation.
 */
export function* change(
  inLobby: Lobby.Lobby,
  config: Rando,
  changeTo?: Public,
): Iterable<Event.Distributor> {
  const want = Math.min(changeTo !== undefined ? changeTo.number : 0, max);
  const have = config.current.length;
  if (want === have) {
    return null;
  }
  if (want > have) {
    yield* add(inLobby, config, want - have);
  } else if (have > want) {
    const toRemove = have - want;
    const removed = config.current.splice(
      config.current.length - toRemove,
      toRemove,
    );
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
    yield* change(inLobby, config, { number: config.current.length + 1 });
    const ai = config.current[config.current.length - 1] as User.Id;
    if (game !== undefined) {
      dealIn(game, ai);
    }
    const name = (inLobby.users[ai] as User.User).name;
    const message = ChatMessage.of(
      ai,
      name,
      `${name} has joined the game because there weren't enough players.`,
    );
    inLobby.chat = [...(inLobby.chat ?? []), message].slice(-100);
    yield Event.targetAll(message);
  }
}
