import { useCallback, useEffect, useRef, useState } from "react";
import type { ResponseCard, ServerEvent, Sync } from "./types";
import { playDoorbell, playSound } from "./sound";

export type SocketStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "closed";

export interface GameSocket {
  status: SocketStatus;
  /** The latest Sync payload, updated incrementally where safe. */
  sync: Sync | null;
  /** Local timestamp (Date.now()) when the current Sync was received. */
  syncReceivedAt: number | null;
  /** Name of the most recent non-Sync event received. */
  lastEvent: string | null;
  /** The latest server rejection (e.g. a refused Configure), if any. */
  lastError: string | null;
  /** Recent non-Sync event names, newest first (max 20). */
  eventLog: string[];
  /** Chat messages received this session, oldest first. */
  chatMessages: ChatMessage[];
  /** Set when a live chat message @-mentions you; dismiss to clear. */
  mentionAlert: ChatMessage | null;
  dismissMentionAlert: () => void;
  /** Increments each time the server confirms a report was filed. */
  reportReceivedCount: number;
  /** Force a fresh Sync (close + reconnect). */
  resync: () => void;
  /** Send a raw action object over the socket. */
  send: (action: Record<string, unknown>) => void;
  /** Close the socket and stop reconnecting. */
  disconnect: () => void;
}

export interface ChatMention {
  user: string;
  name: string;
}

export interface ChatMessage {
  id: string;
  user: string;
  name: string;
  text: string;
  mentions: ChatMention[];
  receivedAt: number;
}

function parseMentions(value: unknown): ChatMention[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((mention) => {
    if (typeof mention !== "object" || mention === null) return [];
    const { user, name } = mention as { user?: unknown; name?: unknown };
    return user !== undefined && typeof name === "string"
      ? [{ user: String(user), name }]
      : [];
  });
}

const BACKOFF_START_MS = 500;
const BACKOFF_MAX_MS = 60_000;
const RESYNC_DEBOUNCE_MS = 250;
const MAX_EVENT_LOG = 20;

type EventPayload = { event: string; [key: string]: unknown };

function decodeUid(token: string | null): string | null {
  if (!token) return null;
  try {
    const payload = token.split(".")[1];
    const json = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { uid?: string };
    return json.uid ?? null;
  } catch {
    return null;
  }
}

/**
 * Apply the small, unambiguous events directly to the last Sync.
 * Anything that changes the round structure, private hand wholesale,
 * config, roster, or scores in a way the event does not fully describe
 * returns null and the caller falls back to a fresh Sync. That keeps
 * the common in-round actions instant without inventing game state.
 */
