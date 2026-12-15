import * as Event from "../../event.js";
import * as CloseVoting from "../../games/game/close-voting.js";
import * as AiAct from "../../timeout/ai-act.js";
import * as PlayLiked from "../../events/game-event/play-liked.js";
import type * as Play from "../../games/cards/play.js";
import type * as Round from "../../games/game/round.js";
import type { Player } from "../../games/player.js";
import type * as Lobby from "../../lobby.js";
import * as Actions from "../actions.js";
import type { GameAction } from "../game-action.js";
import type * as Handler from "../handler.js";

/**
 * A player or spectator likes a play.
 */
export interface Like {
  action: "Like";
  play: Play.Id;
}

class LikeActions extends Actions.Implementation<
  GameAction,
  Like,
  "Like",
  Lobby.WithActiveGame
> {
  protected readonly name = "Like";

  protected handle: Handler.Custom<Like, Lobby.WithActiveGame> = (
    auth,
    lobby,
    action,
  ) => {
    if (
      lobby.game.round.isInStage<
        Round.Revealing | Round.Judging | Round.Complete
      >(action, "Revealing", "Judging", "Complete")
    ) {
      const cRound = lobby.game.round;
      const target = cRound.plays.find((p) => p.id === action.play);
      // #NoHobo: a like during Judging is a vote. One vote per
      // person, movable until voting closes. Spectators may vote
      // too, but voting only waits on the players who submitted;
      // when they have all voted, the round is decided.
      if (
        lobby.game.rules.houseRules.noHobo !== undefined &&
        cRound.stage === "Judging"
      ) {
        const voter = lobby.users[auth.uid];
        if (
          target === undefined ||
          target.playedBy === auth.uid ||
          voter === undefined ||
          voter.presence !== "Joined"
        ) {
          return {};
        }
        for (const play of cRound.plays) {
          play.likes = play.likes.filter((id) => id !== auth.uid);
        }
        target.likes.push(auth.uid);
        if (CloseVoting.allVoted(cRound)) {
          const closed = CloseVoting.closeVoting(lobby, lobby.game, cRound);
          return {
            lobby,
            events: [
              Event.targetAll(PlayLiked.of(action.play, auth.uid)),
              ...closed.events,
            ],
            timeouts: [
              ...closed.timeouts,
              ...AiAct.voteReactions(
                lobby,
                lobby.game.rules.houseRules.rando.current,
                cRound.id,
                closed.winner,
              ),
            ],
          };
        }
        return {
          lobby,
          events: [Event.targetAll(PlayLiked.of(action.play, auth.uid))],
        };
      }
      if (
        target !== undefined &&
        target.playedBy !== auth.uid &&
        target.likes.find((id) => id === auth.uid) === undefined
      ) {
        // Likes before judging are tallied into the player's total
        // when the round is judged; likes after the round completes
        // count immediately. Counting both places double-counted.
        if (lobby.game.round.stage === "Complete") {
          (lobby.game.players[target.playedBy] as Player).likes += 1;
        }
        target.likes.push(auth.uid);
        const events =
          lobby.game.round.stage === "Complete"
            ? [Event.targetAll(PlayLiked.of(action.play))]
            : [];
        return {
          lobby,
          events,
        };
      } else {
        return {};
      }
    } else {
      return {};
    }
  };
}

export const actions = new LikeActions();
