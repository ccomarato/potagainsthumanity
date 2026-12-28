/**
 * Read-only content + game-log + analytics API.
 *
 * Mounted only when a database and an admin token are both
 * configured; otherwise these routes do not exist (404). Every
 * request needs the token as `Authorization: Bearer <token>` or
 * `x-admin-token: <token>`, compared in constant time. The
 * analytics HTML page additionally accepts `?token=` so it can
 * be opened in a browser; treat that URL like the token itself.
 * Nothing
 * here writes, and no lobby passwords or tokens are ever exposed
 * (the game log config snapshot strips them at write time).
 */

import { randomBytes, timingSafeEqual } from "crypto";
import { TextEncoder } from "util";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import HttpStatus from "http-status-codes";

import type { ContentDatabase } from "./database.js";
import { SCHEMA } from "./database.js";
import { WORLD_COUNTRIES } from "./world-countries.js";

const authorized = (req: Request, token: string): boolean => {
  const header = req.get("authorization");
  const queryToken = req.query["token"];
  const presented =
    header !== undefined && header.startsWith("Bearer ")
      ? header.slice("Bearer ".length)
      : (req.get("x-admin-token") ??
        (typeof queryToken === "string" ? queryToken : undefined));
  if (presented === undefined) {
    return false;
  }
  const encoder = new TextEncoder();
  const a = encoder.encode(presented);
  const b = encoder.encode(token);
  return a.length === b.length && timingSafeEqual(a, b);
};

const limitOf = (req: Request): number => {
  const parsed = Number(req.query["limit"] ?? 100);
  return Number.isFinite(parsed)
    ? Math.min(1000, Math.max(1, Math.floor(parsed)))
    : 100;
};

const offsetOf = (req: Request): number => {
  const parsed = Number(req.query["offset"] ?? 0);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
};

