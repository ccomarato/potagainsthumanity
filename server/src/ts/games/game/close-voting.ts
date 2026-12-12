import * as Event from "../../event.js";
import * as RoundFinished from "../../events/game-event/round-finished.js";
import type * as Lobby from "../../lobby.js";
import type * as Timeout from "../../timeout.js";
import * as RoundStart from "../../timeout/round-start.js";
import type * as Game from "../game.js";
import type * as Round from "./round.js";

/**
 * #NoHobo voting: the voters are the players who submitted a
 * play this round. Each gets one like (their vote), movable
 * until voting closes.
 */
export const voters = (round: Round.Judging): Set<string> =>
  new Set(round.plays.map((play) => play.playedBy));

export const hasVoted = (round: Round.Judging, user: string): boolean =>
  round.plays.some((play) => play.likes.includes(user));

export const allVoted = (round: Round.Judging): boolean =>
  [...voters(round)].every((user) => hasVoted(round, user));

/**
 * Close #NoHobo voting: the play with the most likes wins the
 * Boner Point. A tie at the top (or no likes at all) awards no
 * point. Likes tally into each player's heart total either way.
 */
export const closeVoting = (
  lobby: Lobby.Lobby,
  game: Game.Game,
  round: Round.Judging,
): {
  events: Iterable<Event.Distributor>;
  timeouts: Iterable<Timeout.After>;
  winner: string | undefined;
} => {
  for (const play of round.plays) {
    if (play.likes.length > 0) {
      const player = game.players[play.playedBy];
      if (player !== undefined) {
        player.likes += play.likes.length;
      }
    }
  }
  const maxLikes = Math.max(0, ...round.plays.map((p) => p.likes.length));
  const top = round.plays.filter((p) => p.likes.length === maxLikes);
  const winner =
    maxLikes > 0 && top.length === 1 ? top[0]?.playedBy : undefined;
  if (winner !== undefined) {
    const player = game.players[winner];
    if (player !== undefined) {
      player.score += 1;
    }
  }
  const completedRound = round.advance(winner);
  game.round = completedRound;
  game.history.splice(0, 0, completedRound.public());
  return {
    events: [Event.targetAll(RoundFinished.of(completedRound))],
    timeouts: [
      {
        timeout: RoundStart.of(),
        after: game.rules.stages.judging.after * 1000,
      },
    ],
    winner,
  };
};
