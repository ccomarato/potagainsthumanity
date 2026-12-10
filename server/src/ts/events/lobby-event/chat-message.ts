import type * as User from "../../user.js";

/**
 * A chat message sent to everyone in the game.
 */
export interface ChatMessage {
  event: "ChatMessage";
  user: User.Id;
  name: User.Name;
  text: string;
}

export const of = (user: User.Id, name: User.Name, text: string): ChatMessage => ({
  event: "ChatMessage",
  user,
  name,
  text,
});
