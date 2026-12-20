/**
 * Seed/sync content into the configured database without starting
 * the game server: `npm run seed-content`. Uses the same config
 * file and MD_DATABASE_* environment overrides as the server.
 */

import { promises as fs } from "fs";
import JSON5 from "json5";

import * as ServerConfig from "../config.js";
import { ContentDatabase } from "./database.js";

async function main(): Promise<void> {
  const configPath = process.env["MD_CONFIG_PATH"] ?? "config.json5";
  const config = ServerConfig.parse(
    JSON5.parse(
      (await fs.readFile(configPath)).toString(),
    ) as ServerConfig.Unparsed,
  );
  if (config.database === undefined) {
    throw new Error(
      "No database configured. Set database.connection in config " +
        "or MD_DATABASE_CONNECTION_STRING in the environment.",
    );
  }
  // create() seeds when seedOnStart is set; force it here so the
  // CLI always syncs exactly once.
  config.database.seedOnStart = false;
  const database = await ContentDatabase.create(config);
  if (database === undefined) {
    throw new Error("Database not configured.");
  }
  const counts = await database.seed();
  console.log(`Content seeded: ${JSON.stringify(counts, null, 2)}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
