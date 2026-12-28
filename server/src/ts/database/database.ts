/**
 * Content + game-log database (PostgreSQL, schema `potcontent`).
 *
 * This is deliberately a sidecar, not the game store: games keep
 * running from the configured storage (InMemory live today) and
 * content keeps being served from the repo files. When a database
 * is configured this module additionally:
 *
 *  - seeds/syncs all game content (decks, virtual players and
 *    their lines, Pope facts, random game names, personality
 *    themes/tastes) into queryable tables, and
 *  - logs every game that starts (who started it, when, the full
 *    configuration incl. house rules, who joined, and how it
 *    ended) fire-and-forget, and
 *  - logs custom cards players create: Black Cards written under
 *    the Chris Brown rule (czarChoices custom) and White Cards
 *    written as a wildcard, each with its creator and a
 *    timestamp, and
 *  - records thorough analytics: website page views (first-party
 *    beacon, daily-salted visitor hashes, never raw IPs, geo
 *    from a local MaxMind GeoLite2 database when configured),
 *    lobby/game lifecycle, every round and submitted White Card,
 *    joins/leaves, Bushwicks, chat and @-mention counts (never
 *    chat content), and virtual-player lines spoken.
 *
 * Logging must never break or stall gameplay: every write is
 * kicked off without awaiting it in the hot path, and failures
 * are logged and swallowed. When no database is configured the
 * whole module is inert.
 */

import { promises as fs } from "fs";
import JSON5 from "json5";
import type Pg from "pg";

import type * as Config from "../config.js";
import type { Lobby } from "../lobby.js";
import type { GameCode } from "../lobby/game-code.js";
import * as Logging from "../logging.js";
import * as Personality from "../games/rules/personality.js";
import { popeFacts } from "../games/rules/pope-facts.js";
import * as Rando from "../games/rules/rando.js";
import * as TrashTalk from "../games/rules/trash-talk.js";
import * as Postgres from "../util/postgres.js";
import * as Analytics from "./analytics.js";
import { GeoLookup } from "./geo.js";
import * as Ntfy from "./ntfy.js";
import * as RandomGameNames from "./random-game-names.js";

const SCHEMA = "potcontent";

class To0 extends Postgres.Upgrade<undefined, 0> {
  public readonly to = 0;

  public async apply(client: Pg.PoolClient): Promise<0> {
    await client.query(`CREATE SCHEMA ${SCHEMA};`);
    await client.query(
      `CREATE TABLE ${SCHEMA}.meta (version INTEGER NOT NULL);`,
    );
    await client.query(`
      CREATE TABLE ${SCHEMA}.decks (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        language TEXT NOT NULL,
        author TEXT NOT NULL,
        translator TEXT,
        call_count INTEGER NOT NULL,
        response_count INTEGER NOT NULL,
        seeded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`);
    await client.query(`
      CREATE TABLE ${SCHEMA}.black_cards (
        deck_id TEXT NOT NULL REFERENCES ${SCHEMA}.decks(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        parts JSONB NOT NULL,
        text TEXT NOT NULL,
        pick INTEGER NOT NULL,
        PRIMARY KEY (deck_id, position)
      );`);
    await client.query(`
      CREATE TABLE ${SCHEMA}.white_cards (
        deck_id TEXT NOT NULL REFERENCES ${SCHEMA}.decks(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        text TEXT NOT NULL,
        segments JSONB,
        episode INTEGER,
        PRIMARY KEY (deck_id, position)
      );`);
    await client.query(
      `CREATE INDEX white_cards_episode ON ${SCHEMA}.white_cards (episode);`,
    );
    await client.query(`
      CREATE TABLE ${SCHEMA}.virtual_players (
        name TEXT PRIMARY KEY,
        talk_rate NUMERIC NOT NULL DEFAULT 1,
        join_greeting TEXT,
        tastes JSONB NOT NULL DEFAULT '{}'::jsonb
      );`);
    await client.query(`
      CREATE TABLE ${SCHEMA}.virtual_lines (
        id SERIAL PRIMARY KEY,
        scope TEXT NOT NULL,
        virtual_name TEXT REFERENCES ${SCHEMA}.virtual_players(name) ON DELETE CASCADE,
        category TEXT NOT NULL,
        position INTEGER NOT NULL,
        line TEXT NOT NULL,
        metadata JSONB,
        UNIQUE (scope, virtual_name, category, position)
      );`);
    await client.query(`
      CREATE TABLE ${SCHEMA}.pope_facts (
        position INTEGER PRIMARY KEY,
        year INTEGER,
        fact TEXT NOT NULL
      );`);
    await client.query(`
      CREATE TABLE ${SCHEMA}.game_name_parts (
        kind TEXT NOT NULL,
        position INTEGER NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (kind, position)
      );`);
    await client.query(`
      CREATE TABLE ${SCHEMA}.personality_themes (
        theme TEXT PRIMARY KEY,
        keywords JSONB NOT NULL
      );`);
    await client.query(`
      CREATE TABLE ${SCHEMA}.game_log (
        id BIGSERIAL PRIMARY KEY,
        game_code TEXT NOT NULL,
        lobby_name TEXT,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        started_by TEXT,
        config JSONB NOT NULL,
        virtual_names JSONB NOT NULL DEFAULT '[]'::jsonb,
        ended_at TIMESTAMPTZ,
        winner_names JSONB,
        scores JSONB,
        end_reason TEXT
      );`);
    await client.query(
      `CREATE INDEX game_log_started_at ON ${SCHEMA}.game_log (started_at DESC);`,
    );
    await client.query(
      `CREATE INDEX game_log_code ON ${SCHEMA}.game_log (game_code, started_at DESC);`,
    );
    await client.query(`
      CREATE TABLE ${SCHEMA}.game_log_players (
        id BIGSERIAL PRIMARY KEY,
        game_log_id BIGINT NOT NULL REFERENCES ${SCHEMA}.game_log(id) ON DELETE CASCADE,
        player_name TEXT NOT NULL,
        is_virtual BOOLEAN NOT NULL DEFAULT FALSE,
        role TEXT NOT NULL DEFAULT 'Player',
        joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (game_log_id, player_name)
      );`);
    await client.query(`INSERT INTO ${SCHEMA}.meta VALUES ($1);`, [this.to]);
    return this.to;
  }
}

class To1 extends Postgres.Upgrade<0, 1> {
  public readonly to = 1;

  public async apply(client: Pg.PoolClient): Promise<1> {
    await client.query(`
      CREATE TABLE ${SCHEMA}.custom_black_cards (
        id BIGSERIAL PRIMARY KEY,
        game_log_id BIGINT REFERENCES ${SCHEMA}.game_log(id) ON DELETE SET NULL,
        game_code TEXT NOT NULL,
        prompt_text TEXT NOT NULL,
        parts JSONB NOT NULL,
        pick INTEGER NOT NULL,
        created_by TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`);
    await client.query(
      `CREATE INDEX custom_black_cards_created_at
         ON ${SCHEMA}.custom_black_cards (created_at DESC);`,
    );
    await client.query(`
      CREATE TABLE ${SCHEMA}.custom_white_cards (
        id BIGSERIAL PRIMARY KEY,
        game_log_id BIGINT REFERENCES ${SCHEMA}.game_log(id) ON DELETE SET NULL,
        game_code TEXT NOT NULL,
        response_text TEXT NOT NULL,
        created_by TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`);
    await client.query(
      `CREATE INDEX custom_white_cards_created_at
         ON ${SCHEMA}.custom_white_cards (created_at DESC);`,
    );
    await client.query(`UPDATE ${SCHEMA}.meta SET version = $1;`, [this.to]);
    return this.to;
  }
}

class To2 extends Postgres.Upgrade<1, 2> {
  public readonly to = 2;

