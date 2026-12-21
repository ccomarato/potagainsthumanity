import wu from "wu";

import type * as Cache from "../../cache.js";
import { OutOfCardsError } from "../../errors/game-state-error.js";
import * as Util from "../../util.js";
import * as Card from "./card.js";

const union = <T>(sets: Iterable<Set<T>>): Set<T> => {
  const result = new Set<T>();
  for (const set of sets) {
    for (const element of set) {
      result.add(element);
    }
  }
  return result;
};

/**
 * A deck of cards.
 */
export abstract class Deck<C extends Card.BaseCard> {
  /**
   * The cards in the deck.
   */
  public readonly cards: C[];
  /**
   * Cards drawn from this deck that have since been discarded (used for reshuffling).
   */
  public readonly discarded: Set<C>;

  protected constructor(cards: C[], discarded: Iterable<C>) {
    this.cards = cards;
    this.discarded = new Set(discarded);
  }

  public discard(cards: Iterable<C>): void {
    for (const c of cards) {
      this.discardSingle(c);
    }
  }

  protected discardSingle(card: C): void {
    this.discarded.add(card);
  }

  public draw(cards: 1): [C];
  public draw(cards: 2): [C, C];
  public draw(cards: 3): [C, C, C];
  public draw(cards: number): C[];
  public draw(cards: number): C[] {
    const cardsLeft = this.cards.length;
    const toDraw = Math.min(cardsLeft, cards);
    const result = this.cards.splice(0, toDraw);
    if (toDraw < cards) {
      this.reshuffle();
      return [...result, ...this.draw(cards - toDraw)];
    } else {
      return result;
    }
  }

  public replace(...cards: [C]): [C];
  public replace(...cards: [C, C]): [C, C];
  public replace(...cards: [C, C, C]): [C, C, C];
  public replace(...cards: C[]): C[];
  public replace(...cards: C[]): C[] {
    this.discard(cards);
    return this.draw(cards.length);
  }

  protected reshuffle(): void {
    if (this.discarded.size < 1) {
      throw new OutOfCardsError();
    }
    this.cards.push(...Util.shuffled(this.discarded));
    this.discarded.clear();
  }

  public toJSON(): object {
    return {
      cards: this.cards,
      discarded: Array.from(this.discarded),
    };
  }
}

/**
 * Call cards drawn recently in any game on this server, newest last.
 * New games push these to the bottom of the deck so the same prompts
 * do not keep coming up game after game.
 */
const recentCalls: string[] = [];
const MAX_RECENT_CALLS = 250;

const callKey = (call: Card.Call): string => JSON.stringify(call.parts);

/**
 * A deck for call cards.
 */
export class Calls extends Deck<Card.Call> {
  public override draw(cards: 1): [Card.Call];
  public override draw(cards: 2): [Card.Call, Card.Call];
  public override draw(cards: 3): [Card.Call, Card.Call, Card.Call];
  public override draw(cards: number): Card.Call[];
  public override draw(cards: number): Card.Call[] {
    const drawn = super.draw(cards);
    for (const call of drawn) {
      recentCalls.push(callKey(call));
    }
    if (recentCalls.length > MAX_RECENT_CALLS) {
      recentCalls.splice(0, recentCalls.length - MAX_RECENT_CALLS);
    }
    return drawn;
  }

  public static fromTemplates(template: Iterable<Template<Card.Call>>): Calls {
    const deck = new Calls([], union(template));
    deck.reshuffle();
    const recent = new Set(recentCalls);
    const fresh = deck.cards.filter((call) => !recent.has(callKey(call)));
    const stale = deck.cards.filter((call) => recent.has(callKey(call)));
    deck.cards.length = 0;
    deck.cards.push(...fresh, ...stale);
    return deck;
  }

  static fromJSON(deck: Deck<Card.Call>): Calls {
    return new Calls(deck.cards, deck.discarded);
  }
}

/**
 * Response cards drawn recently in any game on this server, newest last.
 * New games push these to the bottom of the deck so the same White Cards
 * do not keep landing in opening hands game after game.
 */
const recentResponses: string[] = [];
const MAX_RECENT_RESPONSES = 500;

const responseKey = (response: Card.Response): string =>
  JSON.stringify(response.text);

/**
 * A deck for response cards that resets them when they are discarded so they can't be identified or hold old data
 * (in the case of custom cards).
 */
export class Responses extends Deck<Card.Response> {
  public override draw(cards: 1): [Card.Response];
  public override draw(cards: 2): [Card.Response, Card.Response];
  public override draw(cards: 3): [Card.Response, Card.Response, Card.Response];
  public override draw(cards: number): Card.Response[];
  public override draw(cards: number): Card.Response[] {
    const drawn = super.draw(cards);
    for (const response of drawn) {
      if (!Card.isCustom(response)) {
        recentResponses.push(responseKey(response));
      }
    }
    if (recentResponses.length > MAX_RECENT_RESPONSES) {
      recentResponses.splice(0, recentResponses.length - MAX_RECENT_RESPONSES);
    }
    return drawn;
  }

  protected override discardSingle(card: Card.Response): void {
    // We duplicate the card here so we don't damage any references to it hanging around elsewhere (e.g: history).
    this.discarded.add({
      ...card,
      id: Card.id(),
      ...(Card.isCustom(card) ? { text: "" } : {}),
    });
  }

  public static fromTemplates(
    template: Iterable<Template<Card.Response>>,
  ): Responses {
    const deck = new Responses([], union(template));
    deck.reshuffle();
    const recent = new Set(recentResponses);
    const fresh = deck.cards.filter(
      (response) =>
        Card.isCustom(response) || !recent.has(responseKey(response)),
    );
    const stale = deck.cards.filter(
      (response) =>
        !Card.isCustom(response) && recent.has(responseKey(response)),
    );
    deck.cards.length = 0;
    deck.cards.push(...fresh, ...stale);
    return deck;
  }

  static fromJSON(deck: Deck<Card.Response>): Responses {
    return new Responses(deck.cards, deck.discarded);
  }
}

/**
 * The two decks needed for a game.
 */
export interface Decks {
  calls: Calls;
  responses: Responses;
}

/**
 * A template for a deck.
 */
export type Template<C extends Card.BaseCard> = Set<C>;

/**
 * Templates for the two decks needed for a game.
 */
export interface Templates extends Cache.Tagged {
  calls: Template<Card.Call>;
  responses: Template<Card.Response>;
}

export const decks = (templates: Iterable<Templates>): Decks => ({
  calls: Calls.fromTemplates(wu(templates).map((template) => template.calls)),
  responses: Responses.fromTemplates(
    wu(templates).map((template) => template.responses),
  ),
});
