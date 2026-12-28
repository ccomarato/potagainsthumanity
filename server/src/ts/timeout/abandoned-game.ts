import * as Event from "../event.js";
import * as GameEnded from "../events/game-event/game-ended.js";
import type * as Timeout from "../timeout.js";

/**
 * How long the last live player may stay disconnected before the
 * game is automatically ended.
 */
export const abandonAfterMs = 15 * 60 * 1000;

/**
 * Indicates the game should be ended if every live player has been
 * disconnected for the full grace period. Scheduled when the last
 * connected human disconnects (or leaves) during a game; a human
 * rejoining clears the clock, so this does nothing if anyone is
 * back, and reschedules itself if it fires early.
 */
export interface AbandonedGame {
  timeout: "AbandonedGame";
}

export const of = (): AbandonedGame => ({
  timeout: "AbandonedGame",
});

export const after = (): Timeout.After => ({
  timeout: of(),
  after: abandonAfterMs,
});

export const handle: Timeout.Handler<AbandonedGame> = (
  _server,
  _timeout,
  _gameCode,
  lobby,
) => {
  const game = lobby.game;
  if (game === undefined || game.winner !== undefined) {
    return {};
  }
  const humanConnected = Object.values(lobby.users).some(
    (u) => u.control === "Human" && u.connection === "Connected",
  );
  if (humanConnected) {
    delete lobby.humansGoneSince;
    return { lobby };
  }
  const goneSince = lobby.humansGoneSince;
  if (goneSince === undefined) {
    // Nobody recorded when the humans left; start the clock now
    // rather than ending a game someone may be about to rejoin.
    lobby.humansGoneSince = Date.now();
    return { lobby, timeouts: [after()] };
  }
  const remaining = goneSince + abandonAfterMs - Date.now();
  if (remaining > 0) {
    return {
      timeouts: [{ timeout: of(), after: remaining }],
    };
  }
  const winners = game.end();
  delete lobby.humansGoneSince;
  return {
    lobby,
    events: [Event.targetAll(GameEnded.of(...winners))],
  };
};
