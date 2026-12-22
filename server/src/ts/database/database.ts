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
 *    written as a WILDCARD, each with its creator and a
 *    timestamp.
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

const upgrades: Postgres.Upgrades = (version) => {
  if (version === undefined) {
    return new To0(version);
  }
  if (version === 0) {
    return new To1(version);
  }
  if (version === 1) {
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
    };
  };
  /** The round's Black Card, when a player wrote it. */
  customBlack: CustomBlackSeen | undefined;
  /** Custom White Cards in hands, by card id. */
  customWhites: { [cardId: string]: CustomCardSeen };
}

/**
 * House typography for a WILDCARD's text as it is written to the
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
      },
    ]),
  ),
  customBlack: customBlackOf(lobby),
  customWhites: customWhitesOf(lobby),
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

  private constructor(config: Config.Parsed, pg: Postgres.Postgres) {
    this.config = config;
    this.pg = pg;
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
        return;
      }
      if (lobby.game !== undefined) {
        // Joins after the game started: new user ids, or a known
        // user returning from Left to Joined.
        for (const [id, user] of Object.entries(lobby.users)) {
          const previous = before.users[id];
          const joined =
            user.presence === "Joined" &&
            (previous === undefined || previous.presence !== "Joined");
          if (joined && before.game !== undefined) {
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
          this.safely(
            "game ended",
            this.finishGameLog(
              gameCode,
              winners,
              scores,
              lobby.tornDown === true ? "ended-by-owner" : "score-limit",
            ),
          );
        }
      }
    } catch (error) {
      Logging.logException("Game log observer failed:", error as Error);
    }
  }

  /**
   * Log custom cards created by this change: a Black Card the
   * Head Hobo wrote under the Chris Brown rule, and White Cards
   * players wrote as WILDCARDs. Diffed from the snapshot,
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
            Rando.joinGreetings[name] ?? null,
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
      for (const reaction of trash.reactions) {
        const responders = Array.isArray(reaction.responder)
          ? reaction.responder
          : [reaction.responder];
        for (const responder of responders) {
          for (const [position, line] of reaction.lines.entries()) {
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