  public async apply(client: Pg.PoolClient): Promise<2> {
    // Analytics: website traffic. Visitor identity is a
    // daily-salted hash; raw IPs are never stored. Geo columns
    // stay null until MaxMind credentials are configured.
    await client.query(`
      CREATE TABLE ${SCHEMA}.web_events (
        id BIGSERIAL PRIMARY KEY,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        path TEXT NOT NULL,
        game_code TEXT,
        referrer TEXT,
        referrer_host TEXT,
        visitor_hash TEXT NOT NULL,
        device TEXT NOT NULL,
        browser TEXT NOT NULL,
        os TEXT NOT NULL,
        is_bot BOOLEAN NOT NULL DEFAULT FALSE,
        country TEXT,
        region TEXT,
        city TEXT
      );`);
    await client.query(
      `CREATE INDEX web_events_occurred_at
         ON ${SCHEMA}.web_events (occurred_at DESC);`,
    );
    await client.query(
      `CREATE INDEX web_events_visitor
         ON ${SCHEMA}.web_events (visitor_hash, occurred_at DESC);`,
    );

    // Analytics: lobbies created, whether or not a game starts.
    await client.query(`
      CREATE TABLE ${SCHEMA}.lobby_log (
        id BIGSERIAL PRIMARY KEY,
        game_code TEXT NOT NULL,
        lobby_name TEXT,
        created_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        game_log_id BIGINT REFERENCES ${SCHEMA}.game_log(id) ON DELETE SET NULL,
        started_at TIMESTAMPTZ
      );`);
    await client.query(
      `CREATE INDEX lobby_log_created_at
         ON ${SCHEMA}.lobby_log (created_at DESC);`,
    );
    await client.query(
      `CREATE INDEX lobby_log_code
         ON ${SCHEMA}.lobby_log (game_code, created_at DESC);`,
    );

    await client.query(`
      ALTER TABLE ${SCHEMA}.game_log
        ADD COLUMN lobby_created_at TIMESTAMPTZ,
        ADD COLUMN created_by TEXT;`);
    await client.query(`
      ALTER TABLE ${SCHEMA}.game_log_players
        ADD COLUMN final_score INTEGER,
        ADD COLUMN left_at TIMESTAMPTZ,
        ADD COLUMN rejoin_count INTEGER NOT NULL DEFAULT 0;`);

    // Analytics: one row per round, finalized when it completes.
    await client.query(`
      CREATE TABLE ${SCHEMA}.rounds (
        id BIGSERIAL PRIMARY KEY,
        game_log_id BIGINT NOT NULL REFERENCES ${SCHEMA}.game_log(id) ON DELETE CASCADE,
        game_code TEXT NOT NULL,
        round_number INTEGER NOT NULL,
        czar_name TEXT,
        czar_is_virtual BOOLEAN NOT NULL DEFAULT FALSE,
        black_deck_id TEXT,
        black_source TEXT,
        black_text TEXT,
        black_pick INTEGER,
        black_custom BOOLEAN NOT NULL DEFAULT FALSE,
        player_count INTEGER,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        ended_at TIMESTAMPTZ,
        duration_seconds NUMERIC,
        winner_name TEXT,
        winner_is_virtual BOOLEAN,
        winning_cards JSONB,
        UNIQUE (game_log_id, round_number)
      );`);
    await client.query(
      `CREATE INDEX rounds_started_at
         ON ${SCHEMA}.rounds (started_at DESC);`,
    );
    await client.query(
      `CREATE INDEX rounds_game
         ON ${SCHEMA}.rounds (game_log_id, round_number);`,
    );

    // Analytics: every submitted White Card.
    await client.query(`
      CREATE TABLE ${SCHEMA}.plays (
        id BIGSERIAL PRIMARY KEY,
        round_id BIGINT NOT NULL REFERENCES ${SCHEMA}.rounds(id) ON DELETE CASCADE,
        game_log_id BIGINT NOT NULL REFERENCES ${SCHEMA}.game_log(id) ON DELETE CASCADE,
        player_name TEXT NOT NULL,
        is_virtual BOOLEAN NOT NULL DEFAULT FALSE,
        card_position INTEGER NOT NULL,
        card_text TEXT NOT NULL,
        deck_id TEXT,
        source TEXT,
        episode INTEGER,
        is_custom BOOLEAN NOT NULL DEFAULT FALSE,
        likes INTEGER NOT NULL DEFAULT 0,
        won BOOLEAN NOT NULL DEFAULT FALSE,
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (round_id, player_name, card_position)
      );`);
    await client.query(
      `CREATE INDEX plays_game
         ON ${SCHEMA}.plays (game_log_id);`,
    );
    await client.query(
      `CREATE INDEX plays_card_text
         ON ${SCHEMA}.plays (card_text);`,
    );

    // Analytics: joins, leaves, rejoins, kicks.
    await client.query(`
      CREATE TABLE ${SCHEMA}.player_events (
        id BIGSERIAL PRIMARY KEY,
        game_log_id BIGINT REFERENCES ${SCHEMA}.game_log(id) ON DELETE SET NULL,
        game_code TEXT NOT NULL,
        player_name TEXT NOT NULL,
        is_virtual BOOLEAN NOT NULL DEFAULT FALSE,
        role TEXT,
        event_type TEXT NOT NULL,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`);
    await client.query(
      `CREATE INDEX player_events_occurred_at
         ON ${SCHEMA}.player_events (occurred_at DESC);`,
    );
    await client.query(
      `CREATE INDEX player_events_game
         ON ${SCHEMA}.player_events (game_log_id, occurred_at);`,
    );

    // Analytics: Bushwick discards (human and virtual).
    await client.query(`
      CREATE TABLE ${SCHEMA}.bushwick_events (
        id BIGSERIAL PRIMARY KEY,
        game_log_id BIGINT REFERENCES ${SCHEMA}.game_log(id) ON DELETE SET NULL,
        game_code TEXT NOT NULL,
        player_name TEXT NOT NULL,
        is_virtual BOOLEAN NOT NULL DEFAULT FALSE,
        round_number INTEGER,
        discarded_text TEXT NOT NULL,
        discarded_deck_id TEXT,
        discarded_episode INTEGER,
        used_wildcard BOOLEAN NOT NULL DEFAULT FALSE,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`);
    await client.query(
      `CREATE INDEX bushwick_events_occurred_at
         ON ${SCHEMA}.bushwick_events (occurred_at DESC);`,
    );

    // Analytics: chat volume. Counts only — message content is
    // never stored for humans; virtual lines have their own
    // table below because they are game content, not private chat.
    await client.query(`
      CREATE TABLE ${SCHEMA}.chat_events (
        id BIGSERIAL PRIMARY KEY,
        game_log_id BIGINT REFERENCES ${SCHEMA}.game_log(id) ON DELETE SET NULL,
        game_code TEXT NOT NULL,
        player_name TEXT NOT NULL,
        is_virtual BOOLEAN NOT NULL DEFAULT FALSE,
        mention_count INTEGER NOT NULL DEFAULT 0,
        mentioned_names JSONB NOT NULL DEFAULT '[]'::jsonb,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`);
    await client.query(
      `CREATE INDEX chat_events_occurred_at
         ON ${SCHEMA}.chat_events (occurred_at DESC);`,
    );
    await client.query(
      `CREATE INDEX chat_events_game
         ON ${SCHEMA}.chat_events (game_log_id, occurred_at);`,
    );

    // Analytics: every line a virtual player says in chat.
    await client.query(`
      CREATE TABLE ${SCHEMA}.virtual_lines_spoken (
        id BIGSERIAL PRIMARY KEY,
        game_log_id BIGINT REFERENCES ${SCHEMA}.game_log(id) ON DELETE SET NULL,
        game_code TEXT NOT NULL,
        virtual_name TEXT NOT NULL,
        category TEXT NOT NULL,
        line TEXT NOT NULL,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`);
    await client.query(
      `CREATE INDEX virtual_lines_spoken_occurred_at
         ON ${SCHEMA}.virtual_lines_spoken (occurred_at DESC);`,
    );
    await client.query(
      `CREATE INDEX virtual_lines_spoken_name
         ON ${SCHEMA}.virtual_lines_spoken (virtual_name, category);`,
    );

    await client.query(`UPDATE ${SCHEMA}.meta SET version = $1;`, [this.to]);
    return this.to;
  }
}

class To3 extends Postgres.Upgrade<2, 3> {
  public readonly to = 3;

  public async apply(client: Pg.PoolClient): Promise<3> {
    // Runtime settings toggled from the admin page without a
    // redeploy (e.g. ntfy new-game notifications on/off).
    await client.query(`
      CREATE TABLE ${SCHEMA}.settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`);
    await client.query(
      `INSERT INTO ${SCHEMA}.settings (key, value)
       VALUES ('ntfy_enabled', 'true')
       ON CONFLICT (key) DO NOTHING;`,
    );
    await client.query(`UPDATE ${SCHEMA}.meta SET version = $1;`, [this.to]);
    return this.to;
  }
}

class To4 extends Postgres.Upgrade<3, 4> {
  public readonly to = 4;

  public async apply(client: Pg.PoolClient): Promise<4> {
    // Coordinates for the analytics geo heatmap. Historical rows
    // stay null (raw IPs were never stored, so no re-lookup);
    // a one-off backfill by place name may fill some of them.
    // IF NOT EXISTS: the backfill may add the columns first.
    await client.query(`
      ALTER TABLE ${SCHEMA}.web_events
        ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
        ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;`);
    await client.query(`UPDATE ${SCHEMA}.meta SET version = $1;`, [this.to]);
    return this.to;
  }
}

class To5 extends Postgres.Upgrade<4, 5> {
  public readonly to = 5;

