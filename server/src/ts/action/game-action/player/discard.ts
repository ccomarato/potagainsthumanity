import { ContentDatabase } from "../../../database/database.js";
import { InvalidActionError } from "../../../errors/validation.js";
import * as Event from "../../../event.js";
import * as CardDiscarded from "../../../events/game-event/card-discarded.js";
import * as Card from "../../../games/cards/card.js";
import type { Player as PlayerModel } from "../../../games/player.js";
import type * as Lobby from "../../../lobby.js";
import * as Util from "../../../util.js";
import * as Actions from "../../actions.js";
import type * as Handler from "../../handler.js";
import type { Player } from "../player.js";

/**
 * Indicates the user is discarding their hand.
 */
export interface Discard {
  action: "Discard";
  card: Card.Id;
  /**
   * Write this text as a wildcard replacement instead of drawing,
   * when the Bushwick rule allows a custom response. Once per
   * player per game.
   */
  customText?: string;
}

class DiscardActions extends Actions.Implementation<
  Player,
  Discard,
  "Discard",
  Lobby.WithActiveGame
> {
  protected readonly name = "Discard";

  protected handle: Handler.Custom<Discard, Lobby.WithActiveGame> = (
    auth,
    lobby,
    action,
    server,
  ) => {
    const bushwick = lobby.game.rules.houseRules.neverHaveIEver;
    if (bushwick === undefined) {
      throw new InvalidActionError(
        "The “Bushwick” house rule is not enabled this game, but must be to do that.",
      );
    }
    const id = auth.uid;
    const player = lobby.game.players[id] as PlayerModel;
    const card = player.hand.find((c) => c.id === action.card);
    if (card === undefined) {
      throw new InvalidActionError("Must have the card to discard it.");
    }
    let replacement: Card.Response;
    if (action.customText !== undefined) {
      const text = action.customText.trim();
      if (bushwick.custom !== true) {
        throw new InvalidActionError(
          "A custom response is not allowed this game.",
        );
      }
      if (text === "") {
        throw new InvalidActionError("Write something on the wildcard.");
      }
      if (player.wildcardUsed) {
        throw new InvalidActionError(
          "You have already used your wildcard this game.",
        );
      }
      player.wildcardUsed = true;
      lobby.game.decks.responses.discard([card]);
      replacement = {
        id: Card.id(),
        source: { source: "Custom" },
        text,
      };
    } else {
      [replacement] = lobby.game.decks.responses.replace(card);
    }
    if (action.customText !== undefined) {
      // A wildcard replaces the discarded card in its hand slot,
      // not at the front, so the hand doesn't jump/scroll.
      const slot = player.hand.findIndex((c) => c.id === action.card);
      player.hand[slot] = replacement;
    } else {
      player.hand = player.hand.filter((c) => c.id !== action.card);
      player.hand.unshift(replacement);
    }
    server.database?.noteBushwick(auth.gc, {
      playerName: lobby.users[id]?.name ?? id,
      isVirtual: false,
      roundNumber: lobby.game.round.id,
      discarded: ContentDatabase.discardedCardSeen(card),
      usedWildcard: action.customText !== undefined,
    });
    const events = Util.asOptionalIterable(
      Event.playerSpecificAddition(CardDiscarded.of(id, card), (to) =>
        id === to ? { replacement } : {},
      ),
    );
    return { events };
  };
}

export const actions = new DiscardActions();
