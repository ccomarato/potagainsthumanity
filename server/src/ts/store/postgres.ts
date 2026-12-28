import type Pg from "pg";
import * as uuid from "uuid";

import type { CreateLobby } from "../action/initial/create-lobby.js";
import type * as Config from "../config.js";
import { LobbyClosedError } from "../errors/lobby.js";
import * as Lobby from "../lobby.js";
import type * as LobbyConfig from "../lobby/config.js";
import * as GameCode from "../lobby/game-code.js";
import * as Store from "../store.js";
import type * as Task from "../task.js";
import { LoadDeckSummary } from "../task/load-deck-summary.js";
import type * as Timeout from "../timeout.js";
import * as Token from "../user/token.js";
import * as Postgres from "../util/postgres.js";

class To0 extends Postgres.Upgrade<undefined, 0> {
  public readonly to = 0;

  public async apply(client: Pg.PoolClient): Promise<0> {
    await client.query("CREATE SCHEMA potagainsthumanity;");
    await client.query(
      "CREATE TABLE potagainsthumanity.meta ( version INTEGER NOT NULL, id UUID NOT NULL );",
    );
    await client.query(`
          CREATE TABLE potagainsthumanity.lobbies ( 
            id SERIAL PRIMARY KEY, 
            lobby JSONB NOT NULL, 
            last_access TIMESTAMP DEFAULT NOW() 
          );
        `);
    await client.query(`
          CREATE TABLE potagainsthumanity.timeouts ( 
            id SERIAL PRIMARY KEY, 
            lobby INTEGER NOT NULL REFERENCES potagainsthumanity.lobbies(id) ON DELETE CASCADE, 
            after BIGINT NOT NULL, 
            timeout JSONB NOT NULL 
          );
        `);
    await client.query(`
          CREATE VIEW potagainsthumanity.summaries AS SELECT 
            id, 
            lobby->'name' AS name, 
            lobby->'game' IS NULL AS started, 
            lobby->'game'->'winner' AS ended, 
            (SELECT json_object_agg(u.role, u.count) 
             FROM
              (SELECT value->>'role' AS role, count(*) 
               FROM jsonb_each(lobby->'users') GROUP BY value->>'role'
              ) u 
            ) AS users,
            lobby->'password' IS NOT NULL AS password 
          FROM potagainsthumanity.lobbies WHERE (lobby->'config'->'public')::boolean = true;
        `);
    await client.query("INSERT INTO potagainsthumanity.meta VALUES ($1, $2);", [
      this.to,
      uuid.v4(),
    ]);
    return this.to;
  }
}

class To1 extends Postgres.Upgrade<0, 1> {
  public readonly to = 1;

  public async apply(client: Pg.PoolClient): Promise<1> {
    // Track human activity separately from last_access: the round timers
    // in a started-but-empty game write on every round restart, which used
    // to refresh last_access and keep the game alive forever. Existing
    // lobbies get a fresh activity clock from the migration, so they are
    // collected after one abandoned period with no human action.
    await client.query(
      "ALTER TABLE potagainsthumanity.lobbies ADD COLUMN last_human_activity TIMESTAMP DEFAULT NOW();",
    );
    await client.query("UPDATE potagainsthumanity.meta SET version = $1;", [
      this.to,
    ]);
    return this.to;
  }
}

class To2 extends Postgres.Upgrade<1, 2> {
  public readonly to = 2;

