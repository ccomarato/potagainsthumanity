import wu from "wu";

import type * as Decks from "../games/cards/decks.js";
import type * as Source from "../games/cards/source.js";
import { Game } from "../games/game.js";
import * as Rando from "../games/rules/rando.js";
import * as AiAct from "../timeout/ai-act.js";
import type { Lobby } from "../lobby.js";
import type { Change } from "../lobby/change.js";
import type { GameCode } from "../lobby/game-code.js";
import type { ServerState } from "../server-state.js";
import * as Task from "../task.js";

export class StartGame extends Task.TaskBase<Decks.Templates[]> {
  private readonly decks: Iterable<Source.External>;

  public constructor(gameCode: GameCode, decks: Iterable<Source.External>) {
    super(gameCode);
    this.decks = decks;
  }

  protected async begin(server: ServerState): Promise<Decks.Templates[]> {
    return Promise.all(
      wu(this.decks).map((deck) =>
        server.sources.resolver(server.cache, deck).templates(),
      ),
    );
  }

  protected resolve(
    lobby: Lobby,
    work: Decks.Templates[],
    server: ServerState,
  ): Change {
    if (lobby.game !== undefined && lobby.game.winner === undefined) {
      // If we have an existing game that isn't finished, we don't try and
      // start a new one.
      return {};
    }

    // Give the game its own copy of the rules so mutable house-rule
    // state from one game cannot leak into the lobby config or the
    // next game. Rando stays shared because it tracks lobby AI users.
    const rules = structuredClone(lobby.config.rules);
    rules.houseRules.rando = lobby.config.rules.houseRules.rando;
    if (rules.houseRules.winnersPick !== undefined) {
      delete rules.houseRules.winnersPick.roundWinner;
    }
    if (rules.houseRules.happyEnding !== undefined) {
      delete rules.houseRules.happyEnding.inFinalRound;
    }

    // A game needs at least three players in the lobby, at least
    // one of them live. The owner is prompted to add virtual
    // players or wait if the table is short-handed; virtual
    // players only join on their own once a game is running.
    const joinedPlayers = Object.values(lobby.users).filter(
      (u) => u.presence === "Joined" && u.role === "Player",
    );
    const rando = lobby.config.rules.houseRules.rando;
    const configuredVirtuals = Math.max(
      rando.desired ?? 0,
      rando.current.length,
    );
    const joinedVirtuals = joinedPlayers.filter(
      (u) => u.control === "Computer",
    ).length;
    const effectivePlayers =
      joinedPlayers.length +
      Math.max(0, configuredVirtuals - joinedVirtuals);
    if (
      effectivePlayers < 3 ||
      !joinedPlayers.some((u) => u.control === "Human")
    ) {
      return {};
    }

    // Virtual players join now, at Start Game — not while the
    // owner is still picking them in settings.
    const randoEvents = [...Rando.materialize(lobby, rando)];

    const lobbyGame = Game.start(work, lobby.users, rules);

    const { events, timeouts } = lobbyGame.startRound(
      server,
      true,
      lobbyGame.round,
    );

    lobby.game = lobbyGame;

    return {
      lobby,
      events: [...randoEvents, ...(events ?? [])],
      timeouts: [
        ...(timeouts ?? []),
        ...AiAct.soloLiveTimeouts(
          lobby,
          rules.houseRules.rando.current,
          lobbyGame.round.id,
        ),
        // Ambient general trash talk for the life of this game.
        ...AiAct.ambientTimeouts(lobby),
      ],
    };
  }

  // This is super unlikely timing-wise, and if it happens, the user just has
  // to click start again. They'll live.
  public static *discover(
    _gameCode: GameCode,
    _lobby: Lobby,
    // eslint-disable-next-line @typescript-eslint/no-empty-function
  ): Iterable<StartGame> {}
}
