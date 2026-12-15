import type * as Play from "../../games/cards/play.js";

/**
 * Indicates a play was liked.
 * Note this is only sent out after likes are visible (when the round is complete).
 */
export interface PlayLiked {
  event: "PlayLiked";
  id: Play.Id;
  /** Who voted (#NoHobo), so the table can see who is still out. */
  voter?: string;
}

export const of = (id: Play.Id, voter?: string): PlayLiked => ({
  event: "PlayLiked",
  id,
  ...(voter === undefined ? {} : { voter }),
});