  public async apply(client: Pg.PoolClient): Promise<2> {
    // The summaries view created in To0 had drifted from the lobby shape:
    // the name and password live under lobby.config, "started" was
    // inverted (it was true when there was NO game), ended games were
    // never reported as Ended, and torn-down lobbies (owner explicitly
    // ended the game) were still listed, unlike the in-memory store.
    // DROP first: CREATE OR REPLACE cannot change a view column's type
    // (name was jsonb, now text).
    await client.query("DROP VIEW IF EXISTS potagainsthumanity.summaries;");
    await client.query(`
          CREATE VIEW potagainsthumanity.summaries AS SELECT
            id,
            lobby->'config'->>'name' AS name,
            lobby->'game' IS NOT NULL AS started,
            lobby->'game'->'winner' IS NOT NULL AS ended,
            (SELECT json_object_agg(u.role, u.count)
             FROM
              (SELECT value->>'role' AS role, count(*)
               FROM jsonb_each(lobby->'users') GROUP BY value->>'role'
              ) u
            ) AS users,
            lobby->'config'->'password' IS NOT NULL AS password
          FROM potagainsthumanity.lobbies
          WHERE (lobby->'config'->'public')::boolean = true
            AND COALESCE((lobby->>'tornDown')::boolean, false) = false;
        `);
    // timedOut() polls by due time and lobby deletion cascades by lobby;
    // neither had an index, so both were sequential scans.
    await client.query(
      "CREATE INDEX IF NOT EXISTS timeouts_after_idx ON potagainsthumanity.timeouts (after);",
    );
    await client.query(
      "CREATE INDEX IF NOT EXISTS timeouts_lobby_idx ON potagainsthumanity.timeouts (lobby);",
    );
    await client.query("UPDATE potagainsthumanity.meta SET version = $1;", [
      this.to,
    ]);
    return this.to;
  }
}

const upgrades: Postgres.Upgrades = (version) => {
  switch (version) {
    case undefined:
      return new To0(version);

    case 0:
      return new To1(version);

    case 1:
      return new To2(version);

    case 2:
      return undefined;

    default:
      throw new Error("Database is on unsupported version, can't upgrade.");
  }
};

/**
 * A store where the data is stored in a PostgreSQL database.
 */
export class PostgresStore extends Store.Store {
  public readonly config: Config.PostgreSQL;
  private readonly cachedId: string;
  private readonly pg: Postgres.Postgres;
  /**
   * When the next timeout in the database falls due, as far as this
   * process knows. timedOut() is polled every second; without this it
   * issued a query every poll even when nothing could be due for
   * minutes. Inserts through this store pull it earlier. It is capped
   * (see timedOut) so timeouts inserted by another server instance are
   * still noticed within a few seconds.
   */
  private nextTimeoutDue: number | undefined = undefined;

  public static async create(
    config: Config.PostgreSQL,
  ): Promise<PostgresStore> {
    const pg = new Postgres.Postgres(
      "potagainsthumanity",
      config.connection,
      upgrades,
    );
    await pg.ensureCurrent();
    return await pg.withClient(async (client) => {
      const rows = await client.query(`SELECT id FROM potagainsthumanity.meta`);
      return new PostgresStore(rows.rows[0]["id"], config, pg);
    });
  }

  private constructor(
    id: string,
    config: Config.PostgreSQL,
    pg: Postgres.Postgres,
  ) {
    super();
    this.cachedId = id;
    this.config = config;
    this.pg = pg;
  }

  public async id(): Promise<string> {
    return this.cachedId;
  }

  public async exists(gameCode: GameCode.GameCode): Promise<boolean> {
    const lobbyId = GameCode.decode(gameCode);
    return await this.pg.withClient(
      async (client) =>
        (
          await client.query(
            "SELECT EXISTS (SELECT id FROM potagainsthumanity.lobbies WHERE id = $1)",
            [lobbyId],
          )
        ).rows[0].exists,
    );
  }

  public async delete(gameCode: GameCode.GameCode): Promise<void> {
    const lobbyId = GameCode.decode(gameCode);
    await this.pg.withClient(
      async (client) =>
        await client.query(
          "DELETE FROM potagainsthumanity.lobbies WHERE id = $1",
          [lobbyId],
        ),
    );
  }

  public async garbageCollect(): Promise<number> {
    return await this.pg.withClient(async (client) => {
      const result = await client.query(
        `
          DELETE FROM potagainsthumanity.lobbies WHERE
            ((COALESCE(last_human_activity, last_access) + $1::interval ) < NOW()) OR
            COALESCE(
              (SELECT bool_and(value->>'control' = 'Computer' OR value->>'presence' = 'Left') FROM jsonb_each(lobby->'users')),
              true
            );
        `,
        [`${this.config.abandonedTime} milliseconds`],
      );
      return result.rowCount ?? 0;
    });
  }