function applyEvent(sync: Sync, event: EventPayload, myUid: string | null): Sync | null {
  const next = structuredClone(sync);
  const state = next.state;
  const game = state.game;
  const round = game?.round;

  switch (event.event) {
    case "Connected":
    case "Disconnected": {
      const user = state.users[String(event.user)];
      if (!user) return null;
      user.connection = event.event === "Connected" ? "Connected" : "Disconnected";
      return next;
    }
    case "Away":
    case "Back": {
      const player = game?.players[String(event.player)];
      if (!player) return null;
      player.presence = event.event === "Away" ? "Away" : "Active";
      return next;
    }
    case "Paused":
      if (!game) return null;
      game.paused = true;
      return next;
    case "Continued":
      if (!game) return null;
      delete game.paused;
      return next;
    case "PlaySubmitted": {
      if (!round || round.stage !== "Playing") return null;
      const by = String(event.by);
      if (!round.played.includes(by)) round.played.push(by);
      return next;
    }
    case "PlayTakenBack": {
      if (!round || round.stage !== "Playing") return null;
      const by = String(event.by);
      round.played = round.played.filter((id) => id !== by);
      if (by === myUid) delete next.play;
      return next;
    }
    case "PlayRevealed": {
      if (!round || round.stage !== "Revealing") return null;
      const play = round.plays.find((p) => p.id === event.id);
      if (!play || !Array.isArray(event.play)) return null;
      play.play = event.play as ResponseCard[];
      return next;
    }
    case "PlayLiked": {
      // During Revealing/Judging a like is anonymous and the count
      // is not shown, so there is nothing to update. Returning the
      // state unchanged avoids a resync (close + reconnect) on
      // every vote, which raced with rapid vote changes.
      if (round && (round.stage === "Revealing" || round.stage === "Judging")) {
        // #NoHobo: record who voted (never what for) so the table
        // can see who is still out.
        if (typeof event.voter === "string") {
          round.voted = [...new Set([...(round.voted ?? []), event.voter])];
        }
        return next;
      }
      if (!round || round.stage !== "Complete") return null;
      const details = round.plays[String(event.id)];
      if (!details) return null;
      details.likes = (details.likes ?? 0) + 1;
      const player = game?.players[details.playedBy];
      if (player) player.likes += 1;
      return next;
    }
    case "CardDiscarded": {
      // Bushwick discards are public: record who discarded what
      // so the table can see it.
      if (typeof event.player === "string" && event.card) {
        next.discards = [
          ...(next.discards ?? []),
          { player: event.player, card: event.card as ResponseCard },
        ].slice(-20);
      }
      // Only the discarding player receives the replacement card.
      // It takes the discarded card's hand slot (drawn or
      // wildcard), matching the server's hand order, so the hand
      // doesn't jump/scroll.
      if (String(event.player) === myUid) {
        // My own discard must swap the card out of my hand. If the
        // replacement is missing or the card is not in hand, do not
        // silently keep the discarded card: force a fresh Sync.
        if (!event.replacement || !next.hand) return null;
        const discarded = event.card as ResponseCard | undefined;
        const index = next.hand.findIndex((card) => card.id === discarded?.id);
        if (index < 0) return null;
        next.hand[index] = event.replacement as ResponseCard;
      }
      return next;
    }
    case "HandRedrawn": {
      const playerId = String(event.player);
      const player = game?.players[playerId];
      const reboot = game?.rules.houseRules.reboot as object | undefined;
      if (player && reboot) {
        // The Crackdown always costs one Boner Point.
        player.score = Math.max(0, player.score - 1);
      }
      if (playerId === myUid && Array.isArray(event.hand)) {
        next.hand = event.hand as ResponseCard[];
        delete next.play;
      }
      return next;
    }
    case "StageTimerDone": {
      if (!round || round.id !== event.round || round.stage !== event.stage) return null;
      if (round.stage !== "Complete") round.timedOut = true;
      return next;
    }
    case "GameEnded": {
      if (!game || !Array.isArray(event.winner)) return null;
      game.winner = event.winner.map(String);
      return next;
    }
    default:
      return null;
  }
}

/**
 * One WebSocket per game, speaking the server's protocol:
 *
 *   1. Open ws(s)://<host>/api/games/:gameCode
 *   2. First message MUST be {"action":"Authenticate","token":<jwt>}
 *   3. Server replies with a Sync event (full censored game state
 *      plus your private hand / play / likeDetail / calls).
 *
 * Phase 1 applies small in-round events incrementally (submitted,
 * taken back, revealed, liked, presence, timer done, and similar).
 * Structural events still trigger a fresh Sync by reconnecting,
 * because re-authenticating on the same socket is rejected by the
 * server. That full Sync remains the safety net for every event this
 * client does not model exactly.
 *
 * Reconnect backoff: 0.5s, doubling, capped at 60s, reset on a
 * successful Sync — the same ladder the old client used.
 *
 * Privacy: Sync payloads are never logged. In dev, only event
 * *names* are logged — never payloads, which contain your hand.
 */
