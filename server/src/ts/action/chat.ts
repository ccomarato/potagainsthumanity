import {
  InvalidActionError,
  RateLimitedError,
} from "../errors/validation.js";
import * as RateLimit from "../util/rate-limit.js";
import * as Event from "../event.js";
import * as ChatMessage from "../events/lobby-event/chat-message.js";
import type * as Lobby from "../lobby.js";
import * as TrashTalk from "../games/rules/trash-talk.js";
import * as AiAct from "../timeout/ai-act.js";
import * as Actions from "./actions.js";
import type * as Handler from "./handler.js";
import type { Action } from "../action.js";

/**
 * A player sends a chat message to everyone in the game.
 */
export interface SendChat {
  action: "SendChat";
  text: string;
  /** Ids of players @-mentioned in the text. */
  mentions?: string[];
}

export const MAX_CHAT_LENGTH = 500;
export const MAX_CHAT_HISTORY = 100;

class SendChatActions extends Actions.Implementation<
  Action,
  SendChat,
  "SendChat",
  Lobby.Lobby
> {
  protected readonly name = "SendChat";

  protected handle: Handler.Custom<SendChat, Lobby.Lobby> = (
    auth,
    lobby,
    action,
  ) => {
    const user = lobby.users[auth.uid];
    if (user === undefined || user.presence !== "Joined") {
      throw new InvalidActionError("Must be in the game to chat.");
    }
    const text = action.text.trim();
    if (text.length === 0) {
      throw new InvalidActionError("Chat message is empty.");
    }
    // Burst of 10, then 1/second sustained. Soft error, never a
    // disconnect.
    if (!RateLimit.chatLimiter.tryAcquire(`${auth.gc}:${auth.uid}`)) {
      throw new RateLimitedError(RateLimit.SLOW_DOWN_MESSAGE);
    }
    if (text.length > MAX_CHAT_LENGTH) {
      throw new InvalidActionError(
        `Chat message is too long (max ${MAX_CHAT_LENGTH} characters).`,
      );
    }
    // @-mentions: only players actually in the game, never yourself.
    const mentionIds = Array.isArray(action.mentions)
      ? [...new Set(action.mentions.filter((id) => typeof id === "string"))]
          .filter((id) => id !== auth.uid)
          .slice(0, 10)
      : [];
    const mentions = mentionIds.flatMap((id) => {
      const mentioned = lobby.users[id];
      return mentioned !== undefined && mentioned.presence === "Joined"
        ? [{ user: id, name: mentioned.name }]
        : [];
    });
    const message = ChatMessage.of(auth.uid, user.name, text, mentions);
    lobby.chat = [...(lobby.chat ?? []), message].slice(-MAX_CHAT_HISTORY);
    // Virtual players talk back: always when addressed by name,
    // sometimes at random otherwise.
    const timeouts = AiAct.addressReplyTimeouts(lobby, auth.uid, text, 0);
    if (
      user.control === "Human" &&
      AiAct.addressedVirtuals(lobby, auth.uid, text).length === 0
    ) {
      const virtuals = Object.entries(lobby.users).filter(
        ([, u]) => u.control === "Computer" && u.presence === "Joined",
      );
      if (virtuals.length > 0) {
        const [id, virtual] =
          virtuals[Math.floor(Math.random() * virtuals.length)] as [
            string,
            (typeof virtuals)[number][1],
          ];
        if (TrashTalk.chanceFor(virtual.name, 0.06)) {
          timeouts.push(
          AiAct.sayAfter(
            id,
            lobby.game?.round.id ?? -1,
            TrashTalk.line(virtual.name, "reply", lobby),
            2000,
              5000,
            ),
          );
        }
      }
    }
    return {
      lobby,
      events: [Event.targetAll(message)],
      timeouts,
    };
  };
}

export const actions = new SendChatActions();
