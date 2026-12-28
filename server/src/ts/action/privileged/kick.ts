import { InvalidActionError } from "../../errors/validation.js";
import * as Event from "../../event.js";
import * as GameEnded from "../../events/game-event/game-ended.js";
import * as PresenceChanged from "../../events/lobby-event/presence-changed.js";
import type * as Lobby from "../../lobby.js";
import type { Change } from "../../lobby/change.js";
import type { ServerState } from "../../server-state.js";
import type * as Timeout from "../../timeout.js";
import * as AbandonedGame from "../../timeout/abandoned-game.js";
import * as AiAct from "../../timeout/ai-act.js";
import type * as User from "../../user.js";
import type * as Handler from "../handler.js";
import type { Privileged } from "../privileged.js";
import * as Actions from "./../actions.js";

/**
 * A player asks to leave the game.
 */
export interface Kick {
  action: "Kick";
  user: User.Id;
}

export const removeUser = (
  userId: User.Id,
  lobby: Lobby.Lobby,
  server: ServerState,
  leaveReason: PresenceChanged.LeaveReason,
): Change => {
  const user = lobby.users[userId] as User.User;
  user.presence = "Left";
  user.leaveReason = leaveReason;

  if (user.control === "Computer") {
    throw new InvalidActionError("Can't do this with AIs.");
  }

  // A kick blocks rejoining this lobby for 15 minutes (matched on
  // user id, display name, or hashed IP at join). The owner can
  // never be blocked. Leaving voluntarily blocks nothing.
  if (leaveReason === "Kicked" && userId !== lobby.owner) {
    const now = Date.now();
    lobby.kickBlocks = [
      ...(lobby.kickBlocks ?? []).filter((block) => block.expiresAt > now),
      {
        userId,
        name: user.name,
        ...(user.ipHash !== undefined ? { ipHash: user.ipHash } : {}),
        expiresAt: now + 15 * 60_000,
      },
    ];
  }


  const allEvents = [
    Event.targetAllAndPotentiallyClose(
      PresenceChanged.left(userId, leaveReason),
      (id) => id === userId,
    ),
  ];
  const allTimeouts: Timeout.After[] = [];

  const addResult = (eventsAndTimeouts: {
    events?: Iterable<Event.Distributor>;
    timeouts?: Iterable<Timeout.After>;
  }): void => {
    const { events, timeouts } = eventsAndTimeouts;
    if (events) {
      allEvents.push(...events);
    }
    if (timeouts) {
      allTimeouts.push(...timeouts);
    }
  };

  const game = lobby.game;
  if (game !== undefined && game.winner === undefined) {
    const humans = Object.values(lobby.users).filter(
      (u) => u.control === "Human",
    );
    if (!humans.some((u) => u.presence === "Joined")) {
      // That was the last live player: a game needs at least one,
      // so end it now with the current leader(s) as winner.
      const winners = game.end();
      allEvents.push(Event.targetAll(GameEnded.of(...winners)));
    } else {
      const player = game.players[userId];
      if (player !== undefined) {
        addResult(
          game.round.czar === userId ? game.startNewRound(server, lobby) : {},
        );

        addResult(
          game.round.players.has(userId)
            ? game.removeFromRound(userId, server)
            : {},
        );
      }
      // Down to one live player: a virtual player always says so.
      if (user.role === "Player") {
        allTimeouts.push(
        ...AiAct.soloLiveTimeouts(
          lobby,
          game.rules.houseRules.rando.current,
            game.round.id,
          ),
        );
      }
      if (!humans.some((u) => u.connection === "Connected")) {
        // Live players remain but none are connected: start the
        // grace period before the game is automatically ended.
        if (lobby.humansGoneSince === undefined) {
          lobby.humansGoneSince = Date.now();
        }
        allTimeouts.push(AbandonedGame.after());
      }
    }
  }

  return {
    lobby,
    events: allEvents,
    timeouts: allTimeouts,
  };
};

class KickActions extends Actions.Implementation<
  Privileged,
  Kick,
  "Kick",
  Lobby.Lobby
> {
  protected readonly name = "Kick";

  protected handle: Handler.Custom<Kick, Lobby.Lobby> = (
    auth,
    lobby,
    action,
    server,
  ) => removeUser(action.user, lobby, server, "Kicked");
}

export const actions = new KickActions();
