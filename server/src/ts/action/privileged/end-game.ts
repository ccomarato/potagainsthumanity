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
    // The owner explicitly ending the game tears the lobby down:
    // it leaves the public list and takes no new joins. This is
    // distinct from a game ending naturally at the score limit,
    // where players may hang out on the final page.
    lobby.tornDown = true;
    if (lobby.game === undefined || lobby.game.winner !== undefined) {
      return { lobby };
    }
    const winners = lobby.game.end();
    return {
      lobby,
      events: [Event.targetAll(GameEnded.of(...winners))],
    };
  };
}

export const actions = new EndGameActions();
