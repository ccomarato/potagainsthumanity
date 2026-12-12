import * as Event from "../event.js";
import * as PlayRevealed from "../events/game-event/play-revealed.js";
import * as PlaySubmitted from "../events/game-event/play-submitted.js";
import * as RoundFinished from "../events/game-event/round-finished.js";
import * as Card from "../games/cards/card.js";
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

/** Prompts a computer Head Hobo uses when it must write its own call. */
const customPrompts: Card.Part[][][] = [
  [["Behold: ", {}]],
  [["The Head Hobo demands ", {}]],
  [["Nothing says class like ", {}]],
  [["Coming soon to a theater near you: ", {}]],
];

export const handle: Timeout.Handler<AiAct> = (server, timeout, _gameCode, lobby) => {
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
      const slotCount = Card.slotCount(round.call);
      const play = Util.shuffled(player.hand).slice(0, slotCount);
      round.plays.push({
        id: Play.id(),
        play,
        playedBy: timeout.user,
        revealed: false,
        likes: [],
      });
      return {
        lobby,
        events: [Event.targetAll(PlaySubmitted.of(timeout.user))],
        timeouts: Util.asOptionalIterable(
          FinishedPlaying.ifNeeded(game.rules, round),
        ),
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
      return { lobby, events, timeouts };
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
      const winningPlay = pick(round.plays);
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
        ],
      };
    }
    default:
      return {};
  }
};
