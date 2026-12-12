import { InvalidActionError } from "../../errors/validation.js";
import * as Event from "../../event.js";
import * as PlayerPresenceChanged from "../../events/game-event/player-presence-changed.js";
import * as round from "../../games/game/round.js";
import type * as Lobby from "../../lobby.js";
import * as change from "../../lobby/change.js";
import * as Actions from "../actions.js";
import type { GameAction } from "../game-action.js";
import type * as Handler from "../handler.js";
import * as CloseVoting from "../../games/game/close-voting.js";
import * as AiAct from "../../timeout/ai-act.js";
import { dealWithLostPlayer } from "./set-presence.js";

/**
 * A player asks to enforce the soft time limit for the game.
 */
export interface EnforceTimeLimit {
  action: "EnforceTimeLimit";
  round: string;
  stage: round.Stage;
}

class EnforceTimeLimitAction extends Actions.Implementation<
  GameAction,
  EnforceTimeLimit,
  "EnforceTimeLimit",
  Lobby.WithActiveGame
> {
  protected readonly name = "EnforceTimeLimit";

  protected handle: Handler.Custom<EnforceTimeLimit, Lobby.WithActiveGame> = (
    auth,
    lobby,
    action,
    server,
  ) => {
    const game = lobby.game;
    const stages = game.rules.stages;
    if (stages.timeLimitMode === "Hard") {
      // Time limits are automatically enforced, so we don't need to do anything.
      return {};
    }
    const gameRound = game.round;
    if (
      gameRound.id.toString() !== action.round ||
      gameRound.stage !== action.stage ||
      !round.isTimed(gameRound)
    ) {
      return {};
    }
    const waitingFor = gameRound.waitingFor();
    if (waitingFor === null) {
      // We are done.
      return {};
    }
    // Any live player can enforce the time limit.
    const enforcer = lobby.users[auth.uid];
    if (
      enforcer === undefined ||
      enforcer.role !== "Player" ||
      enforcer.presence !== "Joined" ||
      enforcer.control !== "Human"
    ) {
      throw new InvalidActionError(
        "Only a live player can enforce the time limit.",
      );
    }
    if (!gameRound.timedOut) {
      throw new InvalidActionError("Round stage timer not done.");
    }
    // #NoHobo: enforcing during voting closes the vote with
    // whatever likes are in.
    if (
      gameRound.stage === "Judging" &&
      game.rules.houseRules.noHobo !== undefined
    ) {
      const closed = CloseVoting.closeVoting(lobby, game, gameRound);
      return {
        lobby,
        events: closed.events,
        timeouts: [
          ...closed.timeouts,
          ...AiAct.voteReactions(
            lobby,
            game.rules.houseRules.rando.current,
            gameRound.id,
            closed.winner,
          ),
        ],
      };
    }
    if (gameRound.stage === "Playing") {
      // Enforcing during Playing moves straight to judging (or
      // revealing, if enabled) with whatever was submitted — no
      // grace-period wait. Players who did not submit are marked
      // away and removed from this round.
      const events = [];
      for (const playerId of waitingFor) {
        const player = game.players[playerId];
        if (player !== undefined) {
          player.presence = "Away";
          events.push(Event.targetAll(PlayerPresenceChanged.away(playerId)));
        }
        gameRound.players.delete(playerId);
      }
      const continuation =
        stages.revealing === undefined
          ? gameRound.skipToJudging(game)
          : gameRound.advance(game);
      if (continuation === undefined) {
        // Nobody submitted; there is nothing to judge.
        const next = game.startNewRound(server, lobby);
        return {
          lobby,
          events: [...events, ...(next.events ?? [])],
          timeouts: next.timeouts,
        };
      }
      game.round = continuation.round;
      return {
        lobby,
        events: [...events, ...(continuation.events ?? [])],
        timeouts: continuation.timeouts,
      };
    }
    return change.reduce(waitingFor, lobby as Lobby.WithActiveGame, (l, p) =>
      dealWithLostPlayer(server, l, p),
    );
  };
}

export const actions = new EnforceTimeLimitAction();
