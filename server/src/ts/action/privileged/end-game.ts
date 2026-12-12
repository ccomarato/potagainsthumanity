import * as Event from "../../event.js";
import * as GameEnded from "../../events/game-event/game-ended.js";
import type * as Lobby from "../../lobby.js";
import type * as Handler from "../handler.js";
import type { Privileged } from "../privileged.js";
import * as Actions from "./../actions.js";

/**
 * End the current game.
 */
export interface EndGame {
  action: "EndGame";
}

class EndGameActions extends Actions.Implementation<
  Privileged,
  EndGame,
  "EndGame",
  Lobby.Lobby
> {
  protected readonly name = "EndGame";

  protected handle: Handler.Custom<EndGame, Lobby.Lobby> = (
    _auth,
    lobby,
    _action,
  ) => {
    if (lobby.game === undefined || lobby.game.winner !== undefined) {
      // If we are asked to end a game that isn't started or is already ended,
      // just forget it.
      return {};
    }
    const winners = lobby.game.end();
    return {
      lobby,
      events: [Event.targetAll(GameEnded.of(...winners))],
    };
  };
}

export const actions = new EndGameActions();
