import Moment from "moment";

import type * as LobbyConfig from "./lobby/config.js";
import * as Util from "./util.js";

type Duration = UnparsedDuration | ParsedDuration;
type UnparsedDuration = string;
type ParsedDuration = number;

const environmental: (keyof EnvironmentalConfig)[] = [
  "secret",
  "listenOn",
  "basePath",
  "version",
  "touchOnStart",
];

export interface EnvironmentalConfig {
  secret: string;
  listenOn: number | string; // Port or unix socket path.
  basePath: string;
  version: string;
  touchOnStart: string;
}

export interface Config<D extends Duration> extends EnvironmentalConfig {
  sources: BaseSources<D>;
  timeouts: Timeouts<D>;
  tasks: Tasks<D>;
  storage: BaseStorage<D>;
  cache: BaseCache<D>;
  /**
   * Optional content/logging database. When absent (the live
   * default), nothing changes: games run from the configured
   * storage and no content is seeded or logged. When present,
   * content is seeded into PostgreSQL, game starts/joins/ends
   * are logged there fire-and-forget, and the read-only content
   * API is served if an admin token is also set.
   */
  database?: DatabaseConfig;
  defaults: LobbyConfig.Defaults;
  adverts?: Adverts;
}

export type Parsed = Config<ParsedDuration>;
export type Unparsed = Config<UnparsedDuration>;

type Timeouts<D extends Duration> = {
  timeoutCheckFrequency: D;
  disconnectionGracePeriod: D;
} & { [key: string]: D };

type Tasks<D extends Duration> = {
  rateLimit: number;
  processTickFrequency: D;
};

export interface BuiltIn {
  basePath: string;
  decks: string[];
}

interface BaseManyDecks<D extends Duration> {
  baseUrl: string;
  timeout: D;
  simultaneousConnections: number;
}
export type ManyDecks = BaseManyDecks<ParsedDuration>;

export interface JsonAgainstHumanity {
  aboutUrl: string;
  url: string;
}

interface BaseSources<D extends Duration> {
  builtIn?: BuiltIn;
  manyDecks?: BaseManyDecks<D>;
  jsonAgainstHumanity?: JsonAgainstHumanity;
}
export type Sources = BaseSources<ParsedDuration>;

type BaseStorage<D extends Duration> = BaseInMemory<D> | BasePostgreSQL<D>;
export type Storage = BaseStorage<ParsedDuration>;

export interface PostgreSqlConnection {
  connectionString?: string;
  host?: string;
  port?: number;
  user?: string;
  database?: string;
  password?: string;
  keepAlive?: boolean;
  /**
   * TLS for the connection. Managed Postgres (Azure Database for
   * PostgreSQL, Neon) requires it; without this option those services
   * cannot be used at all. `true` verifies against the system CA bundle;
   * an object is passed through to the pg driver.
   */
  ssl?: boolean | { rejectUnauthorized?: boolean; ca?: string };
}

export interface DatabaseConfig {
  connection: PostgreSqlConnection & { connectionString?: string };
  /**
   * Token required by the read-only /api/content, /api/log, and
   * /api/analytics endpoints. Without it those endpoints are not
   * served at all. Prefer the MD_DATABASE_ADMIN_TOKEN environment
   * variable over putting a real token in this file.
   *
   * Analytics geo additionally reads MD_MAXMIND_ACCOUNT_ID and
   * MD_MAXMIND_LICENSE_KEY (free MaxMind account) and optionally
   * MD_MAXMIND_CACHE_DIR from the environment; see database/geo.ts.
   */
  adminToken?: string;
  /** Seed/sync content from the repo files on server start. */
  seedOnStart?: boolean;
}

interface StorageBase<D extends Duration> {
  type: string;
  abandonedTime: D;
  garbageCollectionFrequency: D;
}

interface BaseInMemory<D extends Duration> extends StorageBase<D> {
  type: "InMemory";
}
export type InMemory = BaseInMemory<ParsedDuration>;

interface BasePostgreSQL<D extends Duration> extends StorageBase<D> {
  type: "PostgreSQL";
  connection: PostgreSqlConnection;
}
export type PostgreSQL = BasePostgreSQL<ParsedDuration>;

type BaseCache<D extends Duration> =
  | BaseInMemoryCache<D>
  | BasePostgreSQLCache<D>;
export type Cache = BaseCache<ParsedDuration>;

interface CacheBase<D extends Duration> {
  type: string;
  checkAfter: D;
}

