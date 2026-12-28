import "express-async-errors";

import bodyParser from "body-parser";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import expressWinston from "express-winston";
import ws from "express-ws";
import { promises as fs } from "fs";
import helmet from "helmet";
import HttpStatus from "http-status-codes";
import JSON5 from "json5";
import sourceMapSupport from "source-map-support";

import * as CheckAlive from "./action/initial/check-alive.js";
import * as CreateLobby from "./action/initial/create-lobby.js";
import * as RegisterUser from "./action/initial/register-user.js";
import * as TrashTalk from "./games/rules/trash-talk.js";
import * as AiAct from "./timeout/ai-act.js";
import * as ServerConfig from "./config.js";
import * as ContentApi from "./database/api.js";
import { MassiveDecksError } from "./errors.js";
import { InvalidLobbyPasswordError } from "./errors/authentication.js";
import {
  RemovedFromGameError,
  UsernameAlreadyInUseError,
} from "./errors/registration.js";
import { RateLimitedError } from "./errors/validation.js";
import * as RateLimit from "./util/rate-limit.js";
import { LobbyDoesNotExistError } from "./errors/lobby.js";
import * as Event from "./event.js";
import * as PresenceChanged from "./events/lobby-event/presence-changed.js";
import * as Player from "./games/player.js";
import * as Change from "./lobby/change.js";
import type { GameCode } from "./lobby/game-code.js";
import * as Logging from "./logging.js";
import * as ServerState from "./server-state.js";
import * as Timeout from "./timeout.js";
import * as UserDisconnect from "./timeout/user-disconnect.js";
import * as User from "./user.js";
import * as Token from "./user/token.js";

sourceMapSupport.install();

process.on("uncaughtException", function (error) {
  Logging.logException("Uncaught exception: ", error);
});

process.on("unhandledRejection", function (reason, promise) {
  if (reason instanceof Error) {
    Logging.logException(`Unhandled rejection for ${promise}.`, reason);
  } else {
    Logging.logger.error(`Unhandled rejection at ${promise}: ${reason}`);
  }
});

function getConfigFilePath(): string {
  const configPath = process.env["MD_CONFIG_PATH"];
  return configPath === undefined ? "config.json5" : configPath;
}

