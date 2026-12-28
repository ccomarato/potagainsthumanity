/**
 * REST client for the game server. All calls go through the Vite dev
 * proxy (/api -> the game server on localhost:8081) in development,
 * and same-origin /api in production. No auth beyond the JWT a
 * create/join call returns — that token is the whole auth story.
 */
import type { CreateGameBody, JoinGameBody, GameSummary } from "./types";

/** Turn a server error body into something a player can act on. */
function friendlyError(body: {
  error?: string;
  reason?: string;
  message?: string;
}): string | null {
  if (body.error === "Registration" && body.reason === "UsernameAlreadyInUse") {
    return "That name is already in this game and still connected. If that's you, give it a few seconds and try again — or use the rejoin button if one is showing.";
  }
  if (body.reason === "InvalidLobbyPassword") {
    return "That game password is not right.";
  }
  if (body.error === "Registration" && body.reason === "RemovedFromGame") {
    return "You were removed from this game. You can try joining again in 15 minutes.";
  }
  if (body.error === "RateLimited") {
    return body.reason ?? "Slow down a little — try again in a bit.";
  }
  if (body.error === "LobbyNotFound") {
    return "No game with that code. Check the code and try again.";
  }
  return body.message ?? body.error ?? null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as {
        error?: string;
        reason?: string;
        message?: string;
      };
      detail = friendlyError(body) ?? detail;
    } catch {
      // Not JSON — keep the HTTP status text.
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

/**
 * POST /api/alive — given session tokens, returns the ones whose
 * game still exists on the server. Used to offer a one-tap rejoin
 * for a saved session instead of making the player join by name.
 */
export async function checkAlive(tokens: string[]): Promise<string[]> {
  return request<string[]>("/api/alive", {
    method: "POST",
    body: JSON.stringify({ tokens }),
  });
}

/** GET /api/version — the version baked into the server image. */
export async function getVersion(): Promise<string> {
  return request<string>("/api/version");
}

/** GET /api/games — summaries of public games. */
export async function listGames(): Promise<GameSummary[]> {
  return request<GameSummary[]>("/api/games");
}

export interface BuiltInDeckInfo {
  id: string;
  name: string;
  author: string;
  language: string;
  translator?: string;
}

export interface SourcesInfo {
  /** Built-in decks (the only kind v1 lets you add). */
  builtIn: { decks: BuiltInDeckInfo[] };
  manyDecks?: unknown;
  jsonAgainstHumanity?: unknown;
}

/** GET /api/sources — the deck sources the server offers. */
export async function getSources(): Promise<SourcesInfo> {
  return request<SourcesInfo>("/api/sources");
}

export interface CreatedGame {
  /** JWT for the game owner. */
  token: string;
  /** Game code, taken from the Location response header. */
  gameCode: string;
}

/**
 * POST /api/games — create a game. The server applies its own
 * defaults (hand size, score limit, house rules, decks); the body
 * only names the game and its owner.
 */
export async function createGame(body: CreateGameBody): Promise<CreatedGame> {
  const res = await fetch("/api/games", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const data = (await res.json()) as {
        error?: string;
        reason?: string;
        message?: string;
      };
      detail = friendlyError(data) ?? detail;
    } catch {
      // Not JSON — keep the HTTP status text.
    }
    throw new Error(detail);
  }
  const token = (await res.json()) as string;
  const location = res.headers.get("Location") ?? "";
  const gameCode = location.split("/").filter(Boolean).pop() ?? "";
  if (!gameCode) {
    throw new Error("Server did not return a game code for the new game.");
  }
  return { token, gameCode };
}

/**
 * POST /api/games/:gameCode — join a game. Returns a JWT.
 * Rejoining with the same name after leaving or disconnecting
 * resumes that player; a name still connected is rejected.
 * In audience-mode games joiners become spectators, else players.
 */
export async function joinGame(
  gameCode: string,
  body: JoinGameBody,
): Promise<string> {
  return request<string>(`/api/games/${encodeURIComponent(gameCode)}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/**
 * POST /api/analytics/pageview — first-party traffic beacon.
 * Fire-and-forget via sendBeacon (fetch keepalive as fallback);
 * no cookies, no identifiers beyond what the server derives
 * from the request. The server no-ops when analytics is not
 * configured, and failures here must never affect the game.
 */
/** How the app is being displayed: installed PWA vs browser tab. */
export function displayMode(): string {
  try {
    for (const mode of ["standalone", "minimal-ui", "fullscreen"]) {
      if (window.matchMedia(`(display-mode: ${mode})`).matches) return mode;
    }
    // iOS Safari home-screen apps.
    if ((navigator as { standalone?: boolean }).standalone) return "standalone";
  } catch {
    // Fall through to browser.
  }
  return "browser";
}

function sendBeacon(body: Record<string, unknown>): void {
  try {
    const text = JSON.stringify(body);
    const blob = new Blob([text], { type: "application/json" });
    if (navigator.sendBeacon?.("/api/analytics/pageview", blob)) {
      return;
    }
    void fetch("/api/analytics/pageview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: text,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Analytics is best-effort only.
  }
}

export function sendPageView(): void {
  sendBeacon({
    path: window.location.pathname + window.location.search,
    referrer: document.referrer || undefined,
    displayMode: displayMode(),
  });
}


