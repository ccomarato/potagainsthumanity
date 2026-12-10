import { randomUUID } from "node:crypto";

import type * as User from "../../user.js";

/**
 * A chat message sent to everyone in the game.
 */
export interface ChatMessage {
  event: "ChatMessage";
  id: string;
  user: User.Id;
  name: User.Name;
  text: string;
}

export const of = (user: User.Id, name: User.Name, text: string): ChatMessage => ({
  event: "ChatMessage",
  id: randomUUID(),
  user,
  name,
  text,
});