  public async apply(client: Pg.PoolClient): Promise<5> {
    // ISO country code so the analytics heatmap can fill in
    // countries with activity by matching map polygons exactly
    // instead of by display name. Historical rows stay null
    // until backfilled from their stored country names.
    // IF NOT EXISTS: the backfill may add the column first.
    await client.query(`
      ALTER TABLE ${SCHEMA}.web_events
        ADD COLUMN IF NOT EXISTS country_code TEXT;`);
    await client.query(`UPDATE ${SCHEMA}.meta SET version = $1;`, [this.to]);
    return this.to;
  }
}

class To6 extends Postgres.Upgrade<5, 6> {
  public readonly to = 6;

  public async apply(client: Pg.PoolClient): Promise<6> {
    // Player reports (item 2 Phase B). The context snapshot is
    // the one place human chat/custom-card content is stored,
    // and only because a report was filed; rows are pruned
    // after 90 days.
    await client.query(`
      CREATE TABLE ${SCHEMA}.player_reports (
        id BIGSERIAL PRIMARY KEY,
        game_code TEXT NOT NULL,
        lobby_name TEXT,
        reported_name TEXT NOT NULL,
        reporter_name TEXT NOT NULL,
        reason TEXT NOT NULL,
        note TEXT,
        context JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );`);
    await client.query(
      `CREATE INDEX player_reports_created_idx
         ON ${SCHEMA}.player_reports (created_at DESC);`,
    );
    await client.query(`UPDATE ${SCHEMA}.meta SET version = $1;`, [this.to]);
    return this.to;
  }
}

class To7 extends Postgres.Upgrade<6, 7> {
  public readonly to = 7;

  public async apply(client: Pg.PoolClient): Promise<7> {
    // PWA usage tracking: how the app was displayed for each page
    // view (standalone/minimal-ui/fullscreen = installed PWA,
    // browser = tab). Install events are not tracked: iOS Safari
    // never fires appinstalled, so the count would be misleading.
    await client.query(`
      ALTER TABLE ${SCHEMA}.web_events
        ADD COLUMN IF NOT EXISTS display_mode TEXT;`);
    await client.query(`UPDATE ${SCHEMA}.meta SET version = $1;`, [this.to]);
    return this.to;
  }
}

const upgrades: Postgres.Upgrades = (version) => {
  if (version === undefined) {
    return new To0(version);
  }
  if (version === 0) {
    return new To1(version);
  }
  if (version === 1) {
    return new To2(version);
  }
  if (version === 2) {
    return new To3(version);
  }
  if (version === 3) {
    return new To4(version);
  }
  if (version === 4) {
    return new To5(version);
  }
  if (version === 5) {
    return new To6(version);
  }
  if (version === 6) {
    return new To7(version);
  }
  if (version === 7) {
    return undefined;
  }
  throw new Error(`Unknown ${SCHEMA} version ${version}.`);
};

interface BuiltInDeck {
  name: string;
  language: string;
  author: string;
  translator?: string;
  calls: unknown[][][];
  responses: (string | { text: string; style?: string }[])[];
  responseEpisodes?: number[];
}

const plainText = (value: unknown): string => {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(plainText).join("");
  }
  if (value !== null && typeof value === "object") {
    const part = value as { text?: string };
    // A slot (no text) renders as a blank in search text.
    return part.text ?? "___";
  }
  return "";
};

const pickCount = (call: unknown[][]): number =>
  call.reduce(
    (total, line) =>
      total +
      line.filter(
        (part) =>
          part !== null &&
          typeof part === "object" &&
          !Object.hasOwn(part, "text"),
      ).length,
    0,
  );

/** A custom card seen in a lobby snapshot, for log diffing. */
interface CustomCardSeen {
  /** Dedupe key: card id + text, so edits log and repeats do not. */
  key: string;
  text: string;
  createdBy: string;
}

interface CustomBlackSeen extends CustomCardSeen {
  parts: unknown;
  pick: number;
}

/** A card reduced to what analytics stores about it. */
export interface CardSeen {
  text: string;
  deckId?: string;
  source: string;
  episode?: number;
  custom: boolean;
}

/** One submitted play reduced for analytics diffing. */
export interface PlaySeen {
  playedBy: string;
  cards: CardSeen[];
  likes: number;
}

/** The current round reduced for analytics diffing. */
export interface RoundSeen {
  id: number;
  stage: string;
  czar: string;
  playerCount: number;
  call?: CardSeen & { pick: number };
  plays: PlaySeen[];
}

/** A completed round from game history, reduced for analytics. */
export interface CompletedRoundSeen {
  id: number;
  czar: string;
  call: CardSeen & { pick: number };
  winner?: string;
  plays: PlaySeen[];
}

/** A chat message reduced for analytics (text only for virtuals). */
export interface ChatSeen {
  id: string;
  userId: string;
  name: string;
  isVirtual: boolean;
  mentionNames: string[];
  /** Virtual lines only; human chat content is never retained. */
  text?: string;
}

/** Analytics-relevant lobby state, extracted for diffing. */
export interface AnalyticsSnapshot {
  round?: RoundSeen;
  /** Round numbers present in game history (completed rounds). */
  historyIds: number[];
  /** The newest completed rounds, full detail (history is newest-first). */
  recentCompleted: CompletedRoundSeen[];
  chat: ChatSeen[];
  scores: { [userId: string]: number };
}

/** Snapshot of lobby state taken before a change, for log diffing. */
export interface LobbySnapshot {
  game: object | undefined;
  winnerDefined: boolean;
  users: {
    [id: string]: {
      name: string;
      control: string;
      role: string;
      presence: string;
      leaveReason?: string;
    };
  };
  /** The round's Black Card, when a player wrote it. */
  customBlack: CustomBlackSeen | undefined;
  /** Custom White Cards in hands, by card id. */
  customWhites: { [cardId: string]: CustomCardSeen };
  /** Analytics extraction of the same moment. */
  analytics: AnalyticsSnapshot;
}

/**
 * House typography for a wildcard's text as it is written to the
 * database: curly apostrophes and quotes, em dashes, and a real
 * ellipsis, matching the deck cards. The card in the game keeps
 * exactly what the player typed; only the logged copy is styled.
 * Wording, capitalization, and terminal punctuation are untouched.
 */
