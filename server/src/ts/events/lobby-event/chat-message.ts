import { randomUUID } from "node:crypto";

import type * as User from "../../user.js";

/**
 * A chat message sent to everyone in the game.
 */
/** A player @-mentioned in a chat message. */
export interface ChatMention {
  user: User.Id;
  name: User.Name;
}

export interface ChatMessage {
  event: "ChatMessage";
  id: string;
  user: User.Id;
  name: User.Name;
  text: string;
  /** Players @-mentioned in the message, alerted on their client. */
  mentions?: ChatMention[];
}

export const of = (
  user: User.Id,
  name: User.Name,
  text: string,
  mentions: ChatMention[] = [],
): ChatMessage => ({
  event: "ChatMessage",
  id: randomUUID(),
  user,
  name,
  text,
  ...(mentions.length > 0 ? { mentions } : {}),
});
