import {
  InvalidActionError,
  RateLimitedError,
} from "../errors/validation.js";
import * as Event from "../event.js";
import * as ReportReceived from "../events/user-event/report-received.js";
import type * as Lobby from "../lobby.js";
import * as RateLimit from "../util/rate-limit.js";
import * as Actions from "./actions.js";
import type * as Handler from "./handler.js";
import type { Action } from "../action.js";

/** The only report categories (Christopher, 2026-12-28). */
export type ReportReason = "Harassment" | "Hate speech" | "Spam";

/**
 * A player reports another player. Silent: stored for the admin
 * page only; the reported player is never notified.
 */
export interface ReportPlayer {
  action: "ReportPlayer";
  user: string;
  reason: ReportReason;
  note?: string;
}

const REASONS: readonly string[] = ["Harassment", "Hate speech", "Spam"];
const MAX_NOTE_LENGTH = 500;

/** One report per reporter per reported player per game. */
const reportedPairs = new Set<string>();

const plainText = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(plainText).join("");
  if (value !== null && typeof value === "object") {
    const record = value as { text?: unknown; parts?: unknown };
    if (record.text !== undefined) return plainText(record.text);
    if (record.parts !== undefined) return plainText(record.parts);
  }
  return "";
};

/**
 * Context snapshot captured only because a report was filed:
 * the reported player's recent chat messages and custom cards
 * visible in this game (hand wildcards, played wildcards, and a
 * custom Black Card they are judging).
 */
const contextOf = (lobby: Lobby.Lobby, userId: string): unknown => {
  const chat = (lobby.chat ?? [])
    .filter((message) => message.user === userId)
    .slice(-20)
    .map((message) => message.text);
  const customCards: string[] = [];
  const game = lobby.game;
  if (game !== undefined) {
    const player = game.players[userId];
    for (const card of player?.hand ?? []) {
      if ((card.source as { source?: string }).source === "Custom") {
        const text = plainText(card.text).trim();
        if (text) customCards.push(text);
      }
    }
    const round = game.round;
    if ("call" in round && round.czar === userId) {
      if ((round.call.source as { source?: string }).source === "Custom") {
        const text = plainText(round.call.parts).trim();
        if (text) customCards.push(text);
      }
    }
    const plays =
      "plays" in round && Array.isArray(round.plays) ? round.plays : [];
    for (const play of plays) {
      if (play.playedBy !== userId) continue;
      for (const card of play.play ?? []) {
        if ((card.source as { source?: string }).source === "Custom") {
          const text = plainText(card.text).trim();
          if (text) customCards.push(text);
        }
      }
    }
    for (const past of game.history ?? []) {
      for (const play of Object.values(past.plays ?? {})) {
        if (play.playedBy !== userId) continue;
        for (const card of play.play ?? []) {
          if ((card.source as { source?: string }).source === "Custom") {
            const text = plainText(card.text).trim();
            if (text) customCards.push(text);
          }
        }
      }
    }
  }
  return { chat, customCards: [...new Set(customCards)].slice(0, 20) };
};

class ReportPlayerActions extends Actions.Implementation<
  Action,
  ReportPlayer,
  "ReportPlayer",
  Lobby.Lobby
> {
  protected readonly name = "ReportPlayer";

  protected handle: Handler.Custom<ReportPlayer, Lobby.Lobby> = (
    auth,
    lobby,
    action,
    server,
  ) => {
    const reporter = lobby.users[auth.uid];
    const reported = lobby.users[action.user];
    if (reporter === undefined || reporter.presence !== "Joined") {
      throw new InvalidActionError("Must be in the game to report.");
    }
    if (action.user === auth.uid) {
      throw new InvalidActionError("You can't report yourself.");
    }
    if (reported === undefined) {
      throw new InvalidActionError("That player is not in this game.");
    }
    if (reported.control === "Computer") {
      throw new InvalidActionError("Virtual players can't be reported.");
    }
    if (!REASONS.includes(action.reason)) {
      throw new InvalidActionError("Pick a report reason.");
    }
    const note = action.note?.trim().slice(0, MAX_NOTE_LENGTH);
    const pairKey = `${auth.gc}:${auth.uid}:${action.user}`;
    if (reportedPairs.has(pairKey)) {
      throw new InvalidActionError(
        "You've already reported this player in this game.",
      );
    }
    if (!RateLimit.reportLimiter.tryAcquire(`${auth.gc}:${auth.uid}`)) {
      throw new RateLimitedError(RateLimit.SLOW_DOWN_MESSAGE);
    }
    reportedPairs.add(pairKey);
    if (reportedPairs.size > 10000) reportedPairs.clear();
    server.database?.recordReport({
      gameCode: auth.gc,
      lobbyName: lobby.config.name,
      reportedName: reported.name,
      reporterName: reporter.name,
      reason: action.reason,
      ...(note ? { note } : {}),
      context: contextOf(lobby, action.user),
    });
    return {
      lobby,
      events: [Event.targetOnly(ReportReceived.of(), auth.uid)],
    };
  };
}

export const actions = new ReportPlayerActions();
