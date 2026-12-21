/**
 * Read-only content + game-log API.
 *
 * Mounted only when a database and an admin token are both
 * configured; otherwise these routes do not exist (404). Every
 * request needs the token as `Authorization: Bearer <token>` or
 * `x-admin-token: <token>`, compared in constant time. Nothing
 * here writes, and no lobby passwords or tokens are ever exposed
 * (the game log config snapshot strips them at write time).
 */

import { timingSafeEqual } from "crypto";
import { TextEncoder } from "util";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import HttpStatus from "http-status-codes";

import type { ContentDatabase } from "./database.js";
import { SCHEMA } from "./database.js";

const authorized = (req: Request, token: string): boolean => {
  const header = req.get("authorization");
  const presented =
    header !== undefined && header.startsWith("Bearer ")
      ? header.slice("Bearer ".length)
      : req.get("x-admin-token");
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

export const router = (
  database: ContentDatabase,
  adminToken: string,
): express.Router => {
  const api = express.Router();

  // Scope auth to our own paths only: this router is mounted at
  // /api alongside the game routes, which must stay untouched.
  api.use(["/content", "/log"], (req: Request, res: Response, next: NextFunction) => {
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

  return api;
};