const text = (req: Request, name: string): string | undefined => {
  const value = req.query[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
};

export interface ActiveGame {
  name: string;
  gameCode: string;
  state: string;
  users: { players: number; spectators: number };
  password?: boolean;
}

export const router = (
  database: ContentDatabase,
  adminToken: string,
  activeGames?: () => Promise<ActiveGame[]>,
): express.Router => {
  const api = express.Router();
  api.use(express.urlencoded({ extended: false }));

  // Scope auth to our own paths only: this router is mounted at
  // /api alongside the game routes, which must stay untouched.
  api.use(["/content", "/log", "/analytics"], (req: Request, res: Response, next: NextFunction) => {
    // The pageview beacon is public by design; it is handled by a
    // route registered after this router, so let it fall through.
    if (req.path === "/analytics/pageview" || req.url === "/pageview") {
      next();
      return;
    }
    if (!authorized(req, adminToken)) {
      res
        .status(HttpStatus.UNAUTHORIZED)
        .json({ error: "Unauthorized" });
      return;
    }
    next();
  });

  const handle =
    (
      run: (req: Request) => Promise<unknown>,
    ): ((req: Request, res: Response) => Promise<void>) =>
    async (req, res) => {
      try {
        res.json(await run(req));
      } catch (error) {
        res
          .status(HttpStatus.INTERNAL_SERVER_ERROR)
          .json({ error: "InternalServerError" });
        throw error;
      }
    };

  api.get(
    "/content/summary",
    handle(async () => {
      const tables = [
        "decks",
        "black_cards",
        "white_cards",
        "virtual_players",
        "virtual_lines",
        "pope_facts",
        "game_name_parts",
        "personality_themes",
        "game_log",
        "game_log_players",
        "custom_black_cards",
        "custom_white_cards",
        "web_events",
        "lobby_log",
        "rounds",
        "plays",
        "player_events",
        "bushwick_events",
        "chat_events",
        "virtual_lines_spoken",
      ];
      const counts: { [table: string]: number } = {};
      for (const table of tables) {
        const rows = await database.query(
          `SELECT COUNT(*)::int AS count FROM ${SCHEMA}.${table};`,
        );
        counts[table] = rows[0]?.["count"] as number;
      }
      return counts;
    }),
  );

  api.get(
    "/content/decks",
    handle(async () =>
      database.query(
        `SELECT id, name, language, author, translator,
                call_count, response_count, seeded_at
         FROM ${SCHEMA}.decks ORDER BY id;`,
      ),
    ),
  );

  api.get(
    "/content/cards",
    handle(async (req) => {
      const type = text(req, "type") ?? "white";
      const deck = text(req, "deck");
      const q = text(req, "q");
      const episode = text(req, "episode");
      const where: string[] = [];
      const values: unknown[] = [];
      const add = (clause: string, value: unknown): void => {
        values.push(value);
        where.push(clause.replace("$?", `$${values.length}`));
      };
      if (deck !== undefined) {
        add("deck_id = $?", deck);
      }
      if (q !== undefined) {
        add("text ILIKE $?", `%${q}%`);
      }
      if (type === "black") {
        const pick = text(req, "pick");
        if (pick !== undefined) {
          add("pick = $?", Number(pick));
        }
        values.push(limitOf(req), offsetOf(req));
        return database.query(
          `SELECT deck_id, position, text, parts, pick
           FROM ${SCHEMA}.black_cards
           ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
           ORDER BY deck_id, position
           LIMIT $${values.length - 1} OFFSET $${values.length};`,
          values,
        );
      }
      if (episode !== undefined) {
        add("episode = $?", Number(episode));
      }
      values.push(limitOf(req), offsetOf(req));
      return database.query(
        `SELECT deck_id, position, text, segments, episode
         FROM ${SCHEMA}.white_cards
         ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY deck_id, position
         LIMIT $${values.length - 1} OFFSET $${values.length};`,
        values,
      );
    }),
  );

  api.get(
    "/content/virtuals",
    handle(async () =>
      database.query(
        `SELECT v.name, v.talk_rate, v.join_greeting, v.tastes,
                (SELECT COUNT(*)::int FROM ${SCHEMA}.virtual_lines l
                 WHERE l.virtual_name = v.name) AS line_count
         FROM ${SCHEMA}.virtual_players v ORDER BY v.name;`,
      ),
    ),
  );

  api.get(
    "/content/virtuals/:name",
    handle(async (req) => {
      const name = req.params["name"] as string;
      const virtuals = await database.query(
        `SELECT name, talk_rate, join_greeting, tastes
         FROM ${SCHEMA}.virtual_players WHERE name = $1;`,
        [name],
      );
      if (virtuals.length === 0) {
        return { error: "NotFound", name };
      }
      const lines = await database.query(
        `SELECT scope, category, position, line, metadata
         FROM ${SCHEMA}.virtual_lines
         WHERE virtual_name = $1
         ORDER BY scope, category, position;`,
        [name],
      );
      return { ...virtuals[0], lines };
    }),
  );

  api.get(
    "/content/lines",
    handle(async (req) => {
      const where: string[] = [];
      const values: unknown[] = [];
      const add = (clause: string, value: unknown): void => {
        values.push(value);
        where.push(clause.replace("$?", `$${values.length}`));
      };
      const q = text(req, "q");
      if (q !== undefined) {
        add("line ILIKE $?", `%${q}%`);
      }
      const virtual = text(req, "virtual");
      if (virtual !== undefined) {
        add("virtual_name = $?", virtual);
      }
      const category = text(req, "category");
      if (category !== undefined) {
        add("category = $?", category);
      }
      const scope = text(req, "scope");
      if (scope !== undefined) {
        add("scope = $?", scope);
      }
      values.push(limitOf(req), offsetOf(req));
      return database.query(
        `SELECT scope, virtual_name, category, position, line, metadata
         FROM ${SCHEMA}.virtual_lines
         ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY virtual_name NULLS LAST, category, position
         LIMIT $${values.length - 1} OFFSET $${values.length};`,
        values,
      );
    }),
  );

  api.get(
    "/content/pope-facts",
    handle(async (req) => {
      const where: string[] = [];
      const values: unknown[] = [];
      const q = text(req, "q");
      if (q !== undefined) {
        values.push(`%${q}%`);
        where.push(`fact ILIKE $${values.length}`);
      }
      const year = text(req, "year");
      if (year !== undefined) {
        values.push(Number(year));
        where.push(`year = $${values.length}`);
      }
      values.push(limitOf(req), offsetOf(req));
      return database.query(
        `SELECT position, year, fact FROM ${SCHEMA}.pope_facts
         ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY position
         LIMIT $${values.length - 1} OFFSET $${values.length};`,
        values,
      );
    }),
  );

  api.get(
    "/content/game-names",
    handle(async (req) => {
      const kind = text(req, "kind");
      const q = text(req, "q");
      const where: string[] = [];
      const values: unknown[] = [];
      if (kind !== undefined) {
        values.push(kind);
        where.push(`kind = $${values.length}`);
      }
      if (q !== undefined) {
        values.push(`%${q}%`);
        where.push(`value ILIKE $${values.length}`);
      }
      values.push(limitOf(req), offsetOf(req));
      return database.query(
        `SELECT kind, position, value FROM ${SCHEMA}.game_name_parts
         ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY kind, position
         LIMIT $${values.length - 1} OFFSET $${values.length};`,
        values,
      );
    }),
  );

  api.get(
    "/content/themes",
    handle(async () =>
      database.query(
        `SELECT theme, keywords FROM ${SCHEMA}.personality_themes
         ORDER BY theme;`,
      ),
    ),
  );

  api.get(
    "/log/games",
    handle(async (req) => {
      const where: string[] = [];
      const values: unknown[] = [];
      const player = text(req, "player");
      if (player !== undefined) {
        values.push(player);
        where.push(
          `EXISTS (SELECT 1 FROM ${SCHEMA}.game_log_players p
                   WHERE p.game_log_id = g.id AND p.player_name = $${values.length})`,
        );
      }
      const startedBy = text(req, "startedBy");
      if (startedBy !== undefined) {
        values.push(startedBy);
        where.push(`g.started_by = $${values.length}`);
      }
      const since = text(req, "since");
      if (since !== undefined) {
        values.push(since);
        where.push(`g.started_at >= $${values.length}`);
      }
      values.push(limitOf(req), offsetOf(req));
      return database.query(
        `SELECT g.id, g.game_code, g.lobby_name, g.started_at,
                g.started_by, g.virtual_names, g.ended_at,
                g.winner_names, g.scores, g.end_reason,
                (SELECT COUNT(*)::int FROM ${SCHEMA}.game_log_players p
                 WHERE p.game_log_id = g.id) AS player_count
         FROM ${SCHEMA}.game_log g
         ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY g.started_at DESC
         LIMIT $${values.length - 1} OFFSET $${values.length};`,
        values,
      );
    }),
  );

  api.get(
    "/log/games/:id",
    handle(async (req) => {
      const id = Number(req.params["id"]);
      const games = await database.query(
        `SELECT * FROM ${SCHEMA}.game_log WHERE id = $1;`,
        [id],
      );
      if (games.length === 0) {
        return { error: "NotFound", id };
      }
      const players = await database.query(
        `SELECT player_name, is_virtual, role, joined_at
         FROM ${SCHEMA}.game_log_players
         WHERE game_log_id = $1 ORDER BY joined_at, id;`,
        [id],
      );
      return { ...games[0], players };
    }),
  );

  const customCards =
    (table: string, textColumn: string) =>
    async (req: Request): Promise<unknown> => {
      const where: string[] = [];
      const values: unknown[] = [];
      const createdBy = text(req, "createdBy");
      if (createdBy !== undefined) {
        values.push(createdBy);
        where.push(`created_by = $${values.length}`);
      }
      const q = text(req, "q");
      if (q !== undefined) {
        values.push(`%${q}%`);
        where.push(`${textColumn} ILIKE $${values.length}`);
      }
      const since = text(req, "since");
      if (since !== undefined) {
        values.push(since);
        where.push(`created_at >= $${values.length}`);
      }
      values.push(limitOf(req), offsetOf(req));
      return database.query(
        `SELECT * FROM ${SCHEMA}.${table}
         ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
         ORDER BY created_at DESC, id DESC
         LIMIT $${values.length - 1} OFFSET $${values.length};`,
        values,
      );
    };

  api.get(
    "/log/custom-black-cards",
    handle(customCards("custom_black_cards", "prompt_text")),
  );

  api.get(
    "/log/custom-white-cards",
    handle(customCards("custom_white_cards", "response_text")),
  );

  // ---- Analytics -------------------------------------------------
  // One summary payload powers both the JSON endpoint and the
  // server-rendered admin page. `days` bounds every section.

  const daysOf = (req: Request): number => {
    const parsed = Number(req.query["days"] ?? 30);
    return Number.isFinite(parsed)
      ? Math.min(3650, Math.max(1, Math.floor(parsed)))
      : 30;
  };

  const analyticsSummary = async (
    days: number,
  ): Promise<{ [section: string]: unknown }> => {
    const since = `NOW() - ($1 || ' days')::interval`;
    const q = (
      text: string,
      values: unknown[] = [days],
    ): Promise<{ [column: string]: unknown }[]> =>
      database.query(text, values);

    const traffic = await q(
      `SELECT COUNT(*)::int AS views,
              COUNT(*) FILTER (WHERE is_bot)::int
                AS bot_views,
              COUNT(DISTINCT (occurred_at::date, visitor_hash))::int
                AS visitor_days,
              COUNT(*) FILTER (
                WHERE display_mode IN ('standalone', 'minimal-ui', 'fullscreen')
              )::int AS pwa_views,
              COUNT(DISTINCT (occurred_at::date, visitor_hash)) FILTER (
                WHERE display_mode IN ('standalone', 'minimal-ui', 'fullscreen')
              )::int AS pwa_visitor_days
       FROM ${SCHEMA}.web_events
       WHERE occurred_at >= ${since};`,
    );
    const funnel = await q(
      `SELECT
         (SELECT COUNT(*)::int FROM ${SCHEMA}.lobby_log
          WHERE created_at >= ${since}) AS lobbies_created,
         (SELECT COUNT(*)::int FROM ${SCHEMA}.game_log
          WHERE started_at >= ${since}) AS games_started,
         (SELECT COUNT(*)::int FROM ${SCHEMA}.game_log
          WHERE ended_at >= ${since}) AS games_finished,
         (SELECT COUNT(DISTINCT player_name)::int
          FROM ${SCHEMA}.player_events
          WHERE event_type IN ('joined', 'rejoined')
            AND is_virtual = FALSE
            AND occurred_at >= ${since}) AS distinct_players;`,
    );
    const gamesByDay = await q(
      `SELECT started_at::date AS day, COUNT(*)::int AS games
       FROM ${SCHEMA}.game_log
       WHERE started_at >= ${since}
       GROUP BY day ORDER BY day;`,
    );
    const viewsByDay = await q(
      `SELECT occurred_at::date AS day, COUNT(*)::int AS views,
              COUNT(DISTINCT visitor_hash)::int AS uniques
       FROM ${SCHEMA}.web_events
       WHERE occurred_at >= ${since} AND is_bot = FALSE
       GROUP BY day ORDER BY day;`,
    );
    const topOf = (column: string, table: string, when: string) =>
      q(
        `SELECT ${column} AS label, COUNT(*)::int AS count
         FROM ${SCHEMA}.${table}
         WHERE ${when} >= ${since} AND ${column} IS NOT NULL
         GROUP BY label ORDER BY count DESC, label LIMIT 15;`,
      );
    const gameShape = await q(
      `SELECT COUNT(*)::int AS games,
              COUNT(ended_at)::int AS finished,
              ROUND(AVG(EXTRACT(EPOCH FROM (ended_at - started_at))))::int
                AS avg_duration_seconds,
              (SELECT ROUND(AVG(rounds), 1) FROM (
                 SELECT COUNT(*) AS rounds FROM ${SCHEMA}.rounds r
                 JOIN ${SCHEMA}.game_log g ON g.id = r.game_log_id
                 WHERE g.started_at >= ${since}
                 GROUP BY r.game_log_id) per_game) AS avg_rounds,
              (SELECT ROUND(AVG(players), 1) FROM (
                 SELECT COUNT(*) AS players
                 FROM ${SCHEMA}.game_log_players p
                 JOIN ${SCHEMA}.game_log g ON g.id = p.game_log_id
                 WHERE g.started_at >= ${since}
                 GROUP BY p.game_log_id) per_game) AS avg_players
       FROM ${SCHEMA}.game_log
       WHERE started_at >= ${since};`,
    );
    const endReasons = await q(
      `SELECT end_reason AS label, COUNT(*)::int AS count
       FROM ${SCHEMA}.game_log
       WHERE ended_at >= ${since} AND end_reason IS NOT NULL
       GROUP BY label ORDER BY count DESC;`,
    );
    const houseRuleNames: Record<string, string> = {
      winnersPick: "Head Hobo's Pick",
      rando: "Retard in Boy's Room",
      packingHeat: "Packing a Blackjack",
      reboot: "The Crackdown",
      czarChoices: "Chris Brown Rule",
      neverHaveIEver: "Bushwick",
      bushwickCustom: "Bushwick: Allow a custom response",
      noHobo: "#NoHobo",
      happyEnding: "Happy Ending",
    };
    const houseRules = (
      await q(
        `SELECT rule AS label, COUNT(*)::int AS count
       FROM ${SCHEMA}.game_log g,
            jsonb_array_elements_text(
              COALESCE(g.config -> 'houseRulesEnabled', '[]'::jsonb)
            ) AS rule
       WHERE g.started_at >= ${since}
       GROUP BY label ORDER BY count DESC, label;`,
      )
    ).map((row) => ({
      ...row,
      label: houseRuleNames[String(row["label"])] ?? row["label"],
    }));
    const virtuals = await q(
      `SELECT v.name,
              (SELECT COUNT(*)::int FROM ${SCHEMA}.game_log g
               WHERE g.virtual_names @> to_jsonb(v.name)
                 AND g.started_at >= ${since}) AS games,
              (SELECT COUNT(*)::int FROM ${SCHEMA}.rounds r
               WHERE r.winner_name = v.name
                 AND r.started_at >= ${since}) AS round_wins,
              (SELECT COUNT(*)::int FROM ${SCHEMA}.game_log g
               WHERE g.winner_names @> to_jsonb(v.name)
                 AND g.ended_at >= ${since}) AS game_wins,
              (SELECT COUNT(*)::int
               FROM ${SCHEMA}.virtual_lines_spoken l
               WHERE l.virtual_name = v.name
                 AND l.occurred_at >= ${since}) AS lines_spoken,
              (SELECT COUNT(*)::int FROM ${SCHEMA}.bushwick_events b
               WHERE b.player_name = v.name AND b.is_virtual
                 AND b.occurred_at >= ${since}) AS bushwicks
       FROM ${SCHEMA}.virtual_players v
       ORDER BY games DESC, round_wins DESC, v.name;`,
    );
    const lineCategories = await q(
      `SELECT virtual_name, category, COUNT(*)::int AS count
       FROM ${SCHEMA}.virtual_lines_spoken
       WHERE occurred_at >= ${since}
       GROUP BY virtual_name, category
       ORDER BY virtual_name, count DESC;`,
    );
    const whiteMostPlayed = await q(
      `SELECT card_text, deck_id, episode,
              COUNT(*)::int AS plays,
              COUNT(*) FILTER (WHERE won)::int AS wins
       FROM ${SCHEMA}.plays
       WHERE submitted_at >= ${since}
       GROUP BY card_text, deck_id, episode
       ORDER BY plays DESC, wins DESC LIMIT 25;`,
    );
    const whiteBestWinRate = await q(
      `SELECT card_text, deck_id, episode,
              COUNT(*)::int AS plays,
              COUNT(*) FILTER (WHERE won)::int AS wins,
              ROUND(100.0 * COUNT(*) FILTER (WHERE won) / COUNT(*))::int
                AS win_percent
       FROM ${SCHEMA}.plays
       WHERE submitted_at >= ${since}
       GROUP BY card_text, deck_id, episode
       HAVING COUNT(*) >= 5
       ORDER BY win_percent DESC, plays DESC LIMIT 25;`,
    );
    const whiteNeverPlayed = await q(
      `SELECT COUNT(*)::int AS never_played,
              (SELECT COUNT(*)::int FROM ${SCHEMA}.white_cards)
                AS total_cards
       FROM ${SCHEMA}.white_cards w
       WHERE NOT EXISTS (
         SELECT 1 FROM ${SCHEMA}.plays p
         WHERE p.card_text = w.text AND p.deck_id = w.deck_id
       );`,
      [],
    );
    const blackCards = await q(
      `SELECT black_text, black_deck_id,
              COUNT(*)::int AS rounds,
              ROUND(AVG(duration_seconds))::int AS avg_duration_seconds
       FROM ${SCHEMA}.rounds
       WHERE started_at >= ${since} AND black_text IS NOT NULL
       GROUP BY black_text, black_deck_id
       ORDER BY rounds DESC, avg_duration_seconds DESC NULLS LAST
       LIMIT 25;`,
    );
    const chat = await q(
      `SELECT COUNT(*)::int AS messages,
              COALESCE(SUM(mention_count), 0)::int AS mentions,
              COUNT(*) FILTER (WHERE is_virtual)::int AS virtual_messages
       FROM ${SCHEMA}.chat_events
       WHERE occurred_at >= ${since};`,
    );
    const topChatters = await q(
      `SELECT player_name, is_virtual, COUNT(*)::int AS messages,
              COALESCE(SUM(mention_count), 0)::int AS mentions_sent
       FROM ${SCHEMA}.chat_events
       WHERE occurred_at >= ${since}
       GROUP BY player_name, is_virtual
       ORDER BY messages DESC LIMIT 15;`,
    );
    const bushwicks = await q(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE used_wildcard)::int AS wildcards,
              COUNT(*) FILTER (WHERE is_virtual)::int AS by_virtuals
       FROM ${SCHEMA}.bushwick_events
       WHERE occurred_at >= ${since};`,
    );
    const topPlayers = await q(
      `SELECT p.player_name,
              COUNT(DISTINCT p.game_log_id)::int AS games,
              COUNT(*) FILTER (
                WHERE g.winner_names @> to_jsonb(p.player_name)
              )::int AS game_wins,
              (SELECT COUNT(*)::int FROM ${SCHEMA}.rounds r
               WHERE r.winner_name = p.player_name
                 AND r.started_at >= ${since}) AS round_wins
       FROM ${SCHEMA}.game_log_players p
       JOIN ${SCHEMA}.game_log g ON g.id = p.game_log_id
       WHERE p.is_virtual = FALSE AND g.started_at >= ${since}
       GROUP BY p.player_name
       ORDER BY games DESC, game_wins DESC LIMIT 25;`,
    );

    // Player reports: newest first, pruned past 90 days on read.
    await q(
      `DELETE FROM ${SCHEMA}.player_reports
       WHERE created_at < NOW() - INTERVAL '90 days';`,
      [],
    ).catch(() => []);
    const reports = await q(
      `SELECT game_code, lobby_name, reported_name, reporter_name,
              reason, note, context, created_at
       FROM ${SCHEMA}.player_reports
       ORDER BY created_at DESC LIMIT 100;`,
      [],
    ).catch(() => []);

    return {
      days,
      reports,
      traffic: traffic[0],
      funnel: funnel[0],
      viewsByDay,
      gamesByDay,
      referrers: await topOf("referrer_host", "web_events", "occurred_at"),
      devices: await topOf("device", "web_events", "occurred_at"),
      browsers: await topOf("browser", "web_events", "occurred_at"),
      operatingSystems: await topOf("os", "web_events", "occurred_at"),
      geoPoints: {
        // No coordinate filter here: a country with any activity
        // gets filled in on the map even if its views have no
        // coordinates (AVG simply ignores nulls for the blob).
        countries: await q(
          `SELECT country AS label, MAX(country_code) AS country_code,
                  COUNT(*)::int AS count,
                  AVG(latitude) AS latitude, AVG(longitude) AS longitude
           FROM ${SCHEMA}.web_events
           WHERE occurred_at >= ${since} AND country IS NOT NULL
           GROUP BY country ORDER BY count DESC LIMIT 100;`,
        ),
        regions: await q(
          `SELECT region AS label, country, COUNT(*)::int AS count,
                  AVG(latitude) AS latitude, AVG(longitude) AS longitude
           FROM ${SCHEMA}.web_events
           WHERE occurred_at >= ${since} AND region IS NOT NULL
             AND latitude IS NOT NULL AND longitude IS NOT NULL
           GROUP BY region, country ORDER BY count DESC LIMIT 100;`,
        ),
        cities: await q(
          `SELECT city AS label, region, country, COUNT(*)::int AS count,
                  AVG(latitude) AS latitude, AVG(longitude) AS longitude
           FROM ${SCHEMA}.web_events
           WHERE occurred_at >= ${since} AND city IS NOT NULL
             AND latitude IS NOT NULL AND longitude IS NOT NULL
           GROUP BY city, region, country ORDER BY count DESC LIMIT 100;`,
        ),
        coverage: (
          await q(
            `SELECT COUNT(*)::int AS total,
                    COUNT(latitude)::int AS mapped
             FROM ${SCHEMA}.web_events
             WHERE occurred_at >= ${since} AND country IS NOT NULL;`,
          )
        )[0],
      },
      countries: await topOf("country", "web_events", "occurred_at"),
      regions: await topOf("region", "web_events", "occurred_at"),
      cities: await topOf("city", "web_events", "occurred_at"),
      gameShape: gameShape[0],
      endReasons,
      houseRules,
      virtuals,
      lineCategories,
      whiteMostPlayed,
      whiteBestWinRate,
      whiteNeverPlayed: whiteNeverPlayed[0],
      blackCards,
      chat: chat[0],
      topChatters,
      bushwicks: bushwicks[0],
      topPlayers,
      ntfy: {
        configured: database.ntfyConfigured(),
        enabled: await database.ntfyEnabled().catch(() => true),
      },
    };
  };

  api.get(
    "/analytics/summary",
    handle(async (req) => analyticsSummary(daysOf(req))),
  );

  // Runtime toggle for ntfy new-game notifications. Token auth
  // is enforced by the router middleware above. Accepts a form
  // POST from the admin page (redirects back) or JSON.
  api.post("/analytics/ntfy-toggle", async (req, res) => {
    try {
      const body = (req.body ?? {}) as { enabled?: unknown };
      const queryEnabled = req.query["enabled"];
      const requested =
        body.enabled !== undefined ? body.enabled : queryEnabled;
      const enabled =
        requested === undefined
          ? !(await database.ntfyEnabled())
          : requested === true || requested === "true" || requested === "1";
      const state = await database.setNtfyEnabled(enabled);
      const token =
        typeof req.query["token"] === "string" ? req.query["token"] : undefined;
      if (token !== undefined && req.get("content-type")?.includes("form")) {
        res.redirect(
          `/api/analytics?days=${daysOf(req)}&token=${encodeURIComponent(token)}`,
        );
        return;
      }
      res.json({ configured: database.ntfyConfigured(), enabled: state });
    } catch (error) {
      res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json({ error: "InternalServerError" });
      throw error;
    }
  });

  const escapeHtml = (value: unknown): string =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const table = (
    title: string,
    rows: unknown,
    columns: [string, string][],
  ): string => {
    const list = Array.isArray(rows) ? rows : [];
    if (list.length === 0) {
      return `<h2>${escapeHtml(title)}</h2><p class="empty">No data yet.</p>`;
    }
    const head = columns
      .map(([, label]) => `<th>${escapeHtml(label)}</th>`)
      .join("");
    const body = list
      .map((row) => {
        const record = row as { [key: string]: unknown };
        return `<tr>${columns
          .map(([key]) => `<td>${escapeHtml(record[key])}</td>`)
          .join("")}</tr>`;
      })
      .join("");
    return `<h2>${escapeHtml(title)}</h2><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  };

  const facts = (
    title: string,
    record: unknown,
    labels: [string, string][],
  ): string => {
    const values = (record ?? {}) as { [key: string]: unknown };
    const items = labels
      .map(
        ([key, label]) =>
          `<div class="fact"><span>${escapeHtml(label)}</span><strong>${escapeHtml(values[key] ?? 0)}</strong></div>`,
      )
      .join("");
    return `<h2>${escapeHtml(title)}</h2><div class="facts">${items}</div>`;
  };

  api.get("/analytics", async (req, res) => {
    try {
      const days = daysOf(req);
      const summary = await analyticsSummary(days);
      const liveGames = activeGames ? await activeGames() : [];
      const liveSection = `<h2>Active games (${liveGames.length})</h2>${
        liveGames.length === 0
          ? '<p class="empty">No active games right now.</p>'
          : `<table><thead><tr><th>Game</th><th>Code</th><th>State</th><th>Players</th><th>Spectators</th></tr></thead><tbody>${liveGames
              .map(
                (g) =>
                  `<tr><td><a href="/?join=${encodeURIComponent(g.gameCode)}">${escapeHtml(g.name)}</a>${g.password ? " 🔒" : ""}</td><td><a href="/?join=${encodeURIComponent(g.gameCode)}">${escapeHtml(g.gameCode)}</a></td><td>${escapeHtml(g.state)}</td><td>${g.users.players}</td><td>${g.users.spectators}</td></tr>`,
              )
              .join("")}</tbody></table>`
      }`;
      const reportRows = Array.isArray(summary["reports"])
        ? (summary["reports"] as { [key: string]: unknown }[])
        : [];
      const reportsSection = `<h2>Reports (${reportRows.length})</h2>${
        reportRows.length === 0
          ? '<p class="empty">No reports. Good table manners all around.</p>'
          : `<table><thead><tr><th>When</th><th>Game</th><th>Reported</th><th>Reporter</th><th>Reason</th><th>Note / context</th></tr></thead><tbody>${reportRows
              .map((r) => {
                const context = (r["context"] ?? {}) as {
                  chat?: string[];
                  customCards?: string[];
                };
                const contextText = [
                  ...(context.chat ?? []).map((line) => `chat: ${line}`),
                  ...(context.customCards ?? []).map(
                    (line) => `card: ${line}`,
                  ),
                ].join(" · ");
                const when = r["created_at"]
                  ? new Date(String(r["created_at"])).toLocaleString()
                  : "";
                return `<tr><td>${escapeHtml(when)}</td><td>${escapeHtml(r["lobby_name"])} (${escapeHtml(r["game_code"])})</td><td>${escapeHtml(r["reported_name"])}</td><td>${escapeHtml(r["reporter_name"])}</td><td>${escapeHtml(r["reason"])}</td><td>${escapeHtml(r["note"] ?? "")}${r["note"] && contextText ? "<br>" : ""}${escapeHtml(contextText)}</td></tr>`;
              })
              .join("")}</tbody></table>`
      }`;
      const dayLinks = [7, 30, 90, 365]
        .map((option) => {
          const token =
            typeof req.query["token"] === "string"
              ? `&token=${encodeURIComponent(req.query["token"])}`
              : "";
          return `<a href="?days=${option}${token}">${option}d</a>`;
        })
        .join(" · ");
      const ntfy = (summary["ntfy"] ?? {}) as {
        configured?: boolean;
        enabled?: boolean;
      };
      const pageToken =
        typeof req.query["token"] === "string" ? req.query["token"] : "";
      const ntfyControl = ntfy.configured
        ? `<h2>New-game phone notifications (ntfy)</h2>
<form method="post" action="/api/analytics/ntfy-toggle?days=${days}&token=${encodeURIComponent(pageToken)}">
<div class="radio-row" role="radiogroup" aria-label="New-game phone notifications">
<label class="radio-option"><input type="radio" name="enabled" value="true"${ntfy.enabled ? " checked" : ""}> On</label>
<label class="radio-option"><input type="radio" name="enabled" value="false"${ntfy.enabled ? "" : " checked"}> Off</label>
</div>
<noscript><button type="submit" class="apply-button">Apply</button></noscript>
</form>`
        : `<h2>New-game phone notifications (ntfy)</h2><p class="empty">Not configured (no topic set).</p>`;
      const categories: [string, string][] = [
        ["traffic", "Traffic"],
        ["audience", "Audience & geo"],
        ["games", "Games & house rules"],
        ["virtuals", "Virtual players"],
        ["players", "Players & chat"],
        ["cards", "Cards"],
      ];
      const categoryFilter = `<details class="category-filter">
<summary id="category-summary">Categories: All</summary>
<div class="category-options">
${categories
  .map(
    ([id, label]) =>
      `<label class="category-option"><input type="checkbox" class="category-checkbox" value="${id}" checked> ${escapeHtml(label)}</label>`,
  )
  .join("\n")}
<div class="category-buttons">
<button type="button" id="category-none" class="apply-button">None</button>
<button type="button" id="category-all" class="apply-button">All</button>
</div>
</div>
</details>`;
      const section = (category: string, html: string): string =>
        `<section data-category="${category}">${html}</section>`;
      const geoPoints = (summary["geoPoints"] ?? {}) as {
        countries?: unknown[];
        regions?: unknown[];
        cities?: unknown[];
        coverage?: { total?: number; mapped?: number };
      };
      const geoJson = JSON.stringify({
        countries: geoPoints.countries ?? [],
        regions: geoPoints.regions ?? [],
        cities: geoPoints.cities ?? [],
      }).replace(/</g, "\\u003c");
      // Per-country polygons (Natural Earth, embedded): the page
      // script fills in any country with activity in range.
      const countryPaths = WORLD_COUNTRIES.map(
        (c) =>
          `<path class="geo-country" data-code="${escapeHtml(c.code)}" data-name="${escapeHtml(c.name)}" d="${c.path}"></path>`,
      ).join("");
      const geoMap = `<h2>Audience heatmap</h2>
<div class="geo-map-wrap" id="geo-map-wrap">
<div class="geo-map-controls">
<label class="geo-layer"><input type="checkbox" class="geo-layer-toggle" value="countries" checked> Countries</label>
<label class="geo-layer"><input type="checkbox" class="geo-layer-toggle" value="regions" checked> States</label>
<label class="geo-layer"><input type="checkbox" class="geo-layer-toggle" value="cities" checked> Cities</label>
<button type="button" id="geo-popout" class="apply-button">Pop out</button>
</div>
<svg id="geo-map" viewBox="0 0 1000 500" role="img" aria-label="Audience heatmap"><g id="geo-countries">${countryPaths}</g></svg>
<p class="geo-note" id="geo-note"></p>
</div>
<div class="geo-overlay" id="geo-overlay" hidden>
<div class="geo-overlay-bar">
<button type="button" id="geo-zoom-in" class="apply-button" aria-label="Zoom in">+</button>
<button type="button" id="geo-zoom-out" class="apply-button" aria-label="Zoom out">−</button>
<button type="button" id="geo-zoom-reset" class="apply-button">Reset</button>
<span class="spacer"></span>
<button type="button" id="geo-close" class="apply-button">Close</button>
</div>
<div id="geo-overlay-slot"></div>
</div>
<script type="application/json" id="geo-data">${geoJson}</script>`;
      // Helmet's default CSP (script-src 'self', script-src-attr 'none')
      // blocks this page's inline script, so the category filter and the
      // radio auto-submit never ran. Allow exactly this response's script
      // via a per-response nonce; every other route keeps the strict CSP.
      const nonce = randomBytes(16).toString("base64");
      res.set(
        "Content-Security-Policy",
        "default-src 'self';base-uri 'self';block-all-mixed-content;" +
          "font-src 'self' https: data:;form-action 'self';" +
          "frame-ancestors 'self';img-src 'self' data:;object-src 'none';" +
          `script-src 'self' 'nonce-${nonce}';script-src-attr 'none';` +
          "style-src 'self' https: 'unsafe-inline';upgrade-insecure-requests",
      );
      res
        .type("html")
        .send(
          `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PoT Against Humanity — Analytics</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 1rem auto; max-width: 60rem; padding: 0 1rem; background: #15013d; color: #f3efff; }
  h1 { font-size: 1.4rem; } h2 { font-size: 1.05rem; margin-top: 1.6rem; color: #d9c8ff; }
  table { border-collapse: collapse; width: 100%; font-size: 0.85rem; }
  th, td { text-align: left; padding: 0.3rem 0.5rem; border-bottom: 1px solid #3a1a7a; vertical-align: top; }
  th { color: #b79aff; }
  .facts { display: flex; flex-wrap: wrap; gap: 0.6rem; }
  .fact { background: #290062; border-radius: 0.6rem; padding: 0.6rem 0.9rem; display: flex; flex-direction: column; }
  .fact span { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em; color: #b79aff; }
  .fact strong { font-size: 1.25rem; }
  .empty { color: #b79aff; } a { color: #f5d90a; }
  .radio-row { display: flex; gap: 0.6rem; flex-wrap: wrap; }
  .radio-option, .category-option { display: flex; align-items: center; gap: 0.5rem; background: #290062; border-radius: 0.6rem; padding: 0.7rem 1rem; cursor: pointer; min-height: 2.75rem; box-sizing: border-box; }
  .radio-option input, .category-option input { width: 1.25rem; height: 1.25rem; accent-color: #f5d90a; flex: none; }
  .apply-button { background: #f5d90a; color: #290062; border: 0; border-radius: 0.6rem; padding: 0.7rem 1.2rem; font-weight: 700; font-size: 1rem; cursor: pointer; min-height: 2.75rem; }
  .category-filter { margin: 1rem 0 0.4rem; }
  .category-filter summary { background: #290062; border-radius: 0.6rem; padding: 0.7rem 1rem; cursor: pointer; min-height: 2.75rem; box-sizing: border-box; display: flex; align-items: center; gap: 0.5rem; font-weight: 700; list-style: none; }
  .category-filter summary::-webkit-details-marker { display: none; }
  .category-filter summary::before { content: "▸"; color: #f5d90a; flex: none; }
  .category-filter[open] summary::before { content: "▾"; }
  .category-options { display: flex; flex-direction: column; gap: 0.4rem; margin-top: 0.4rem; }
  .category-buttons { display: flex; gap: 0.4rem; }
  .category-buttons .apply-button { flex: 1; }
  section[hidden] { display: none; }
  .geo-map-wrap { background: #0d0221; border-radius: 0.6rem; padding: 0.6rem; }
  .geo-map-controls { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; margin-bottom: 0.5rem; }
  .geo-layer { display: flex; align-items: center; gap: 0.4rem; background: #290062; border-radius: 0.6rem; padding: 0.5rem 0.8rem; cursor: pointer; min-height: 2.75rem; box-sizing: border-box; }
  .geo-layer input { width: 1.25rem; height: 1.25rem; accent-color: #f5d90a; }
  .geo-map-controls .apply-button { margin-left: auto; }
  #geo-map { width: 100%; height: auto; display: block; touch-action: none; border-radius: 0.4rem; }
  .geo-country { fill: #452583; stroke: #8b6fd8; stroke-width: 0.8; vector-effect: non-scaling-stroke; fill-rule: evenodd; }
  .geo-note { color: #b79aff; font-size: 0.8rem; margin: 0.5rem 0 0; }
  .geo-overlay { position: fixed; inset: 0; background: #0d0221; z-index: 50; display: flex; flex-direction: column; padding: 0.6rem; box-sizing: border-box; }
  .geo-overlay[hidden] { display: none; }
  .geo-overlay-bar { display: flex; gap: 0.4rem; align-items: center; margin-bottom: 0.5rem; flex-wrap: wrap; }
  .geo-overlay-bar .spacer { flex: 1; }
  .geo-overlay .geo-map-wrap { flex: 1; display: flex; flex-direction: column; min-height: 0; }
  .geo-overlay #geo-map { flex: 1; height: 100%; }
  footer { margin-top: 2.5rem; font-size: 0.75rem; color: #b79aff; }
</style></head><body>
<h1>PoT Against Humanity — Analytics (last ${days} days)</h1>
<p>${dayLinks}</p>
${liveSection}
${reportsSection}
${ntfyControl}
${categoryFilter}
${section("traffic", facts("Traffic", summary["traffic"], [["views", "Page views"], ["visitor_days", "Visitor-days"], ["bot_views", "Bot views"], ["pwa_views", "PWA page views"], ["pwa_visitor_days", "PWA visitor-days"]]))}
${section("games", facts("Funnel", summary["funnel"], [["lobbies_created", "Lobbies created"], ["games_started", "Games started"], ["games_finished", "Games finished"], ["distinct_players", "Distinct players"]]))}
${section("games", facts("Games", summary["gameShape"], [["games", "Games"], ["finished", "Finished"], ["avg_duration_seconds", "Avg seconds"], ["avg_rounds", "Avg rounds"], ["avg_players", "Avg players"]]))}
${section("players", facts("Chat & Bushwick", { ...(summary["chat"] as object), ...(summary["bushwicks"] as object) }, [["messages", "Chat messages"], ["mentions", "@-mentions"], ["virtual_messages", "Virtual messages"], ["total", "Bushwicks"], ["wildcards", "Wildcards"]]))}
${section("cards", facts("White Cards", summary["whiteNeverPlayed"], [["never_played", "Never played"], ["total_cards", "Total in decks"]]))}
${section("traffic", table("Views by day", summary["viewsByDay"], [["day", "Day"], ["views", "Views"], ["uniques", "Uniques"]]))}
${section("games", table("Games by day", summary["gamesByDay"], [["day", "Day"], ["games", "Games"]]))}
${section("traffic", table("Referrers", summary["referrers"], [["label", "Host"], ["count", "Views"]]))}
${section("audience", geoMap)}
${section("audience", table("Devices", summary["devices"], [["label", "Device"], ["count", "Views"]]))}
${section("audience", table("Browsers", summary["browsers"], [["label", "Browser"], ["count", "Views"]]))}
${section("audience", table("Operating systems", summary["operatingSystems"], [["label", "OS"], ["count", "Views"]]))}
${section("audience", table("Countries", summary["countries"], [["label", "Country"], ["count", "Views"]]))}
${section("audience", table("Regions", summary["regions"], [["label", "Region"], ["count", "Views"]]))}
${section("audience", table("Cities", summary["cities"], [["label", "City"], ["count", "Views"]]))}
${section("games", table("End reasons", summary["endReasons"], [["label", "Reason"], ["count", "Games"]]))}
${section("games", table("House rules used", summary["houseRules"], [["label", "Rule"], ["count", "Games"]]))}
${section("virtuals", table("Virtual players", summary["virtuals"], [["name", "Virtual"], ["games", "Games"], ["round_wins", "Round wins"], ["game_wins", "Game wins"], ["lines_spoken", "Lines"], ["bushwicks", "Bushwicks"]]))}
${section("virtuals", table("Virtual lines by category", summary["lineCategories"], [["virtual_name", "Virtual"], ["category", "Category"], ["count", "Lines"]]))}
${section("players", table("Top players", summary["topPlayers"], [["player_name", "Player"], ["games", "Games"], ["game_wins", "Game wins"], ["round_wins", "Round wins"]]))}
${section("cards", table("Most played White Cards", summary["whiteMostPlayed"], [["card_text", "Card"], ["deck_id", "Deck"], ["episode", "Ep."], ["plays", "Plays"], ["wins", "Wins"]]))}
${section("cards", table("Best White Card win rate (5+ plays)", summary["whiteBestWinRate"], [["card_text", "Card"], ["deck_id", "Deck"], ["episode", "Ep."], ["plays", "Plays"], ["wins", "Wins"], ["win_percent", "Win %"]]))}
${section("cards", table("Most played Black Cards", summary["blackCards"], [["black_text", "Card"], ["black_deck_id", "Deck"], ["rounds", "Rounds"], ["avg_duration_seconds", "Avg seconds"]]))}
${section("players", table("Top chatters", summary["topChatters"], [["player_name", "Player"], ["messages", "Messages"], ["mentions_sent", "@-mentions sent"]]))}
<footer>World map outline from Natural Earth (public domain). This product includes GeoLite2 data created by MaxMind, available from https://www.maxmind.com. Visitor identity is a daily-salted hash; raw IP addresses are never stored. Human chat content is never stored except the context snapshot captured when a player report is filed (kept 90 days).</footer>
<script nonce="${nonce}">
(function () {
  document.querySelectorAll('input[name="enabled"]').forEach(function (radio) {
    radio.addEventListener("change", function () { radio.form.submit(); });
  });
  var boxes = Array.prototype.slice.call(document.querySelectorAll(".category-checkbox"));
  var summary = document.getElementById("category-summary");
  var KEY = "pot-analytics-categories";
  function apply(save) {
    var selected = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
    document.querySelectorAll("section[data-category]").forEach(function (el) {
      el.hidden = selected.indexOf(el.getAttribute("data-category")) === -1;
    });
    summary.textContent = "Categories: " + (selected.length === boxes.length ? "All" : selected.length === 0 ? "None" : selected.length + " of " + boxes.length);
    if (save) { try { localStorage.setItem(KEY, JSON.stringify(selected)); } catch (e) {} }
  }
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (Array.isArray(saved)) boxes.forEach(function (b) { b.checked = saved.indexOf(b.value) !== -1; });
  } catch (e) {}
  boxes.forEach(function (b) { b.addEventListener("change", function () { apply(true); }); });
  document.getElementById("category-all").addEventListener("click", function () {
    boxes.forEach(function (b) { b.checked = true; });
    apply(true);
  });
  document.getElementById("category-none").addEventListener("click", function () {
    boxes.forEach(function (b) { b.checked = false; });
    apply(true);
  });
  apply(false);

  // ---- Audience geo heatmap (inline SVG, no external tiles) ----
  var geoData = { countries: [], regions: [], cities: [] };
  try { geoData = JSON.parse(document.getElementById("geo-data").textContent); } catch (e) {}
  var svg = document.getElementById("geo-map");
  var NS = "http://www.w3.org/2000/svg";
  function el(name, attrs, parent) {
    var node = document.createElementNS(NS, name);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }
  var view = { x: 0, y: 0, k: 1 };
  var root = el("g", {}, svg);
  el("rect", { x: 0, y: 0, width: 1000, height: 500, fill: "#15013d" }, root);
  for (var lon = -180; lon <= 180; lon += 30) {
    var gx = (lon + 180) / 360 * 1000;
    el("line", { x1: gx, y1: 0, x2: gx, y2: 500, stroke: "#3a1a7a", "stroke-width": 1 }, root);
  }
  for (var lat = -60; lat <= 60; lat += 30) {
    var gy = (90 - lat) / 180 * 500;
    el("line", { x1: 0, y1: gy, x2: 1000, y2: gy, stroke: "#3a1a7a", "stroke-width": 1 }, root);
  }
  // Per-country polygons (Natural Earth, embedded in the page markup):
  // move them into the zoomable root above the graticule, below the
  // blobs, and fill in every country with any activity in range.
  // Matching is by ISO code, falling back to name (with MaxMind
  // naming variants) for rows recorded before codes were captured.
  var countryGroup = document.getElementById("geo-countries");
  if (countryGroup) root.appendChild(countryGroup);
  var countryAliases = {
    "united states": "US", "south korea": "KR", "north korea": "KP",
    "czech republic": "CZ", "ivory coast": "CI", "swaziland": "SZ",
    "macedonia": "MK", "east timor": "TL", "cape verde": "CV",
    "vatican city": "VA", "palestinian territory": "PS",
    "democratic republic of the congo": "CD", "republic of the congo": "CG",
    "congo": "CG", "laos": "LA", "syria": "SY", "iran": "IR",
    "russia": "RU", "vietnam": "VN", "bolivia": "BO", "venezuela": "VE",
    "moldova": "MD", "tanzania": "TZ", "brunei": "BN", "micronesia": "FM",
    "falkland islands": "FK", "western sahara": "EH"
  };
  var activeCountries = {};
  var countryActivity = geoData.countries || [];
  var maxCountryViews = countryActivity.reduce(function (m, p) {
    return Math.max(m, Number(p.count) || 0);
  }, 0);
  countryActivity.forEach(function (p) {
    var code = p.country_code || countryAliases[String(p.label || "").toLowerCase()];
    if (code) activeCountries[code] = p;
    activeCountries["name:" + String(p.label || "").toLowerCase()] = p;
  });
  var filledCountries = [];
  if (countryGroup) {
    countryGroup.querySelectorAll(".geo-country").forEach(function (path) {
      var hit = activeCountries[path.getAttribute("data-code")] ||
        activeCountries["name:" + String(path.getAttribute("data-name") || "").toLowerCase()];
      if (!hit) return;
      var views = Number(hit.count) || 0;
      path.setAttribute("data-active-opacity",
        String(0.55 + 0.45 * Math.sqrt(views / (maxCountryViews || 1))));
      path.style.fill = "#c026d3";
      path.style.fillOpacity = path.getAttribute("data-active-opacity");
      path.style.stroke = "#f3efff";
      var title = el("title", {}, path);
      title.textContent = hit.label + " — " + views + " views";
      filledCountries.push(path);
    });
  }
  var defs = el("defs", {}, svg);
  [["heat-country", "#7c3aed"], ["heat-region", "#f59e0b"], ["heat-city", "#f5d90a"]].forEach(function (pair) {
    var grad = el("radialGradient", { id: pair[0] }, defs);
    el("stop", { offset: "0%", "stop-color": pair[1], "stop-opacity": 0.85 }, grad);
    el("stop", { offset: "100%", "stop-color": pair[1], "stop-opacity": 0 }, grad);
  });
  var layers = {
    countries: { fill: "url(#heat-country)", base: 46, label: true },
    regions: { fill: "url(#heat-region)", base: 30, label: true },
    cities: { fill: "url(#heat-city)", base: 18, label: true }
  };
  var layerGroups = {};
  var totalPoints = 0;
  Object.keys(layers).forEach(function (key) {
    var group = el("g", { "data-layer": key }, root);
    layerGroups[key] = group;
    var points = geoData[key] || [];
    totalPoints += points.length;
    var max = points.reduce(function (m, p) { return Math.max(m, Number(p.count) || 0); }, 0);
    points.forEach(function (p, i) {
      var la = Number(p.latitude), lo = Number(p.longitude);
      if (!isFinite(la) || !isFinite(lo)) return;
      var x = (lo + 180) / 360 * 1000, y = (90 - la) / 180 * 500;
      var r = layers[key].base * (0.45 + 0.55 * Math.sqrt((Number(p.count) || 0) / (max || 1)));
      var circle = el("circle", { cx: x, cy: y, r: r, fill: layers[key].fill }, group);
      var title = el("title", {}, circle);
      title.textContent = [p.label, p.region, p.country].filter(Boolean).filter(function (v, idx, a) { return a.indexOf(v) === idx; }).join(", ") + " — " + p.count + " views";
      el("circle", { cx: x, cy: y, r: 2.2, fill: "#ffffff", opacity: 0.9 }, group);
      if (i < 8) {
        var text = el("text", { x: x + 5, y: y - 5, fill: "#f3efff", "font-size": 13, "font-weight": 700, stroke: "#15013d", "stroke-width": 3, "paint-order": "stroke", "class": "geo-label" }, group);
        text.textContent = p.label + " (" + p.count + ")";
      }
    });
  });
  if (totalPoints === 0) {
    var empty = el("text", { x: 500, y: 250, fill: "#b79aff", "font-size": 20, "text-anchor": "middle" }, root);
    empty.textContent = "No mapped views in this range yet.";
  }
  document.getElementById("geo-note").textContent = totalPoints === 0
    ? "No views with coordinates in this range yet — new located views will appear here."
    : "Countries with any views are filled in; bigger, brighter blobs mean more views. Tap or hover a country or blob for its count; pop out to zoom.";
  document.querySelectorAll(".geo-layer-toggle").forEach(function (toggle) {
    toggle.addEventListener("change", function () {
      layerGroups[toggle.value].style.display = toggle.checked ? "" : "none";
      if (toggle.value === "countries") {
        // The Countries layer also controls the filled-in active
        // countries; off returns them to the basemap style.
        filledCountries.forEach(function (path) {
          path.style.fill = toggle.checked ? "#c026d3" : "";
          path.style.fillOpacity = toggle.checked ? path.getAttribute("data-active-opacity") : "";
          path.style.stroke = toggle.checked ? "#f3efff" : "";
        });
      }
    });
  });
  function renderView() {
    root.setAttribute("transform", "translate(" + view.x + " " + view.y + ") scale(" + view.k + ")");
    svg.querySelectorAll(".geo-label").forEach(function (t) {
      t.setAttribute("font-size", 13 / Math.sqrt(view.k));
    });
  }
  function zoomAt(cx, cy, factor) {
    var k2 = Math.min(40, Math.max(1, view.k * factor));
    var f = k2 / view.k;
    view.x = cx - (cx - view.x) * f;
    view.y = cy - (cy - view.y) * f;
    view.k = k2;
    if (view.k === 1) { view.x = 0; view.y = 0; }
    renderView();
  }
  function svgPoint(evt) {
    var rect = svg.getBoundingClientRect();
    return { x: (evt.clientX - rect.left) / rect.width * 1000, y: (evt.clientY - rect.top) / rect.height * 500 };
  }
  var pointers = {};
  svg.addEventListener("pointerdown", function (evt) {
    pointers[evt.pointerId] = svgPoint(evt);
    svg.setPointerCapture(evt.pointerId);
  });
  svg.addEventListener("pointermove", function (evt) {
    if (!pointers[evt.pointerId]) return;
    var prev = pointers[evt.pointerId];
    var now = svgPoint(evt);
    var ids = Object.keys(pointers);
    if (ids.length === 2) {
      var otherId = ids[0] === String(evt.pointerId) ? ids[1] : ids[0];
      var other = pointers[otherId];
      var dPrev = Math.hypot(prev.x - other.x, prev.y - other.y);
      var dNow = Math.hypot(now.x - other.x, now.y - other.y);
      if (dPrev > 0) zoomAt((now.x + other.x) / 2, (now.y + other.y) / 2, dNow / dPrev);
    } else if (view.k > 1) {
      view.x += now.x - prev.x;
      view.y += now.y - prev.y;
      renderView();
    }
    pointers[evt.pointerId] = now;
  });
  ["pointerup", "pointercancel"].forEach(function (type) {
    svg.addEventListener(type, function (evt) { delete pointers[evt.pointerId]; });
  });
  svg.addEventListener("wheel", function (evt) {
    evt.preventDefault();
    var p = svgPoint(evt);
    zoomAt(p.x, p.y, evt.deltaY < 0 ? 1.2 : 1 / 1.2);
  }, { passive: false });
  var wrap = document.getElementById("geo-map-wrap");
  var overlay = document.getElementById("geo-overlay");
  var slot = document.getElementById("geo-overlay-slot");
  var home = wrap.parentNode;
  var homeNext = wrap.nextSibling;
  document.getElementById("geo-popout").addEventListener("click", function () {
    slot.appendChild(wrap);
    overlay.hidden = false;
    if (overlay.requestFullscreen) overlay.requestFullscreen().catch(function () {});
  });
  function closeOverlay() {
    overlay.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
    home.insertBefore(wrap, homeNext);
  }
  document.getElementById("geo-close").addEventListener("click", closeOverlay);
  document.getElementById("geo-zoom-in").addEventListener("click", function () { zoomAt(500, 250, 1.5); });
  document.getElementById("geo-zoom-out").addEventListener("click", function () { zoomAt(500, 250, 1 / 1.5); });
  document.getElementById("geo-zoom-reset").addEventListener("click", function () {
    view = { x: 0, y: 0, k: 1 };
    renderView();
  });
  renderView();
})();
</script>
</body></html>`,
        );
    } catch (error) {
      res
        .status(HttpStatus.INTERNAL_SERVER_ERROR)
        .json({ error: "InternalServerError" });
      throw error;
    }
  });


  return api;
};