export function useGameSocket(
  gameCode: string | null,
  token: string | null,
): GameSocket {
  const [status, setStatus] = useState<SocketStatus>("closed");
  const [sync, setSync] = useState<Sync | null>(null);
  const [syncReceivedAt, setSyncReceivedAt] = useState<number | null>(null);
  const [lastEvent, setLastEvent] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [eventLog, setEventLog] = useState<string[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [mentionAlert, setMentionAlert] = useState<ChatMessage | null>(null);
  const [reportReceivedCount, setReportReceivedCount] = useState(0);

  const socketRef = useRef<WebSocket | null>(null);
  const syncRef = useRef<Sync | null>(null);
  const backoffRef = useRef(BACKOFF_START_MS);
  const reconnectTimerRef = useRef<number | null>(null);
  const resyncPendingRef = useRef(false);
  const authFailureRetriesRef = useRef(0);
  const resyncCloseRef = useRef(false);
  const intentionalCloseRef = useRef(false);
  const preserveErrorOnSyncRef = useRef(false);
  const optimisticPlayRef = useRef(false);
  const lastInboundRef = useRef(Date.now());
  const queuedActionsRef = useRef<
    { action: Record<string, unknown>; at: number }[]
  >([]);
  const connectRef = useRef<() => void>(() => {});
  const myUid = decodeUid(token);

  const replaceSync = useCallback((next: Sync | null) => {
    // Public discards are client-side only; keep them across resyncs.
    if (next && !next.discards && syncRef.current?.discards) {
      next = { ...next, discards: syncRef.current.discards };
    }
    syncRef.current = next;
    setSync(next);
  }, []);

  const clearReconnectTimer = () => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  };

  const scheduleReconnect = useCallback((delayMs: number) => {
    clearReconnectTimer();
    setStatus("reconnecting");
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectTimerRef.current = null;
      connectRef.current();
    }, delayMs);
  }, []);

  /** Close + reconnect for a fresh Sync. Debounced: bursts coalesce. */
  const resync = useCallback(() => {
    if (resyncPendingRef.current) return;
    resyncPendingRef.current = true;
    window.setTimeout(() => {
      resyncPendingRef.current = false;
      const socket = socketRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        resyncCloseRef.current = true;
        socket.close();
      }
      scheduleReconnect(RESYNC_DEBOUNCE_MS);
    }, RESYNC_DEBOUNCE_MS);
  }, [scheduleReconnect]);

  const connect = useCallback(() => {
    if (!gameCode || !token) return;
    intentionalCloseRef.current = false;
    clearReconnectTimer();
    setStatus("connecting");

    if (socketRef.current) {
      socketRef.current.close();
      socketRef.current = null;
    }
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${window.location.host}/api/games/${encodeURIComponent(gameCode)}`;
    const socket = new WebSocket(url);
    socketRef.current = socket;

    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ action: "Authenticate", token }));
    });

    socket.addEventListener("message", (message) => {
      if (socketRef.current !== socket) return;
      lastInboundRef.current = Date.now();
      let data: ServerEvent;
      try {
        data = JSON.parse(message.data as string) as ServerEvent;
      } catch {
        return;
      }

      if (data.event === "Ping") {
        return;
      }

      if (data.event === "Sync") {
        const payload = data as Sync;
        replaceSync(payload);
        setChatMessages(
          (payload.state.chat ?? []).map((message, index) => ({
            id: message.id ?? `history-${index}`,
            user: String(message.user),
            name: message.name,
            text: message.text,
            mentions: parseMentions(message.mentions),
            receivedAt: index,
          })),
        );
        setSyncReceivedAt(Date.now());
        if (preserveErrorOnSyncRef.current) {
          preserveErrorOnSyncRef.current = false;
        } else {
          setLastError(null);
        }
        optimisticPlayRef.current = false;
        authFailureRetriesRef.current = 0;
        backoffRef.current = BACKOFF_START_MS;
        setStatus("connected");
        // Flush actions taken while reconnecting (e.g. tapping
        // Start right after returning to the app), dropping any
        // that sat too long to still mean what they meant.
        const queued = queuedActionsRef.current;
        queuedActionsRef.current = [];
        for (const item of queued) {
          if (Date.now() - item.at < 15000 && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(item.action));
          }
        }
        return;
      }

      const errorField = (data as { error?: unknown }).error;
      const encounteredError =
        data.event === "ErrorEncountered"
          ? (data as { error?: { message?: unknown } }).error?.message
          : undefined;

      if (typeof errorField === "string" || typeof encounteredError === "string") {
        const reason = (data as { reason?: unknown }).reason;
        setLastError(
          typeof encounteredError === "string"
            ? encounteredError
            : typeof reason === "string"
              ? errorField === "RateLimited" || errorField === "InvalidAction"
                ? reason
                : `${errorField}: ${reason}`
              : String(errorField),
        );
        setLastEvent("Error");
        setEventLog((log) => ["Error", ...log].slice(0, MAX_EVENT_LOG));
        if (errorField === "AuthenticationFailure") {
          // A token that already authenticated in this session can
          // hit a transient failure when reconnects race (rapid
          // resyncs). Retry a few times before declaring the game
          // gone; only a token that never worked is hopeless.
          if (syncRef.current && authFailureRetriesRef.current < 3) {
            authFailureRetriesRef.current += 1;
            socket.close();
            scheduleReconnect(1000 * authFailureRetriesRef.current);
            return;
          }
          intentionalCloseRef.current = true;
          clearReconnectTimer();
          setStatus("closed");
          setLastError(
            "This game no longer exists on the server. Leave this game and create or join a new game to continue.",
          );
          socket.close();
          return;
        }
        if (optimisticPlayRef.current) {
          optimisticPlayRef.current = false;
          preserveErrorOnSyncRef.current = true;
          resync();
        }
        return;
      }

      const event = data as EventPayload;
      const name = event.event ?? "Unknown";
      if (import.meta.env.DEV) {
        console.debug(`[game-socket] event ${name}`);
      }
      setLastEvent(name);
      setEventLog((log) => [name, ...log].slice(0, MAX_EVENT_LOG));
      setLastError(null);

      // The server broadcasts GameStarted to every player when the
      // owner starts (or restarts) the game, so the doorbell rings
      // for the whole table, owner included.
      if (name === "GameStarted") playDoorbell();

      if (name === "ReportReceived") {
        setReportReceivedCount((count) => count + 1);
      }

      // RoundFinished is broadcast to everyone, but each client picks
      // its own sound from its role in the round that just ended:
      // winner, Head Hobo, or one of the players who lost. Spectators
      // and players who joined mid-round hear nothing.
      if (name === "RoundFinished" && myUid) {
        const round = syncRef.current?.state.game?.round;
        if (round) {
          if (String(event.winner) === myUid) {
            playSound("HellYes");
          } else if (round.czar === myUid) {
            playSound("ThatsNiceForDaddy");
          } else if (round.players.includes(myUid)) {
            playSound("PierreFalls");
          }
        }
      }

      // At the very end, the game winner gets Pete Weber and every
      // other player gets booed. Ties mean multiple Pete Webers.
      // Spectators hear neither.
      if (name === "GameEnded" && myUid && Array.isArray(event.winner)) {
        const state = syncRef.current?.state;
        const isPlayer =
          state?.users[myUid]?.role === "Player" &&
          Boolean(state.game?.players[myUid]);
        if (event.winner.map(String).includes(myUid)) {
          playSound("PeteWeber");
        } else if (isPlayer) {
          playSound("boo");
        }
      }

      if (name === "ChatMessage") {
        const id = String(event.id ?? `${event.user}-${event.text}-${Date.now()}`);
        const incoming: ChatMessage = {
          id,
          user: String(event.user),
          name: String(event.name),
          text: String(event.text),
          mentions: parseMentions(event.mentions),
          receivedAt: Date.now(),
        };
        setChatMessages((messages) =>
          messages.some((message) => message.id === id)
            ? messages
            : [...messages, incoming].slice(-100),
        );
        // Someone @-mentioned you: buzz and banner it. No sound
        // effect yet - Christopher has not picked one.
        if (
          myUid &&
          incoming.user !== myUid &&
          incoming.mentions.some((mention) => mention.user === myUid)
        ) {
          navigator.vibrate?.([200, 100, 200]);
          setMentionAlert(incoming);
        }
        return;
      }

      const current = syncRef.current;
      const updated = current ? applyEvent(current, event, myUid) : null;
      if (updated) {
        replaceSync(updated);
      } else {
        resync();
      }
    });

    socket.addEventListener("close", () => {
      // A stale socket we already replaced must not schedule a
      // reconnect that closes its replacement — that loops forever.
      if (socketRef.current !== socket) return;
      socketRef.current = null;
      if (intentionalCloseRef.current) {
        setStatus("closed");
        return;
      }
      if (resyncCloseRef.current) {
        resyncCloseRef.current = false;
        return;
      }
      const delay = backoffRef.current;
      backoffRef.current = Math.min(backoffRef.current * 2, BACKOFF_MAX_MS);
      scheduleReconnect(delay);
    });

    socket.addEventListener("error", () => {
      // The close event follows and drives the reconnect.
    });
  }, [gameCode, token, myUid, replaceSync, resync, scheduleReconnect]);

  connectRef.current = connect;

  const disconnect = useCallback(() => {
    intentionalCloseRef.current = true;
    clearReconnectTimer();
    resyncPendingRef.current = false;
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify({ action: "Leave" }));
      } catch {
        // Socket is going away anyway.
      }
      socket.close();
    }
    setStatus("closed");
  }, []);

  const send = useCallback(
    (action: Record<string, unknown>) => {
      const socket = socketRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        // Don't silently drop taps made while reconnecting — queue
        // them for the fresh connection (see the Sync handler).
        if (action.action !== "Leave") {
          queuedActionsRef.current = [
            ...queuedActionsRef.current.slice(-9),
            { action, at: Date.now() },
          ];
        }
        return;
      }
      setLastError(null);

      const current = syncRef.current;
      if (current && action.action === "Submit" && Array.isArray(action.play)) {
        const next = structuredClone(current);
        next.play = action.play.map(String);
        optimisticPlayRef.current = true;
        replaceSync(next);
      } else if (current && action.action === "TakeBack") {
        const next = structuredClone(current);
        delete next.play;
        optimisticPlayRef.current = true;
        replaceSync(next);
      }

      socket.send(JSON.stringify(action));
    },
    [replaceSync],
  );

  // Watchdog: the server sends an application-level Ping every
  // 15 seconds. If nothing at all has arrived for 35 seconds while
  // we believe we're connected, the socket is half-open (the phone
  // slept, the network changed) — close it so reconnect kicks in
  // instead of taps vanishing into the void.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const socket = socketRef.current;
      if (
        socket &&
        socket.readyState === WebSocket.OPEN &&
        Date.now() - lastInboundRef.current > 35000
      ) {
        lastInboundRef.current = Date.now();
        socket.close();
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  // Returning to the app after switching away: the socket may
  // have died while backgrounded without the client noticing, so
  // the screen shows a stale game. Force a fresh connection (and
  // Sync) whenever we come back to the foreground stale.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const socket = socketRef.current;
      if (
        !socket ||
        socket.readyState !== WebSocket.OPEN ||
        Date.now() - lastInboundRef.current > 20000
      ) {
        resync();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [resync]);

  useEffect(() => {
    if (!gameCode || !token) {
      setStatus("closed");
      return;
    }
    backoffRef.current = BACKOFF_START_MS;
    connect();
    return () => {
      intentionalCloseRef.current = true;
      clearReconnectTimer();
      resyncPendingRef.current = false;
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket) socket.close();
    };
  }, [gameCode, token, connect]);

  return {
    status,
    sync,
    syncReceivedAt,
    lastEvent,
    lastError,
    eventLog,
    chatMessages,
    mentionAlert,
    dismissMentionAlert: () => setMentionAlert(null),
    reportReceivedCount,
    resync,
    send,
    disconnect,
  };
}