  public async *lobbySummaries(): AsyncIterableIterator<Lobby.Summary> {
    yield* this.pg.withClientIterator(
      PostgresStore.lobbySummariesInternal.bind(this),
    );
  }

  public async *allLobbySummaries(): AsyncIterableIterator<Lobby.Summary> {
    // The summaries view is public-only (it backs the public game
    // list); admin/active-games needs private lobbies too, matching
    // the in-memory store.
    yield* this.pg.withClientIterator((client) =>
      PostgresStore.lobbySummariesInternal(client, true),
    );
  }

  private static async *lobbySummariesInternal(
    client: Pg.PoolClient,
    includePrivate = false,
  ): AsyncIterableIterator<Lobby.Summary> {
    const result = includePrivate
      ? await client.query(`
          SELECT
            id,
            lobby->'config'->>'name' AS name,
            lobby->'game' IS NOT NULL AS started,
            lobby->'game'->'winner' IS NOT NULL AS ended,
            (SELECT json_object_agg(u.role, u.count)
             FROM
              (SELECT value->>'role' AS role, count(*)
               FROM jsonb_each(lobby->'users') GROUP BY value->>'role'
              ) u
            ) AS users,
            lobby->'config'->'password' IS NOT NULL AS password
          FROM potagainsthumanity.lobbies
          WHERE COALESCE((lobby->>'tornDown')::boolean, false) = false;`)
      : await client.query("SELECT * FROM potagainsthumanity.summaries");
    for (const { id, name, started, ended, users, password } of result.rows) {
      yield {
        gameCode: GameCode.encode(id),
        name,
        state: ended ? "Ended" : started ? "Playing" : "SettingUp",
        users: {
          players: users?.["Player"] || 0,
          spectators: users?.["Spectator"] || 0,
        },
        password,
      };
    }
  }

  public async newLobby(
    creation: CreateLobby,
    secret: string,
    defaults: LobbyConfig.Defaults,
    ownerIpHash?: string,
  ): Promise<{
    gameCode: GameCode.GameCode;
    token: Token.Token;
    tasks: Iterable<Task.Task>;
  }> {
    return await this.pg.withClient(async (client) => {
      const { lobby, tasks } = Lobby.create(
        "fake-game-code",
        creation,
        defaults,
        ownerIpHash,
      );
      // Random id in the four-character range, same as the in-memory
      // store: the SERIAL sequence starts at 1, which encodes to
      // two-character codes and makes codes predictable. Retry on
      // the rare collision with a live lobby.
      let gameCode: GameCode.GameCode | undefined;
      for (let attempt = 0; attempt < 20 && gameCode === undefined; attempt++) {
        const id = 581 + Math.floor(Math.random() * (13818 - 581));
        const inserted = await client.query(
          `INSERT INTO potagainsthumanity.lobbies (id, lobby) VALUES ($1, $2)
           ON CONFLICT (id) DO NOTHING RETURNING id`,
          [id, lobby],
        );
        if (inserted.rows.length > 0) {
          gameCode = GameCode.encode(id);
        }
      }
      if (gameCode === undefined) {
        throw new Error("Could not allocate a game code.");
      }
      return {
        gameCode,
        token: Token.create(
          {
            gc: gameCode,
            uid: lobby.owner,
          },
          await this.id(),
          secret,
        ),
        tasks: tasks.map((task) => new LoadDeckSummary(gameCode, task.source)),
      };
    });
  }