async function main(): Promise<void> {
  const config = ServerConfig.parse(
    JSON5.parse(
      (await fs.readFile(getConfigFilePath())).toString(),
    ) as ServerConfig.Unparsed,
  );

  const { app } = ws(express());

  app.use(helmet());
  app.set("trust proxy", true);

  const environment = app.get("env");

  if (environment !== "development" && config.secret === "CHANGE ME") {
    throw new Error(
      "Secret not set - this should never be the case outside of " +
        "development. Please set a real random secret value in 'config.json5'.",
    );
  }

  const state = await ServerState.create(config);

  app.use(bodyParser.json());

  app.use(
    expressWinston.logger({
      winstonInstance: Logging.logger,
    }),
  );

  // Read-only content/game-log API: only exists when a database
  // and an admin token are configured; otherwise these paths 404.
  if (
    state.database !== undefined &&
    config.database?.adminToken !== undefined
  ) {
    app.use(
      "/api",
      ContentApi.router(state.database, config.database.adminToken, async () => {
        const games = [];
        for await (const summary of state.store.allLobbySummaries()) {
          games.push(summary);
        }
        return games;
      }),
    );
  }

  app.get("/api/version", async (req, res) => res.json(config.version));

  // First-party analytics beacon. Always 204: with no database
  // configured it is a no-op, and the client never waits on it.
  // The raw IP is used server-side only to derive a daily-salted
  // visitor hash and a local GeoLite2 lookup; it is never stored.
  app.post("/api/analytics/pageview", async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        path?: unknown;
        referrer?: unknown;
        displayMode?: unknown;
      };
      if (state.database !== undefined && typeof body.path === "string") {
        state.database.recordPageView({
          path: body.path,
          ...(typeof body.referrer === "string"
            ? { referrer: body.referrer }
            : {}),
          ...(typeof body.displayMode === "string"
            ? { displayMode: body.displayMode }
            : {}),
          userAgent: req.get("user-agent"),
          ip: req.ip ?? "",
        });
      }
    } catch {
      // Analytics must never surface an error to a page view.
    }
    res.status(HttpStatus.NO_CONTENT).end();
  });

  app.get("/api/config", async (req, res) =>
    res.json({
      version: config.version,
      sources: state.sources.clientInfo(),
      adverts: config.adverts,
    }),
  );

  app.get("/api/games", async (req, res) => {
    const result = [];
    for await (const summary of state.store.lobbySummaries()) {
      result.push(summary);
    }
    res.json(result);
  });

  app.post("/api/games", async (req, res) => {
    const creation = CreateLobby.validate(req.body);
    // Broad soft limit: 20 lobbies/hour per hashed IP, no daily cap.
    const ipHash = RateLimit.hashIp(req.ip ?? "");
    if (!RateLimit.lobbyCreationLimiter.tryAcquire(ipHash)) {
      throw new RateLimitedError(RateLimit.SLOW_DOWN_MESSAGE);
    }
    const { gameCode, token, tasks } = await state.store.newLobby(
      creation,
      config.secret,
      config.defaults,
      ipHash,
    );
    state.database?.noteLobbyCreated(
      gameCode,
      creation.name,
      creation.owner.name,
    );
    for (const task of tasks) {
      state.tasks.enqueue(state, task);
    }
    res.append(
      "Location",
      `${req.protocol}://${req.hostname}/${config.basePath}api/games/${gameCode}`,
    );
    res.status(HttpStatus.CREATED).json(token);
  });

  app.post("/api/alive", async (req, res) => {
    const result: string[] = [];
    for (const current of CheckAlive.validate(req.body).tokens) {
      try {
        const claims = Token.validate(
          current,
          await state.store.id(),
          state.config.secret,
        );
        if (await state.store.exists(claims.gc)) {
          result.push(current);
        }
      } catch (error) {
        // Ignore.
      }
    }
    res.json(result);
  });

  app.post("/api/games/:gameCode", async (req, res) => {
    const gameCode: GameCode = req.params.gameCode;
    const ipHash = RateLimit.hashIp(req.ip ?? "");
    // 30 failed joins/hour per hashed IP (code brute-force guard).
    if (!RateLimit.failedJoinLimiter.allowed(ipHash)) {
      throw new RateLimitedError(RateLimit.SLOW_DOWN_MESSAGE);
    }
    try {
    const registration = RegisterUser.validate(req.body);
    const id = await Change.applyAndReturn(
      state,
      gameCode,
      (lobby) => {
        if (lobby.tornDown === true) {
          throw new LobbyDoesNotExistError(gameCode);
        }
        // Kick block: a player the owner removed cannot rejoin
        // this lobby (as player or spectator) for 15 minutes,
        // matched on user id, display name, or hashed IP. The
        // owner is never blocked.
        const now = Date.now();
        lobby.kickBlocks = (lobby.kickBlocks ?? []).filter(
          (block) => block.expiresAt > now,
        );
        const existingEntry = Object.entries(lobby.users).find(
          ([, u]) => u.name === registration.name,
        );
        const isOwnerRejoin =
          existingEntry !== undefined && existingEntry[0] === lobby.owner;
        if (
          !isOwnerRejoin &&
          lobby.kickBlocks.some(
            (block) =>
              block.name === registration.name ||
              (existingEntry !== undefined &&
                block.userId === existingEntry[0]) ||
              (block.ipHash !== undefined && block.ipHash === ipHash),
          )
        ) {
          throw new RemovedFromGameError();
        }
        if (lobby.config.password !== registration.password) {
          throw new InvalidLobbyPasswordError();
        }
        const existing = Object.entries(lobby.users).find(
          ([, u]) => u.name === registration.name,
        );
        // A player still marked Connected blocks a same-name rejoin,
        // but only while they actually have a live socket. If every
        // socket is gone (or dead but not yet cleaned up), the flag
        // is stale — their phone dropped the connection without a
        // close frame — and the rejoin resumes them instead.
        const hasLiveSocket =
          existing !== undefined &&
          [...state.socketManager.sockets.get(gameCode, existing[0])].some(
            (socket) => socket.readyState === socket.OPEN,
          );
        if (
          existing !== undefined &&
          (existing[1].control !== "Human" ||
            existing[1].leaveReason === "Kicked" ||
            (existing[1].presence === "Joined" &&
              existing[1].connection === "Connected" &&
              hasLiveSocket))
        ) {
          throw new UsernameAlreadyInUseError(registration.name);
        }
        // Rejoining with the same code and name resumes the existing
        // player (same id, score, hand, and privilege) when they left
        // or disconnected, rather than failing registration.
        const id =
          existing !== undefined
            ? existing[0]
            : lobby.nextUserId.toString();
        const user =
          existing !== undefined
            ? existing[1]
            : User.create(
                registration,
                lobby.config.audienceMode ? "Spectator" : "Player",
              );
        user.ipHash = ipHash;
        if (existing === undefined) {
          lobby.nextUserId += 1;
          lobby.users[id] = user;
        } else {
          user.presence = "Joined";
          user.connection = "Connected";
          delete user.leaveReason;
          delete lobby.humansGoneSince;
        }
        const game = lobby.game;
        if (game !== undefined) {
          if (!game.playerOrder.includes(id)) {
            game.playerOrder.push(id);
          }
          if (user.role === "Player" && game.players[id] === undefined) {
            game.players[id] = Player.initial(
              game.decks.responses.draw(game.rules.handSize),
            );
          }
        }
        const unpause =
          game !== undefined
            ? game.paused
              ? game.startNewRound(state, lobby)
              : {}
            : {};
        // Virtual players greet a newly joined live player.
        const greeting = [];
        if (existing === undefined && TrashTalk.chance(0.3)) {
          const virtuals = Object.entries(lobby.users).filter(
            ([, u]) => u.control === "Computer" && u.presence === "Joined",
          );
          if (virtuals.length > 0) {
            const [virtualId, virtual] = virtuals[
              Math.floor(Math.random() * virtuals.length)
            ] as [string, (typeof virtuals)[number][1]];
            greeting.push(
              AiAct.sayAfter(
                virtualId,
                game?.round.id ?? -1,
                TrashTalk.line(virtual.name, "greet", lobby),
                1500,
                4000,
              ),
            );
          }
        }
        return {
          change: {
            lobby,
            events: [
              Event.targetAll(PresenceChanged.joined(id, user)),
              ...(unpause.events !== undefined ? unpause.events : []),
            ],
            timeouts: [
              {
                timeout: UserDisconnect.of(id),
                after: config.timeouts.disconnectionGracePeriod,
              },
              ...(unpause.timeouts !== undefined ? unpause.timeouts : []),
              ...greeting,
            ],
          },
          returnValue: id,
        };
      },
      undefined,
      { humanActivity: true },
    );
    const claims: Token.Claims = {
      gc: gameCode,
      uid: id,
    };
    res.json(Token.create(claims, await state.store.id(), config.secret));
    } catch (error) {
      RateLimit.failedJoinLimiter.record(ipHash);
      throw error;
    }
  });

  app.ws("/api/games/:gameCode", async (socket, req) => {
    const gameCode = req.params["gameCode"] as string;
    state.socketManager.add(state, gameCode, socket);
  });

  app.get("/api/sources", async (req, res) => {
    res.json(state.sources.clientInfo());
  });

  app.use((error: Error, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
    }
    if (error instanceof MassiveDecksError) {
      Logging.logger.warn("Bad request:", error.details());
      res.status(error.status).json(error.details());
    } else {
      next(error);
    }
  });

  app.use(
    expressWinston.errorLogger({
      winstonInstance: Logging.logger,
      msg: "{{err.message}}",
    }),
  );

  app.use((error: Error, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
    }
    res
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json({ error: "InternalServerError" });
  });

  setInterval(async () => {
    try {
      const lobbies = await state.store.garbageCollect();
      if (lobbies > 0) {
        Logging.logger.info(`Collected ${lobbies} ended/abandoned lobbies.`);
      }
    } catch (e) {
      const error = e as Error;
      Logging.logException("Error garbage collecting:", error);
    }
  }, config.storage.garbageCollectionFrequency);

  // Guard against overlapping polls: a batch of due timeouts can
  // take longer than the interval (each is a Neon transaction),
  // and an overlapping poll would re-read the same unclaimed rows
  // and double-execute chat/reaction timeouts.
  let timeoutPollRunning = false;
  setInterval(async () => {
    if (timeoutPollRunning) return;
    timeoutPollRunning = true;
    try {
      await Timeout.handle(state);
    } catch (e) {
      const error = e as Error;
      Logging.logException("Error running timeout:", error);
    } finally {
      timeoutPollRunning = false;
    }
  }, config.timeouts.timeoutCheckFrequency);

  setInterval(async () => {
    try {
      await state.tasks.process(state);
    } catch (e) {
      const error = e as Error;
      Logging.logException("Error processing task queue:", error);
    }
  }, config.tasks.processTickFrequency);

  state.tasks
    .loadFromStore(state)
    .catch((error) =>
      Logging.logException("Error running store tasks:", error),
    );

  app.listen(config.listenOn, async () => {
    Logging.logger.info(`Listening on ${config.listenOn}.`);
    if (config.touchOnStart !== null) {
      const f = await fs.open(config.touchOnStart, "w");
      await f.close();
    }
  });
}

main().catch((error) => {
  Logging.logException("Application exception:", error);
  process.exit(1);
});