interface BaseInMemoryCache<D extends Duration> extends CacheBase<D> {
  type: "InMemory";
}
export type InMemoryCache = BaseInMemoryCache<ParsedDuration>;

interface BasePostgreSQLCache<D extends Duration> extends CacheBase<D> {
  type: "PostgreSQL";
  connection: PostgreSqlConnection;
}
export type PostgreSQLCache = BasePostgreSQLCache<ParsedDuration>;

const parseDuration = (unparsed: UnparsedDuration): ParsedDuration =>
  Moment.duration(unparsed).asMilliseconds();

interface Adverts {
  manyDecks?: boolean;
  atTheParty?: boolean;
}

export const parseStorage = (
  storage: BaseStorage<UnparsedDuration>,
): BaseStorage<ParsedDuration> => ({
  ...storage,
  abandonedTime: parseDuration(storage.abandonedTime),
  garbageCollectionFrequency: parseDuration(storage.garbageCollectionFrequency),
});

export const parseCache = (
  cache: BaseCache<UnparsedDuration>,
): BaseCache<ParsedDuration> => ({
  ...cache,
  checkAfter: parseDuration(cache.checkAfter),
});

export const parseTimeouts = (
  timeouts: Timeouts<UnparsedDuration>,
): Timeouts<ParsedDuration> =>
  Util.mapObjectValues(timeouts, (key: string, value: UnparsedDuration) =>
    parseDuration(value),
  );

export const parseTasks = (
  tasks: Tasks<UnparsedDuration>,
): Tasks<ParsedDuration> => ({
  ...tasks,
  processTickFrequency: parseDuration(tasks.processTickFrequency),
});

const parseManyDecks = (
  manyDecks: BaseManyDecks<UnparsedDuration>,
): ManyDecks => ({
  ...manyDecks,
  baseUrl: manyDecks.baseUrl.endsWith("/")
    ? manyDecks.baseUrl
    : manyDecks.baseUrl + "/",
  timeout: parseDuration(manyDecks.timeout),
});

const parseSources = (sources: BaseSources<UnparsedDuration>): Sources => ({
  ...(sources.builtIn !== undefined ? { builtIn: sources.builtIn } : {}),
  ...(sources.manyDecks !== undefined
    ? { manyDecks: parseManyDecks(sources.manyDecks) }
    : {}),
  ...(sources.jsonAgainstHumanity !== undefined
    ? { jsonAgainstHumanity: sources.jsonAgainstHumanity }
    : {}),
});

export const pullFromEnvironment = (config: Parsed): Parsed => {
  // Content/logging database can be enabled purely from the
  // environment (e.g. Container App secrets), with no config file
  // change: a connection string turns it on, a token enables the
  // read-only API.
  const connectionString = process.env["MD_DATABASE_CONNECTION_STRING"];
  if (connectionString !== undefined) {
    config.database = {
      seedOnStart: true,
      ...config.database,
      connection: { ...config.database?.connection, connectionString },
    };
  }
  // Game storage can be flipped to PostgreSQL from the environment,
  // reusing the content/logging database connection, so live games
  // survive a server restart. MD_GAME_STORAGE=PostgreSQL turns it on;
  // anything else leaves storage as configured in the file.
  if (process.env["MD_GAME_STORAGE"] === "PostgreSQL") {
    if (connectionString === undefined) {
      throw new Error(
        "MD_GAME_STORAGE=PostgreSQL requires MD_DATABASE_CONNECTION_STRING.",
      );
    }
    config.storage = {
      type: "PostgreSQL",
      connection: { connectionString },
      abandonedTime: config.storage.abandonedTime,
      garbageCollectionFrequency: config.storage.garbageCollectionFrequency,
    };
  }
  const adminToken = process.env["MD_DATABASE_ADMIN_TOKEN"];
  if (adminToken !== undefined && config.database !== undefined) {
    config.database.adminToken = adminToken;
  }
  for (const name of environmental) {
    const envName = `MD_${name
      .split(/(?=[A-Z])/)
      .join("_")
      .toUpperCase()}`;
    const value = process.env[envName];
    if (value !== undefined) {
      config[name] = value;
    }
  }
  return config;
};

export const parse = (config: Unparsed): Parsed =>
  pullFromEnvironment({
    ...config,
    sources: parseSources(config.sources),
    timeouts: parseTimeouts(config.timeouts),
    tasks: parseTasks(config.tasks),
    storage: parseStorage(config.storage),
    cache: parseCache(config.cache),
  });