  public async *timedOut(): AsyncIterableIterator<Timeout.TimedOut> {
    // Polled every second by the server. If this process knows nothing
    // can be due yet, answer without touching the database at all.
    if (
      this.nextTimeoutDue !== undefined &&
      Date.now() < this.nextTimeoutDue
    ) {
      return;
    }
    const due: Timeout.TimedOut[] = [];
    await this.pg.withClient(async (client) => {
      // One query: everything due now, plus the next future due time
      // (as a row with a null id) so we know when to bother asking again.
      const result = await client.query(
        `SELECT id, lobby, timeout, after FROM potagainsthumanity.timeouts
           WHERE after < $1
         UNION ALL
         SELECT NULL, NULL, NULL, MIN(after) FROM potagainsthumanity.timeouts
           WHERE after >= $1;`,
        [Date.now()],
      );
      let nextDue: number | undefined = undefined;
      for (const row of result.rows) {
        if (row["id"] === null) {
          if (row["after"] !== null) {
            nextDue = Number(row["after"]);
          }
        } else {
          due.push({
            id: row["id"],
            lobby: GameCode.encode(row["lobby"]),
            timeout: row["timeout"],
          });
        }
      }
      // Cap how long we trust our own view, so a timeout inserted by
      // another server instance is noticed within seconds, not whenever
      // our next known timeout happens to fall due.
      const recheckBy = Date.now() + 15_000;
      this.nextTimeoutDue =
        nextDue === undefined ? recheckBy : Math.min(nextDue, recheckBy);
    });
    yield* due;
  }

  public async writeAndReturn<T>(
    gameCode: string,
    write: (lobby: Lobby.Lobby) => {
      transaction: Store.Transaction;
      result: T;
    },
  ): Promise<T> {
    const lobbyId = GameCode.decode(gameCode);
    return await this.pg.inTransaction(async (client) => {
      // FOR UPDATE: without it two concurrent writes to the same lobby
      // (two players submitting at once, a timeout racing a human action)
      // both read the same lobby and the second write silently overwrites
      // the first. The in-memory store gets this atomicity for free from
      // being single-threaded; here the row lock provides it.
      const get = await client.query(
        "SELECT lobby FROM potagainsthumanity.lobbies WHERE id = $1 FOR UPDATE;",
        [lobbyId],
      );
      if ((get.rowCount ?? 0) < 1) {
        throw new LobbyClosedError(gameCode);
      }
      const { transaction, result } = write(
        Lobby.fromJSON(get.rows[0]["lobby"] as Lobby.Lobby),
      );
      if (transaction.lobby) {
        // last_access still tracks the last write of any kind; only a human
        // action moves last_human_activity, which is what garbage
        // collection now uses.
        await client.query(
          `UPDATE potagainsthumanity.lobbies
             SET lobby = $2,
                 last_access = NOW(),
                 last_human_activity = CASE WHEN $3
                   THEN NOW() ELSE last_human_activity END
           WHERE id = $1;`,
          [lobbyId, transaction.lobby, transaction.humanActivity === true],
        );
      }
      if (transaction.timeouts !== undefined) {
        // One multi-row insert instead of one round trip per timeout:
        // a single action routinely schedules several (virtual players,
        // round timers), and each used to cost its own statement.
        const timeouts = [...transaction.timeouts];
        if (timeouts.length > 0) {
          const now = Date.now();
          const values = timeouts
            .map((_, i) => `($1, $${i * 2 + 2}, $${i * 2 + 3})`)
            .join(", ");
          const params: unknown[] = [lobbyId];
          for (const timeout of timeouts) {
            params.push(now + timeout.after, timeout.timeout);
            const due = now + timeout.after;
            if (
              this.nextTimeoutDue === undefined ||
              due < this.nextTimeoutDue
            ) {
              this.nextTimeoutDue = due;
            }
          }
          await client.query(
            `INSERT INTO potagainsthumanity.timeouts (lobby, after, timeout)
             VALUES ${values};`,
            params,
          );
        }
      }
      if (transaction.executedTimeout !== undefined) {
        await client.query(
          "DELETE FROM potagainsthumanity.timeouts WHERE id = $1",
          [transaction.executedTimeout],
        );
      }
      return result;
    });
  }
}
