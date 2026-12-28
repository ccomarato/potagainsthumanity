import { GameStateError } from "../errors/game-state-error.js";
import * as Event from "../event.js";
import * as ErrorEncountered from "../events/lobby-event/error-encountered.js";
import * as ContentDatabase from "../database/database.js";
import type { Lobby } from "../lobby.js";
import type { ServerState } from "../server-state.js";
import type { Task } from "../task.js";
import * as Timeout from "../timeout.js";
import type { GameCode } from "./game-code.js";

export interface Change {
  lobby?: Lobby;
  events?: Iterable<Event.Distributor>;
  timeouts?: Iterable<Timeout.After>;
  tasks?: Iterable<Task>;
}

export type ConstrainedChange<L extends Lobby> = Change & { lobby?: L };

export type Handler = (lobby: Lobby) => Change;
export type HandlerWithReturnValue<T> = (lobby: Lobby) => {
  change: Change;
  returnValue: T;
};

/**
 * Reduce a list of items to a single change by applying a function to each one
 * in turn.
 * @param items the items.
 * @param lobby the lobby.
 * @param toChange a function taking the lobby after the last change, and the item.
 */
export function reduce<T, L extends Lobby>(
  items: Iterable<T>,
  lobby: L,
  toChange: (lobby: L, item: T) => ConstrainedChange<L>,
): ConstrainedChange<L> {
  let currentLobby = lobby;
  let lobbyChanged = false;
  const events: Event.Distributor[] = [];
  const timeouts: Timeout.After[] = [];
  const tasks: Task[] = [];
  for (const item of items) {
    const result = toChange(currentLobby, item);
    if (result.lobby !== undefined) {
      lobbyChanged = true;
      currentLobby = result.lobby;
    }
    if (result.events !== undefined) {
      events.push(...result.events);
    }
    if (result.timeouts !== undefined) {
      timeouts.push(...result.timeouts);
    }
    if (result.tasks !== undefined) {
      tasks.push(...result.tasks);
    }
  }
  return {
    ...(lobbyChanged ? { lobby: currentLobby } : {}),
    ...(events.length > 0 ? { events } : {}),
    ...(timeouts.length > 0 ? { timeouts } : {}),
    ...(tasks.length > 0 ? { tasks } : {}),
  };
}

function internalApply(
  server: ServerState,
  gameCode: GameCode,
  originalLobby: Lobby,
  change: Change,
): {
  lobby?: Lobby;
  timeouts?: Iterable<Timeout.After>;
  tasks?: Iterable<Task>;
  events?: Iterable<Event.Distributor>;
} {
  let lobbyUnchanged = change.lobby === undefined;
  let currentLobby = change.lobby !== undefined ? change.lobby : originalLobby;
  const returnTasks = change.tasks !== undefined ? [...change.tasks] : [];
  const events = change.events !== undefined ? [...change.events] : [];
  const futureTimeouts = [];
  if (change.timeouts !== undefined) {
    for (const timeoutAfter of change.timeouts) {
      if (timeoutAfter.after > 0) {
        futureTimeouts.push(timeoutAfter);
      } else {
        const chained = internalApply(
          server,
          gameCode,
          currentLobby,
          Timeout.handler(server, timeoutAfter.timeout, gameCode, currentLobby),
        );
        if (chained.lobby !== undefined) {
          lobbyUnchanged = false;
        }
        currentLobby =
          chained.lobby !== undefined ? chained.lobby : currentLobby;
        if (chained.timeouts !== undefined) {
          futureTimeouts.push(...chained.timeouts);
        }
        if (chained.tasks !== undefined) {
          returnTasks.push(...chained.tasks);
        }
        if (chained.events !== undefined) {
          events.push(...chained.events);
        }
      }
    }
  }
  const lobbyResult = lobbyUnchanged ? {} : { lobby: currentLobby };
  const timeoutResult =
    futureTimeouts.length === 0 ? {} : { timeouts: futureTimeouts };
  const tasksResult = returnTasks.length === 0 ? {} : { tasks: returnTasks };
  const eventResult = events.length === 0 ? {} : { events };
  return { ...lobbyResult, ...timeoutResult, ...tasksResult, ...eventResult };
}

export interface ApplyOptions {
  /**
   * True when the change comes from a human action (a player joining, or a
   * WebSocket action). Defaults to false: timeouts, tasks, and
   * connect/disconnect presence changes are system activity and must not
   * reset the garbage-collection clock.
   */
  humanActivity?: boolean;
}

/**
 * Apply the given change and return a value.
 * @param server The server state.
 * @param gameCode The game code for the lobby to apply the change to.
 * @param handler The handler that gives the change.
 * @param timeoutId If given, the id of the timeout being executed.
 * @param options If given, marks the change as human activity.
 */
export async function applyAndReturn<T>(
  server: ServerState,
  gameCode: GameCode,
  handler: HandlerWithReturnValue<T>,
  timeoutId?: Timeout.Id,
  options?: ApplyOptions,
): Promise<T> {
  try {
    const [tasks, returnValue, committedLobby, events] =
      await server.store.writeAndReturn(gameCode, (lobby) => {
        const before =
          server.database === undefined
            ? undefined
            : ContentDatabase.snapshot(lobby);
        const { change, returnValue } = handler(lobby);
        const result = internalApply(server, gameCode, lobby, change);
        if (before !== undefined && server.database !== undefined) {
          // Fire-and-forget game logging; never blocks gameplay.
          server.database.observe(gameCode, before, result.lobby ?? lobby);
        }
        return {
          transaction: {
            lobby: result.lobby,
            timeouts: result.timeouts,
            executedTimeout: timeoutId,
            humanActivity: options?.humanActivity,
          },
          result: [
            result.tasks,
            returnValue,
            result.lobby ?? lobby,
            result.events,
          ] as const,
        };
      });
    // Events go out only after the write commits. Sending them inside
    // the transaction meant a failed commit left clients looking at a
    // phantom change that never happened.
    if (events !== undefined) {
      Event.send(server.socketManager, gameCode, committedLobby, events);
    }
    if (tasks !== undefined) {
      for (const task of tasks) {
        await server.tasks.enqueue(server, task);
      }
    }
    return returnValue;
  } catch (error) {
    // If we get an error we still want to kill the timeout and potentially
    // tell the user about the error.
    const errorLobby = await server.store.writeAndReturn(gameCode, (lobby) => {
      if (error instanceof GameStateError) {
        lobby.errors.push(error.details());
      }
      return {
        transaction: { lobby, executedTimeout: timeoutId },
        result: lobby,
      };
    });
    if (error instanceof GameStateError) {
      Event.send(server.socketManager, gameCode, errorLobby, [
        Event.targetAll(ErrorEncountered.of(error.details())),
      ]);
    }
    throw error;
  }
}

/**
 * Apply the given change.
 * @param server The server state.
 * @param gameCode The game code for the lobby to apply the change to.
 * @param handler The handler that gives the change.
 * @param timeoutId If given, the id of the timeout being executed.
 * @param options If given, marks the change as human activity.
 */
export async function apply(
  server: ServerState,
  gameCode: GameCode,
  handler: Handler,
  timeoutId?: Timeout.Id,
  options?: ApplyOptions,
): Promise<void> {
  await applyAndReturn(
    server,
    gameCode,
    (lobby) => ({
      change: handler(lobby),
      returnValue: undefined,
    }),
    timeoutId,
    options,
  );
}
