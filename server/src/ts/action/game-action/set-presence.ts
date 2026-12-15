import { InvalidActionError } from "../../errors/validation.js";
import * as Event from "../../event.js";
import * as PlayerPresenceChanged from "../../events/game-event/player-presence-changed.js";
import type * as Player from "../../games/player.js";
import type * as Lobby from "../../lobby.js";
import type { ConstrainedChange } from "../../lobby/change.js";
import type { ServerState } from "../../server-state.js";
import type * as User from "../../user.js";
import * as Util from "../../util.js";
import type * as GameAction from "../game-action.js";
import type * as Handler from "../handler.js";
import * as Actions from "./../actions.js";

/**
 * A player asks to set themself as away.
 */
export interface SetPresence {
  action: "SetPresence";
  presence: Player.Presence;
}

export const dealWithLostPlayer = (
  server: ServerState,
  lobby: Lobby.WithActiveGame,
  playerId: User.Id,
  markAway = true,
): ConstrainedChange<Lobby.WithActiveGame> => {
  const game = lobby.game;

  const player = game.players[playerId];
  if (player === undefined) {
    throw new InvalidActionError("Must be a player.");
  }
  // An enforced time limit only removes the player from this
  // round; it does not mark them away, so they can play again
  // as soon as the next round starts.
  if (markAway) {
    player.presence = "Away";
  }

  const invalidateRoundResult =
    game.round.czar === playerId ? game.startNewRound(server, lobby) : {};

  const removeFromRoundResult = game.round.players.has(playerId)
    ? game.removeFromRound(playerId, server)
    : {};

  return {
    lobby,
    events: [
      ...(markAway
        ? [Event.targetAll(PlayerPresenceChanged.away(playerId))]
        : []),
      ...(invalidateRoundResult.events !== undefined
        ? invalidateRoundResult.events
        : []),
    ],
    timeouts: [
      ...(invalidateRoundResult.timeouts !== undefined
        ? invalidateRoundResult.timeouts
        : []),
      ...(removeFromRoundResult.timeouts !== undefined
        ? removeFromRoundResult.timeouts
        : []),
    ],
  };
};

class SetPresenceActions extends Actions.Implementation<
  GameAction.GameAction,
  SetPresence,
  "SetPresence",
  Lobby.WithActiveGame
> {
  protected readonly name = "SetPresence";

  protected handle: Handler.Custom<SetPresence, Lobby.WithActiveGame> = (
    auth,
    lobby,
    action,
    server,
  ) => {
    const game = lobby.game;
    const playerId = auth.uid;
    const player = game.players[playerId];
    if (player === undefined) {
      throw new InvalidActionError("Must be a player to set away.");
    }

    if (player.presence !== action.presence) {
      player.presence = action.presence;

      if (player.presence === "Away") {
        return dealWithLostPlayer(server, lobby, playerId);
      } else if (player.presence === "Active") {
        const unpause = game.paused ? game.startNewRound(server, lobby) : {};

        return {
          lobby,
          events: [
            Event.targetAll(PlayerPresenceChanged.back(playerId)),
            ...(unpause.events !== undefined ? unpause.events : []),
          ],
          timeouts: unpause.timeouts,
        };
      } else {
        Util.assertNever(player.presence);
      }
    } else {
      return {};
    }
  };
}

export const actions = new SetPresenceActions();