export const wildcardTypography = (text: string): string =>
  text
    .trim()
    .replace(/\.\.\./g, "\u2026")
    .replace(/--/g, "\u2014")
    // Double quotes: opening after start/space/opening punctuation,
    // closing everywhere else.
    .replace(/(^|[\s(\u2014])"/g, "$1\u201c")
    .replace(/"/g, "\u201d")
    // Single quotes: apostrophes inside or ending a word, and
    // leading elisions ('cause), become a right single quote; a
    // quote opening a quoted phrase becomes a left single quote.
    .replace(/(\w)'(\w)/g, "$1\u2019$2")
    .replace(/(\w)'(?=$|[\s.,!?;:\u201d])/g, "$1\u2019")
    .replace(
      /(^|\s)'(cause|til|em|round|bout|sup|gainst|\d)/gi,
      "$1\u2019$2",
    )
    .replace(/(^|[\s(\u201c])'/g, "$1\u2018")
    .replace(/'/g, "\u2019");

const customBlackOf = (lobby: Lobby): CustomBlackSeen | undefined => {
  const round = lobby.game?.round;
  if (round === undefined || !("call" in round)) {
    return undefined;
  }
  const call = round.call;
  if (call.source.source !== "Custom") {
    return undefined;
  }
  const text = call.parts
    .map((line) => plainText(line))
    .join(" ")
    .trim();
  if (text === "" || text === "___") {
    return undefined;
  }
  return {
    key: `${call.id}:${text}`,
    text,
    parts: call.parts,
    pick: pickCount(call.parts as unknown[][]),
    createdBy: lobby.users[round.czar]?.name ?? round.czar,
  };
};

const customWhitesOf = (
  lobby: Lobby,
): { [cardId: string]: CustomCardSeen } => {
  const seen: { [cardId: string]: CustomCardSeen } = {};
  if (lobby.game === undefined) {
    return seen;
  }
  for (const [userId, player] of Object.entries(lobby.game.players)) {
    for (const card of player.hand) {
      if (card.source.source !== "Custom") {
        continue;
      }
      const text = plainText(card.text).trim();
      seen[card.id] = {
        key: `${card.id}:${text}`,
        text,
        createdBy: lobby.users[userId]?.name ?? userId,
      };
    }
  }
  return seen;
};

const cardSeen = (card: {
  source: { source: string; id?: string };
  text?: unknown;
  parts?: unknown;
  episode?: number;
}): CardSeen => ({
  text:
    card.parts !== undefined
      ? (card.parts as unknown[][])
          .map((line) => plainText(line))
          .join(" ")
          .trim()
      : plainText(card.text).trim(),
  ...(card.source.source === "BuiltIn" && card.source.id !== undefined
    ? { deckId: card.source.id }
    : {}),
  source: card.source.source,
  ...(card.episode !== undefined ? { episode: card.episode } : {}),
  custom: card.source.source === "Custom",
});

const callSeen = (call: {
  source: { source: string; id?: string };
  parts: unknown;
}): CardSeen & { pick: number } => ({
  ...cardSeen(call),
  pick: pickCount(call.parts as unknown[][]),
});

const playsSeen = (
  plays: readonly {
    playedBy: string;
    play: readonly {
      source: { source: string; id?: string };
      text?: unknown;
      episode?: number;
    }[];
    likes: readonly string[];
  }[],
): PlaySeen[] =>
  plays.map((play) => ({
    playedBy: play.playedBy,
    cards: play.play.map((card) => cardSeen(card)),
    likes: play.likes.length,
  }));

/**
 * Extract the analytics view of a lobby. Cheap enough to run on
 * every change: the current round's plays, the newest few
 * completed rounds in full (older ones are already logged), the
 * bounded chat history, and scores.
 */
export const analyticsSnapshot = (lobby: Lobby): AnalyticsSnapshot => {
  const game = lobby.game;
  const chat: ChatSeen[] = (lobby.chat ?? []).map((message) => {
    const isVirtual =
      lobby.users[message.user]?.control === "Computer";
    return {
      id: message.id,
      userId: message.user,
      name: message.name,
      isVirtual,
      mentionNames: (message.mentions ?? []).map((m) => m.name),
      ...(isVirtual ? { text: message.text } : {}),
    };
  });
  if (game === undefined) {
    return { historyIds: [], recentCompleted: [], chat, scores: {} };
  }
  const round = game.round;
  const roundSeen: RoundSeen = {
    id: round.id,
    stage: round.stage,
    czar: round.czar,
    playerCount: round.players.size,
    ...("call" in round ? { call: callSeen(round.call) } : {}),
    plays: "plays" in round ? playsSeen(round.plays) : [],
  };
  const recentCompleted: CompletedRoundSeen[] = game.history
    .slice(0, 3)
    .map((complete) => ({
      id: Number(complete.id),
      czar: complete.czar,
      call: callSeen(complete.call),
      ...(complete.winner !== undefined
        ? { winner: complete.winner }
        : {}),
      plays: Object.values(complete.plays).map((play) => ({
        playedBy: play.playedBy,
        cards: play.play.map((card) => cardSeen(card)),
        likes: play.likes ?? 0,
      })),
    }));
  return {
    round: roundSeen,
    historyIds: game.history.map((complete) => Number(complete.id)),
    recentCompleted,
    chat,
    scores: Object.fromEntries(
      Object.entries(game.players).map(([id, player]) => [
        id,
        player.score,
      ]),
    ),
  };
};

export const snapshot = (lobby: Lobby): LobbySnapshot => ({
  game: lobby.game,
  winnerDefined: lobby.game?.winner !== undefined,
  users: Object.fromEntries(
    Object.entries(lobby.users).map(([id, u]) => [
      id,
      {
        name: u.name,
        control: u.control,
        role: u.role,
        presence: u.presence,
        ...(u.leaveReason !== undefined
          ? { leaveReason: u.leaveReason }
          : {}),
      },
    ]),
  ),
  customBlack: customBlackOf(lobby),
  customWhites: customWhitesOf(lobby),
  analytics: analyticsSnapshot(lobby),
});

export class ContentDatabase {
  private readonly pg: Postgres.Postgres;
  private readonly config: Config.Parsed;
  /** Who pressed Start, by game code, until the game materializes. */
  private readonly startIntents = new Map<string, string>();
  /** Latest game_log id per game code, for joins/ends. */
  private readonly openGames = new Map<string, Promise<number | undefined>>();
  /** Custom cards already logged, so one creation logs once. */
  private readonly loggedCustomCards = new Set<string>();
  /** MaxMind geo lookup; undefined until credentials are set. */
  private readonly geo: GeoLookup | undefined;
  /** Per-code game serial, so dedupe keys survive Play Again. */
  private readonly gameSerials = new Map<string, number>();
  /** When each round was first seen, for round durations. */
  private readonly roundFirstSeen = new Map<string, number>();
  /** Analytics rows already written, so diffs log once. */
  private readonly loggedAnalytics = new Set<string>();
  /** Cached ntfy toggle; refreshed on read after the TTL. */
  private ntfyEnabledCache: { value: boolean; at: number } | undefined;

  private constructor(config: Config.Parsed, pg: Postgres.Postgres) {
    this.config = config;
    this.pg = pg;
    this.geo = GeoLookup.fromEnvironment();
  }

  /**
   * Connect, migrate, and optionally seed. Never throws: a
   * configured-but-unreachable database must not stop the game
   * server from starting; logging simply fails soft per write.
   */
  public static async create(
    config: Config.Parsed,
  ): Promise<ContentDatabase | undefined> {
    if (config.database === undefined) {
      return undefined;
    }
    const pg = new Postgres.Postgres(
      SCHEMA,
      config.database.connection,
      upgrades,
    );
    const database = new ContentDatabase(config, pg);
    try {
      await pg.ensureCurrent();
      Logging.logger.info("Content/logging database connected.");
      if (config.database.seedOnStart === true) {
        const counts = await database.seed();
        Logging.logger.info(
          `Content seeded: ${JSON.stringify(counts)}.`,
        );
      }
    } catch (error) {
      Logging.logException(
        "Content/logging database unavailable at start (gameplay unaffected):",
        error as Error,
      );
    }
    return database;
  }

  /** Fire-and-forget: log failures, never propagate to gameplay. */
  private safely(what: string, work: Promise<unknown>): void {
    work.catch((error) =>
      Logging.logException(`Game log write failed (${what}):`, error as Error),
    );
  }

  public noteStartIntent(gameCode: GameCode, playerName?: string): void {
    if (playerName !== undefined) {
      this.startIntents.set(gameCode, playerName);
    }
  }

  /**
   * Observe a lobby change and log game start / joins / end.
   * Called synchronously from the change path; all database work
   * is fire-and-forget and this method itself never throws.
   */
  public observe(
    gameCode: GameCode,
    before: LobbySnapshot,
    lobby: Lobby,
  ): void {
    try {
      const gameStarted =
        lobby.game !== undefined && lobby.game !== before.game;
      if (gameStarted) {
        this.gameSerials.set(
          gameCode,
          (this.gameSerials.get(gameCode) ?? 0) + 1,
        );
        const startedBy =
          this.startIntents.get(gameCode) ??
          lobby.users[lobby.owner]?.name;
        this.startIntents.delete(gameCode);
        const players = Object.values(lobby.users)
          .filter((u) => u.presence === "Joined")
          .map((u) => ({
            name: u.name,
            isVirtual: u.control === "Computer",
            role: u.role,
          }));
        const config = this.configSnapshot(lobby);
        const virtualNames = players
          .filter((p) => p.isVirtual)
          .map((p) => p.name);
        const insert = this.insertGameLog(
          gameCode,
          lobby.config.name,
          startedBy,
          config,
          virtualNames,
          players,
        );
        this.openGames.set(gameCode, insert);
        this.safely("game started", insert);
      }
      if (lobby.game !== undefined) {
        // Joins after the game started: new user ids, or a known
        // user returning from Left to Joined.
        for (const [id, user] of Object.entries(lobby.users)) {
          const previous = before.users[id];
          const joined =
            user.presence === "Joined" &&
            (previous === undefined || previous.presence !== "Joined");
          if (joined && before.game !== undefined && !gameStarted) {
            this.safely(
              "player joined",
              this.insertJoin(gameCode, {
                name: user.name,
                isVirtual: user.control === "Computer",
                role: user.role,
              }),
            );
          }
        }
        this.logCustomCards(gameCode, before, lobby);
        const ended =
          lobby.game.winner !== undefined && !before.winnerDefined;
        if (ended) {
          const winners = (lobby.game.winner ?? []).map(
            (id) => lobby.users[id]?.name ?? id,
          );
          const scores = Object.fromEntries(
            Object.entries(lobby.game.players).map(([id, player]) => [
              lobby.users[id]?.name ?? id,
              player.score,
            ]),
          );
          const humans = Object.values(lobby.users).filter(
            (u) => u.control === "Human",
          );
          const reason =
            lobby.tornDown === true
              ? "ended-by-owner"
              : !humans.some((u) => u.presence === "Joined")
                ? "no-live-players"
                : !humans.some((u) => u.connection === "Connected")
                  ? "abandoned"
                  : "score-limit";
          this.safely(
            "game ended",
            this.finishGameLog(gameCode, winners, scores, reason),
          );
        }
      }
      this.observeAnalytics(gameCode, before, lobby, gameStarted);
    } catch (error) {
      Logging.logException("Game log observer failed:", error as Error);
    }
  }

  /**
   * Log custom cards created by this change: a Black Card the
   * Head Hobo wrote under the Chris Brown rule, and White Cards
   * players wrote as wildcards. Diffed from the snapshot,
   * deduped by card id + text, fire-and-forget like the rest.
   */
  private logCustomCards(
    gameCode: GameCode,
    before: LobbySnapshot,
    lobby: Lobby,
  ): void {
    const rules = lobby.config.rules.houseRules;
    const black = customBlackOf(lobby);
    if (
      black !== undefined &&
      rules.czarChoices !== undefined &&
      black.key !== before.customBlack?.key &&
      this.markLogged(`${gameCode}:black:${black.key}`)
    ) {
      this.safely(
        "custom black card",
        this.insertCustomBlack(gameCode, black),
      );
    }
    if (rules.neverHaveIEver?.custom !== true) {
      return;
    }
    for (const [cardId, white] of Object.entries(customWhitesOf(lobby))) {
      if (
        white.text !== "" &&
        white.key !== before.customWhites[cardId]?.key &&
        this.markLogged(`${gameCode}:white:${white.key}`)
      ) {
        this.safely(
          "custom white card",
          this.insertCustomWhite(gameCode, white),
        );
      }
    }
  }

  private markLogged(key: string): boolean {
    if (this.loggedCustomCards.has(key)) {
      return false;
    }
    if (this.loggedCustomCards.size > 10000) {
      this.loggedCustomCards.clear();
    }
    this.loggedCustomCards.add(key);
    return true;
  }


  /** Dedupe analytics writes the same way custom cards are deduped. */
  private markAnalytics(key: string): boolean {
    if (this.loggedAnalytics.has(key)) {
      return false;
    }
    if (this.loggedAnalytics.size > 50000) {
      this.loggedAnalytics.clear();
    }
    this.loggedAnalytics.add(key);
    return true;
  }

  private serialOf(gameCode: string): number {
    return this.gameSerials.get(gameCode) ?? 0;
  }

  /**
   * Analytics diffing: presence transitions, chat volume and
   * virtual lines, the current round and its plays, and rounds
   * that just completed. Everything is extracted from the
   * before/after snapshots and written fire-and-forget; unique
   * constraints in the schema are the backstop if a diff ever
   * fires twice (e.g. across a server restart mid-game).
   */
  private observeAnalytics(
    gameCode: GameCode,
    before: LobbySnapshot,
    lobby: Lobby,
    gameStarted: boolean,
  ): void {
    const serial = this.serialOf(gameCode);
    // Captured now, not at write time: a pre-game chat message
    // whose insert lands after the game starts must not be
    // attributed to that game.
    const inGame = lobby.game !== undefined;
    const nameOf = (id: string): string => lobby.users[id]?.name ?? id;
    const isVirtual = (id: string): boolean =>
      lobby.users[id]?.control === "Computer";

    // Presence transitions (joined / left / rejoined / kicked).
    for (const [id, user] of Object.entries(lobby.users)) {
      const previous = before.users[id];
      let eventType: string | undefined;
      if (
        user.presence === "Joined" &&
        (previous === undefined || previous.presence !== "Joined")
      ) {
        eventType = previous === undefined ? "joined" : "rejoined";
      } else if (
        user.presence === "Left" &&
        previous !== undefined &&
        previous.presence === "Joined"
      ) {
        eventType = user.leaveReason === "Kicked" ? "kicked" : "left";
      }
      if (eventType !== undefined) {
        this.safely(
          "player event",
          this.insertPlayerEvent(gameCode, {
            name: user.name,
            isVirtual: user.control === "Computer",
            role: user.role,
            eventType,
            inGame,
          }),
        );
      }
    }

    // Chat: new messages since the snapshot. Human content is
    // never stored; virtual lines are game content and are.
    const beforeChatIds = new Set(before.analytics.chat.map((m) => m.id));
    const after = analyticsSnapshot(lobby);
    for (const message of after.chat) {
      if (beforeChatIds.has(message.id)) {
        continue;
      }
      if (!this.markAnalytics(`${gameCode}:chat:${message.id}`)) {
        continue;
      }
      this.safely(
        "chat event",
        this.insertChatEvent(gameCode, message, inGame),
      );
      if (message.isVirtual && message.text !== undefined) {
        this.safely(
          "virtual line spoken",
          this.insertVirtualLineSpoken(gameCode, message, inGame),
        );
      }
    }

    if (lobby.game === undefined) {
      return;
    }

    // Current round: upsert once its Black Card is known, and
    // record plays as they are submitted so a round abandoned
    // mid-play still leaves its plays behind.
    const round = after.round;
    if (round !== undefined && round.call !== undefined) {
      const roundKey = `${gameCode}:${serial}:round:${round.id}`;
      if (!this.roundFirstSeen.has(roundKey)) {
        this.roundFirstSeen.set(roundKey, Date.now());
        if (this.roundFirstSeen.size > 10000) {
          this.roundFirstSeen.clear();
          this.roundFirstSeen.set(roundKey, Date.now());
        }
      }
      if (this.markAnalytics(`${roundKey}:seen`)) {
        this.safely(
          "round started",
          this.upsertRound(gameCode, round, {
            czarName: nameOf(round.czar),
            czarIsVirtual: isVirtual(round.czar),
            startedAtMs: this.roundFirstSeen.get(roundKey) ?? Date.now(),
          }),
        );
      }
      for (const play of round.plays) {
        const playKey = `${roundKey}:play:${play.playedBy}`;
        if (this.markAnalytics(playKey)) {
          this.safely(
            "plays submitted",
            this.insertPlays(gameCode, round.id, play, {
              playerName: nameOf(play.playedBy),
              isVirtual: isVirtual(play.playedBy),
            }),
          );
        }
      }
    }

    // Rounds that just completed: finalize the round row (winner,
    // duration, winning cards) and mark the winning plays. On a
    // fresh game start the history is empty, so nothing here can
    // re-log the previous game's rounds.
    if (!gameStarted) {
      const beforeHistory = new Set(before.analytics.historyIds);
      for (const complete of after.recentCompleted) {
        if (beforeHistory.has(complete.id)) {
          continue;
        }
        const roundKey = `${gameCode}:${serial}:round:${complete.id}`;
        if (!this.markAnalytics(`${roundKey}:complete`)) {
          continue;
        }
        const startedAtMs =
          this.roundFirstSeen.get(roundKey) ?? Date.now();
        this.safely(
          "round completed",
          this.completeRound(gameCode, complete, {
            czarName: nameOf(complete.czar),
            czarIsVirtual: isVirtual(complete.czar),
            startedAtMs,
            endedAtMs: Date.now(),
            nameOf,
            isVirtual,
          }),
        );
      }
    }
  }

  private async insertPlayerEvent(
    gameCode: string,
    event: {
      name: string;
      isVirtual: boolean;
      role: string;
      eventType: string;
      inGame: boolean;
    },
  ): Promise<void> {
    await this.pg.withClient(async (client) => {
      const gameLogId = event.inGame
        ? await this.latestGameId(client, gameCode)
        : undefined;
      await client.query(
        `INSERT INTO ${SCHEMA}.player_events
           (game_log_id, game_code, player_name, is_virtual, role, event_type)
         VALUES ($1, $2, $3, $4, $5, $6);`,
        [
          gameLogId ?? null,
          gameCode,
          event.name,
          event.isVirtual,
          event.role,
          event.eventType,
        ],
      );
      if (gameLogId !== undefined && event.eventType === "rejoined") {
        await client.query(
          `UPDATE ${SCHEMA}.game_log_players
           SET rejoin_count = rejoin_count + 1, left_at = NULL
           WHERE game_log_id = $1 AND player_name = $2;`,
          [gameLogId, event.name],
        );
      }
      if (
        gameLogId !== undefined &&
        (event.eventType === "left" || event.eventType === "kicked")
      ) {
        await client.query(
          `UPDATE ${SCHEMA}.game_log_players
           SET left_at = NOW()
           WHERE game_log_id = $1 AND player_name = $2;`,
          [gameLogId, event.name],
        );
      }
    });
  }

  private async insertChatEvent(
    gameCode: string,
    message: ChatSeen,
    inGame: boolean,
  ): Promise<void> {
    await this.pg.withClient(async (client) => {
      const gameLogId = inGame
        ? await this.latestGameId(client, gameCode)
        : undefined;
      await client.query(
        `INSERT INTO ${SCHEMA}.chat_events
           (game_log_id, game_code, player_name, is_virtual,
            mention_count, mentioned_names)
         VALUES ($1, $2, $3, $4, $5, $6);`,
        [
          gameLogId ?? null,
          gameCode,
          message.name,
          message.isVirtual,
          message.mentionNames.length,
          JSON.stringify(message.mentionNames),
        ],
      );
    });
  }

  private async insertVirtualLineSpoken(
    gameCode: string,
    message: ChatSeen,
    inGame: boolean,
  ): Promise<void> {
    const line = message.text ?? "";
    await this.pg.withClient(async (client) => {
      const gameLogId = inGame
        ? await this.latestGameId(client, gameCode)
        : undefined;
      await client.query(
        `INSERT INTO ${SCHEMA}.virtual_lines_spoken
           (game_log_id, game_code, virtual_name, category, line)
         VALUES ($1, $2, $3, $4, $5);`,
        [
          gameLogId ?? null,
          gameCode,
          message.name,
          Analytics.classifyVirtualLine(message.name, line),
          line,
        ],
      );
    });
  }

  private async upsertRound(
    gameCode: string,
    round: RoundSeen,
    czar: { czarName: string; czarIsVirtual: boolean; startedAtMs: number },
  ): Promise<void> {
    if (round.call === undefined) {
      return;
    }
    const call = round.call;
    await this.pg.withClient(async (client) => {
      const gameLogId = await this.latestGameId(client, gameCode);
      if (gameLogId === undefined) {
        return;
      }
      await client.query(
        `INSERT INTO ${SCHEMA}.rounds
           (game_log_id, game_code, round_number, czar_name,
            czar_is_virtual, black_deck_id, black_source, black_text,
            black_pick, black_custom, player_count, started_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (game_log_id, round_number) DO NOTHING;`,
        [
          gameLogId,
          gameCode,
          round.id,
          czar.czarName,
          czar.czarIsVirtual,
          call.deckId ?? null,
          call.source,
          call.text,
          call.pick,
          call.custom,
          round.playerCount,
          new Date(czar.startedAtMs).toISOString(),
        ],
      );
    });
  }

  private async insertPlays(
    gameCode: string,
    roundNumber: number,
    play: PlaySeen,
    player: { playerName: string; isVirtual: boolean },
  ): Promise<void> {
    await this.pg.withClient(async (client) => {
      const gameLogId = await this.latestGameId(client, gameCode);
      if (gameLogId === undefined) {
        return;
      }
      const roundRows = await client.query(
        `SELECT id FROM ${SCHEMA}.rounds
         WHERE game_log_id = $1 AND round_number = $2;`,
        [gameLogId, roundNumber],
      );
      const roundId = roundRows.rows[0]?.["id"] as number | undefined;
      if (roundId === undefined) {
        return;
      }
      for (const [position, card] of play.cards.entries()) {
        await client.query(
          `INSERT INTO ${SCHEMA}.plays
             (round_id, game_log_id, player_name, is_virtual,
              card_position, card_text, deck_id, source, episode,
              is_custom, likes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (round_id, player_name, card_position)
           DO UPDATE SET likes = EXCLUDED.likes;`,
          [
            roundId,
            gameLogId,
            player.playerName,
            player.isVirtual,
            position,
            card.text,
            card.deckId ?? null,
            card.source,
            card.episode ?? null,
            card.custom,
            play.likes,
          ],
        );
      }
    });
  }

  private async completeRound(
    gameCode: string,
    complete: CompletedRoundSeen,
    context: {
      czarName: string;
      czarIsVirtual: boolean;
      startedAtMs: number;
      endedAtMs: number;
      nameOf: (id: string) => string;
      isVirtual: (id: string) => boolean;
    },
  ): Promise<void> {
    await this.pg.inTransaction(async (client) => {
      const gameLogId = await this.latestGameId(client, gameCode);
      if (gameLogId === undefined) {
        return;
      }
      const winnerName =
        complete.winner !== undefined
          ? context.nameOf(complete.winner)
          : null;
      const winningPlay = complete.plays.find(
        (play) => play.playedBy === complete.winner,
      );
      const roundRows = await client.query(
        `INSERT INTO ${SCHEMA}.rounds
           (game_log_id, game_code, round_number, czar_name,
            czar_is_virtual, black_deck_id, black_source, black_text,
            black_pick, black_custom, player_count, started_at,
            ended_at, duration_seconds, winner_name,
            winner_is_virtual, winning_cards)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                 $13, $14, $15, $16, $17)
         ON CONFLICT (game_log_id, round_number) DO UPDATE SET
           ended_at = EXCLUDED.ended_at,
           duration_seconds = EXCLUDED.duration_seconds,
           winner_name = EXCLUDED.winner_name,
           winner_is_virtual = EXCLUDED.winner_is_virtual,
           winning_cards = EXCLUDED.winning_cards
         RETURNING id;`,
        [
          gameLogId,
          gameCode,
          complete.id,
          context.czarName,
          context.czarIsVirtual,
          complete.call.deckId ?? null,
          complete.call.source,
          complete.call.text,
          complete.call.pick,
          complete.call.custom,
          complete.plays.length,
          new Date(context.startedAtMs).toISOString(),
          new Date(context.endedAtMs).toISOString(),
          Math.max(0, (context.endedAtMs - context.startedAtMs) / 1000),
          winnerName,
          complete.winner !== undefined
            ? context.isVirtual(complete.winner)
            : null,
          winningPlay === undefined
            ? null
            : JSON.stringify(winningPlay.cards.map((card) => card.text)),
        ],
      );
      const roundId = roundRows.rows[0]?.["id"] as number | undefined;
      if (roundId === undefined) {
        return;
      }
      // Backfill any plays not seen during the round, then mark
      // the winner and final like counts.
      for (const play of complete.plays) {
        for (const [position, card] of play.cards.entries()) {
          await client.query(
            `INSERT INTO ${SCHEMA}.plays
               (round_id, game_log_id, player_name, is_virtual,
                card_position, card_text, deck_id, source, episode,
                is_custom, likes, won)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             ON CONFLICT (round_id, player_name, card_position)
             DO UPDATE SET likes = EXCLUDED.likes, won = EXCLUDED.won;`,
            [
              roundId,
              gameLogId,
              context.nameOf(play.playedBy),
              context.isVirtual(play.playedBy),
              position,
              card.text,
              card.deckId ?? null,
              card.source,
              card.episode ?? null,
              card.custom,
              play.likes,
              play.playedBy === complete.winner,
            ],
          );
        }
      }
    });
  }

  /**
   * Store a player report (item 2 Phase B), pruning reports
   * older than 90 days. Fire-and-forget like all logging; the
   * reported player is never notified.
   */
  public recordReport(report: {
    gameCode: GameCode;
    lobbyName: string;
    reportedName: string;
    reporterName: string;
    reason: string;
    note?: string;
    context: unknown;
  }): void {
    this.safely(
      "player report",
      this.pg.withClient(async (client) => {
        await client.query(
          `DELETE FROM ${SCHEMA}.player_reports
           WHERE created_at < NOW() - INTERVAL '90 days';`,
        );
        await client.query(
          `INSERT INTO ${SCHEMA}.player_reports
             (game_code, lobby_name, reported_name, reporter_name,
              reason, note, context)
           VALUES ($1, $2, $3, $4, $5, $6, $7);`,
          [
            report.gameCode,
            report.lobbyName,
            report.reportedName,
            report.reporterName,
            report.reason,
            report.note ?? null,
            JSON.stringify(report.context),
          ],
        );
      }),
    );
  }

  /**
   * A lobby was created (POST /api/games). Recorded even if no
   * game ever starts, for the created -> started funnel.
   */
  public noteLobbyCreated(
    gameCode: GameCode,
    lobbyName: string,
    createdBy: string | undefined,
  ): void {
    this.safely(
      "lobby created",
      this.pg.withClient(async (client) => {
        await client.query(
          `INSERT INTO ${SCHEMA}.lobby_log
             (game_code, lobby_name, created_by)
           VALUES ($1, $2, $3);`,
          [gameCode, lobbyName, createdBy ?? null],
        );
      }),
    );
    if (Ntfy.ntfyTopic() !== undefined) {
      this.safely(
        "ntfy notification",
        this.ntfyEnabled().then((enabled) => {
          if (enabled) {
            Ntfy.notifyNewLobby(gameCode, lobbyName, createdBy);
          }
        }),
      );
    }
  }

  /** Whether ntfy new-game notifications are toggled on. */
  public async ntfyEnabled(): Promise<boolean> {
    const cache = this.ntfyEnabledCache;
    if (cache !== undefined && Date.now() - cache.at < 15000) {
      return cache.value;
    }
    const value = await this.pg.withClient(async (client) => {
      const rows = await client.query(
        `SELECT value FROM ${SCHEMA}.settings WHERE key = 'ntfy_enabled';`,
      );
      return rows.rows[0]?.["value"] !== "false";
    });
    this.ntfyEnabledCache = { value, at: Date.now() };
    return value;
  }

  /** Flip the ntfy toggle; returns the new state. */
  public async setNtfyEnabled(enabled: boolean): Promise<boolean> {
    await this.pg.withClient(async (client) => {
      await client.query(
        `INSERT INTO ${SCHEMA}.settings (key, value, updated_at)
         VALUES ('ntfy_enabled', $1, NOW())
         ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value, updated_at = NOW();`,
        [enabled ? "true" : "false"],
      );
    });
    this.ntfyEnabledCache = { value: enabled, at: Date.now() };
    Logging.logger.info(
      `ntfy new-game notifications ${enabled ? "enabled" : "disabled"} from admin page.`,
    );
    return enabled;
  }

  /** Whether a ntfy topic is configured (never exposes it). */
  public ntfyConfigured(): boolean {
    return Ntfy.ntfyTopic() !== undefined;
  }

  /**
   * A Bushwick discard happened (human action or virtual).
   * Discards are not visible in lobby state after the fact, so
   * the two discard sites report them directly.
   */
  public noteBushwick(
    gameCode: GameCode,
    event: {
      playerName: string;
      isVirtual: boolean;
      roundNumber?: number;
      discarded: CardSeen;
      usedWildcard: boolean;
    },
  ): void {
    this.safely(
      "bushwick",
      this.pg.withClient(async (client) => {
        const gameLogId = await this.latestGameId(client, gameCode);
        await client.query(
          `INSERT INTO ${SCHEMA}.bushwick_events
             (game_log_id, game_code, player_name, is_virtual,
              round_number, discarded_text, discarded_deck_id,
              discarded_episode, used_wildcard)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);`,
          [
            gameLogId ?? null,
            gameCode,
            event.playerName,
            event.isVirtual,
            event.roundNumber ?? null,
            event.discarded.text,
            event.discarded.deckId ?? null,
            event.discarded.episode ?? null,
            event.usedWildcard,
          ],
        );
      }),
    );
  }

  /** CardSeen for a discarded White Card, for noteBushwick callers. */
  public static discardedCardSeen(card: {
    source: { source: string; id?: string };
    text?: unknown;
    episode?: number;
  }): CardSeen {
    return cardSeen(card);
  }

  /**
   * Record a first-party page view from the client beacon.
   * The raw IP is used only to derive the daily-salted visitor
   * hash and the local GeoLite2 lookup; it is never stored.
   */
  public recordPageView(view: {
    path: string;
    referrer?: string;
    displayMode?: string;
    userAgent?: string;
    ip: string;
  }): void {
    const ua = Analytics.parseUserAgent(view.userAgent);
    const geo = this.geo?.lookup(view.ip);
    const path = view.path.slice(0, 512);
    this.safely(
      "page view",
      this.pg.withClient(async (client) => {
        await client.query(
          `INSERT INTO ${SCHEMA}.web_events
             (path, game_code, referrer, referrer_host, visitor_hash,
              device, browser, os, is_bot, country, region, city,
              latitude, longitude, country_code, display_mode)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                   $13, $14, $15, $16);`,
          [
            path,
            Analytics.gameCodeFromPath(path) ?? null,
            view.referrer?.slice(0, 1024) ?? null,
            Analytics.referrerHost(view.referrer) ?? null,
            Analytics.visitorHash(
              view.ip,
              view.userAgent ?? "",
              this.config.secret,
            ),
            ua.device,
            ua.browser,
            ua.os,
            ua.isBot,
            geo?.country ?? null,
            geo?.region ?? null,
            geo?.city ?? null,
            geo?.latitude ?? null,
            geo?.longitude ?? null,
            geo?.countryCode ?? null,
            ["standalone", "minimal-ui", "fullscreen", "browser"].includes(
              view.displayMode ?? "",
            )
              ? view.displayMode
              : null,
          ],
        );
      }),
    );
  }

  private async insertCustomBlack(
    gameCode: string,
    black: CustomBlackSeen,
  ): Promise<void> {
    await this.pg.withClient(async (client) => {
      const gameLogId = await this.latestGameId(client, gameCode);
      await client.query(
        `INSERT INTO ${SCHEMA}.custom_black_cards
           (game_log_id, game_code, prompt_text, parts, pick, created_by)
         VALUES ($1, $2, $3, $4, $5, $6);`,
        [
          gameLogId ?? null,
          gameCode,
          black.text,
          JSON.stringify(black.parts),
          black.pick,
          black.createdBy,
        ],
      );
    });
  }

  private async insertCustomWhite(
    gameCode: string,
    white: CustomCardSeen,
  ): Promise<void> {
    await this.pg.withClient(async (client) => {
      const gameLogId = await this.latestGameId(client, gameCode);
      await client.query(
        `INSERT INTO ${SCHEMA}.custom_white_cards
           (game_log_id, game_code, response_text, created_by)
         VALUES ($1, $2, $3, $4);`,
        [gameLogId ?? null, gameCode, wildcardTypography(white.text), white.createdBy],
      );
    });
  }

  /** Full lobby config for the log, minus anything secret. */
  private configSnapshot(lobby: Lobby): unknown {
    const rules = structuredClone(lobby.config.rules) as unknown as {
      houseRules: { [key: string]: unknown };
    };
    // Rando carries live user objects; record who the virtuals
    // are instead of the machinery.
    if (rules.houseRules["rando"] !== undefined) {
      rules.houseRules["rando"] = {
        virtualNames: Object.values(lobby.users)
          .filter((u) => u.control === "Computer")
          .map((u) => u.name),
      };
    }
    if (rules.houseRules["winnersPick"] !== undefined) {
      delete (rules.houseRules["winnersPick"] as { roundWinner?: unknown })
        .roundWinner;
    }
    return {
      name: lobby.config.name,
      public: lobby.config.public,
      audienceMode: lobby.config.audienceMode,
      passwordProtected: lobby.config.password !== undefined,
      decks: lobby.config.decks.map((deck) => deck.source),
      rules,
      houseRulesEnabled: Object.keys(rules.houseRules),
    };
  }

  private async insertGameLog(
    gameCode: string,
    lobbyName: string,
    startedBy: string | undefined,
    config: unknown,
    virtualNames: string[],
    players: { name: string; isVirtual: boolean; role: string }[],
  ): Promise<number | undefined> {
    return await this.pg.inTransaction(async (client) => {
      const rows = await client.query(
        `INSERT INTO ${SCHEMA}.game_log
           (game_code, lobby_name, started_by, config, virtual_names)
         VALUES ($1, $2, $3, $4, $5) RETURNING id;`,
        [
          gameCode,
          lobbyName,
          startedBy ?? null,
          JSON.stringify(config),
          JSON.stringify(virtualNames),
        ],
      );
      const id = rows.rows[0]["id"] as number;
      // Link the lobby this game started from, if its creation
      // was recorded, and carry the creation time onto the log.
      const lobbyRows = await client.query(
        `UPDATE ${SCHEMA}.lobby_log
         SET game_log_id = $1, started_at = NOW()
         WHERE id = (
           SELECT id FROM ${SCHEMA}.lobby_log
           WHERE game_code = $2 AND game_log_id IS NULL
           ORDER BY created_at DESC LIMIT 1
         )
         RETURNING created_at, created_by;`,
        [id, gameCode],
      );
      const lobby = lobbyRows.rows[0];
      if (lobby !== undefined) {
        await client.query(
          `UPDATE ${SCHEMA}.game_log
           SET lobby_created_at = $2, created_by = $3
           WHERE id = $1;`,
          [id, lobby["created_at"], lobby["created_by"]],
        );
      }
      for (const player of players) {
        await client.query(
          `INSERT INTO ${SCHEMA}.game_log_players
             (game_log_id, player_name, is_virtual, role)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (game_log_id, player_name) DO NOTHING;`,
          [id, player.name, player.isVirtual, player.role],
        );
      }
      return id;
    });
  }

  private async latestGameId(
    client: Pg.PoolClient,
    gameCode: string,
  ): Promise<number | undefined> {
    const pending = this.openGames.get(gameCode);
    if (pending !== undefined) {
      const id = await pending.catch(() => undefined);
      if (id !== undefined) {
        return id;
      }
    }
    const rows = await client.query(
      `SELECT id FROM ${SCHEMA}.game_log
       WHERE game_code = $1 AND ended_at IS NULL
       ORDER BY started_at DESC LIMIT 1;`,
      [gameCode],
    );
    return rows.rows[0]?.["id"] as number | undefined;
  }

  private async insertJoin(
    gameCode: string,
    player: { name: string; isVirtual: boolean; role: string },
  ): Promise<void> {
    await this.pg.withClient(async (client) => {
      const id = await this.latestGameId(client, gameCode);
      if (id === undefined) {
        return;
      }
      await client.query(
        `INSERT INTO ${SCHEMA}.game_log_players
           (game_log_id, player_name, is_virtual, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (game_log_id, player_name) DO NOTHING;`,
        [id, player.name, player.isVirtual, player.role],
      );
    });
  }

  private async finishGameLog(
    gameCode: string,
    winners: string[],
    scores: { [name: string]: number },
    reason: string,
  ): Promise<void> {
    await this.pg.withClient(async (client) => {
      const id = await this.latestGameId(client, gameCode);
      if (id === undefined) {
        return;
      }
      await client.query(
        `UPDATE ${SCHEMA}.game_log
         SET ended_at = NOW(), winner_names = $2, scores = $3,
             end_reason = $4
         WHERE id = $1 AND ended_at IS NULL;`,
        [id, JSON.stringify(winners), JSON.stringify(scores), reason],
      );
      for (const [name, score] of Object.entries(scores)) {
        await client.query(
          `UPDATE ${SCHEMA}.game_log_players
           SET final_score = $3
           WHERE game_log_id = $1 AND player_name = $2;`,
          [id, name, score],
        );
      }
    });
  }

  /**
   * Seed/sync all content from the repo files in one transaction.
   * Content tables are replaced wholesale (game_log is untouched),
   * so re-running never duplicates and file edits — including
   * removals — are reflected exactly.
   */
  public async seed(): Promise<{ [table: string]: number }> {
    await this.pg.ensureCurrent();
    const decks = await this.readDecks();
    const trash = TrashTalk.contentSnapshot();
    const personality = Personality.contentSnapshot();
    const roster = [Rando.aiName, ...Rando.aiNames];
    return await this.pg.inTransaction(async (client) => {
      const counts: { [table: string]: number } = {};
      await client.query(
        `TRUNCATE ${SCHEMA}.virtual_lines, ${SCHEMA}.virtual_players,
                  ${SCHEMA}.decks, ${SCHEMA}.pope_facts,
                  ${SCHEMA}.game_name_parts,
                  ${SCHEMA}.personality_themes CASCADE;`,
      );

      counts["decks"] = decks.length;
      counts["black_cards"] = 0;
      counts["white_cards"] = 0;
      for (const { id, deck } of decks) {
        await client.query(
          `INSERT INTO ${SCHEMA}.decks
             (id, name, language, author, translator, call_count, response_count)
           VALUES ($1, $2, $3, $4, $5, $6, $7);`,
          [
            id,
            deck.name,
            deck.language,
            deck.author,
            deck.translator ?? null,
            deck.calls.length,
            deck.responses.length,
          ],
        );
        for (const [position, call] of deck.calls.entries()) {
          await client.query(
            `INSERT INTO ${SCHEMA}.black_cards
               (deck_id, position, parts, text, pick)
             VALUES ($1, $2, $3, $4, $5);`,
            [
              id,
              position,
              JSON.stringify(call),
              call.map((line) => plainText(line)).join(" "),
              pickCount(call),
            ],
          );
          counts["black_cards"] += 1;
        }
        for (const [position, response] of deck.responses.entries()) {
          await client.query(
            `INSERT INTO ${SCHEMA}.white_cards
               (deck_id, position, text, segments, episode)
             VALUES ($1, $2, $3, $4, $5);`,
            [
              id,
              position,
              plainText(response),
              typeof response === "string"
                ? null
                : JSON.stringify(response),
              deck.responseEpisodes?.[position] ?? null,
            ],
          );
          counts["white_cards"] += 1;
        }
      }

      counts["virtual_players"] = roster.length;
      for (const name of roster) {
        await client.query(
          `INSERT INTO ${SCHEMA}.virtual_players
             (name, talk_rate, join_greeting, tastes)
           VALUES ($1, $2, $3, $4);`,
          [
            name,
            trash.talkRates[name] ?? 1,
            Rando.joinGreetings[name]?.join("\n") ?? null,
            JSON.stringify(personality.tastes[name] ?? {}),
          ],
        );
      }

      counts["virtual_lines"] = 0;
      const insertLine = async (
        scope: string,
        virtualName: string | null,
        category: string,
        position: number,
        line: string,
        metadata?: unknown,
      ): Promise<void> => {
        await client.query(
          `INSERT INTO ${SCHEMA}.virtual_lines
             (scope, virtual_name, category, position, line, metadata)
           VALUES ($1, $2, $3, $4, $5, $6);`,
          [
            scope,
            virtualName,
            category,
            position,
            line,
            metadata === undefined ? null : JSON.stringify(metadata),
          ],
        );
        counts["virtual_lines"] = (counts["virtual_lines"] ?? 0) + 1;
      };
      for (const [name, lines] of Object.entries(trash.players)) {
        for (const [category, categoryLines] of Object.entries(lines)) {
          for (const [position, line] of categoryLines.entries()) {
            await insertLine("own", name, category, position, line);
          }
        }
      }
      for (const [category, lines] of Object.entries(trash.pools)) {
        for (const [position, line] of lines.entries()) {
          await insertLine("shared", null, category, position, line);
        }
      }
      for (const [position, line] of trash.rareLoseRound.entries()) {
        await insertLine("rare", null, "loseRound", position, line);
      }
      for (const [position, line] of trash.rareWinRound.entries()) {
        await insertLine("rare", null, "winRound", position, line);
      }
      // A responder can have several reactions for the same situation
      // (Bruce answers both Gene wins and Nikki wins), so positions
      // must keep counting across reactions or the unique key
      // (scope, virtual, category, position) collides and the whole
      // seed transaction rolls back.
      const reactionPositions = new Map<string, number>();
      for (const reaction of trash.reactions) {
        const responders = Array.isArray(reaction.responder)
          ? reaction.responder
          : [reaction.responder];
        for (const responder of responders) {
          for (const line of reaction.lines) {
            const key = `${responder}\0${reaction.situation}`;
            const position = reactionPositions.get(key) ?? 0;
            reactionPositions.set(key, position + 1);
            await insertLine("reaction", responder, reaction.situation, position, line, {
              speaker: reaction.speaker,
              ...(reaction.spoken === undefined
                ? {}
                : { spoken: reaction.spoken }),
            });
          }
        }
      }

      counts["pope_facts"] = popeFacts.length;
      for (const [position, fact] of popeFacts.entries()) {
        const year = /^In the year (\d+),/.exec(fact);
        await client.query(
          `INSERT INTO ${SCHEMA}.pope_facts (position, year, fact)
           VALUES ($1, $2, $3);`,
          [position, year === null ? null : Number(year[1]), fact],
        );
      }

      counts["game_name_parts"] = 0;
      const nameParts: [string, string[]][] = [
        ["adjective", RandomGameNames.adjectives],
        ["noun", RandomGameNames.nouns],
        ["predefined", RandomGameNames.predefinedNames],
      ];
      for (const [kind, values] of nameParts) {
        for (const [position, value] of values.entries()) {
          await client.query(
            `INSERT INTO ${SCHEMA}.game_name_parts (kind, position, value)
             VALUES ($1, $2, $3);`,
            [kind, position, value],
          );
          counts["game_name_parts"] += 1;
        }
      }

      counts["personality_themes"] = Object.keys(
        personality.themeWords,
      ).length;
      for (const [theme, keywords] of Object.entries(
        personality.themeWords,
      )) {
        await client.query(
          `INSERT INTO ${SCHEMA}.personality_themes (theme, keywords)
           VALUES ($1, $2);`,
          [theme, JSON.stringify(keywords)],
        );
      }
      return counts;
    });
  }

  private async readDecks(): Promise<{ id: string; deck: BuiltInDeck }[]> {
    const builtIn = this.config.sources.builtIn;
    const basePath = builtIn?.basePath ?? "decks";
    const ids =
      builtIn?.decks ??
      (await fs.readdir(basePath))
        .filter((file) => file.endsWith(".deck.json5"))
        .map((file) => file.replace(/\.deck\.json5$/, ""));
    const decks = [];
    for (const id of ids) {
      const raw = await fs.readFile(
        `${basePath}/${id}.deck.json5`,
        "utf8",
      );
      decks.push({ id, deck: JSON5.parse(raw) as BuiltInDeck });
    }
    return decks;
  }

  /** Run a read query for the content API. */
  public async query(
    text: string,
    values: unknown[] = [],
  ): Promise<{ [column: string]: unknown }[]> {
    return await this.pg.withClient(async (client) => {
      const result = await client.query(text, values as unknown[]);
      return result.rows as { [column: string]: unknown }[];
    });
  }
}

export { SCHEMA };
