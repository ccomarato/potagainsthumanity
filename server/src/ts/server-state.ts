import type { Cache } from "./cache.js";
import * as caches from "./caches.js";
import type * as Config from "./config.js";
import { ContentDatabase } from "./database/database.js";
import { Sources } from "./games/cards/sources.js";
import { SocketManager } from "./socket-manager.js";
import type { Store } from "./store.js";
import * as Stores from "./store/stores.js";
import * as Tasks from "./task/tasks.js";

export interface ServerState {
  config: Config.Parsed;
  sources: Sources;
  store: Store;
  cache: Cache;
  socketManager: SocketManager;
  tasks: Tasks.Queue;
  /** Content/logging sidecar; undefined unless configured. */
  database?: ContentDatabase;
}

export async function create(config: Config.Parsed): Promise<ServerState> {
  const sources = await Sources.from(config.sources);
  const store = await Stores.from(config.storage);
  const cache = await caches.from(config.cache);
  const socketManager = new SocketManager();
  const tasks = new Tasks.Queue(config.tasks.rateLimit);
  const database = await ContentDatabase.create(config);

  return {
    sources,
    config,
    store,
    cache,
    socketManager,
    tasks,
    ...(database !== undefined ? { database } : {}),
  };
}
