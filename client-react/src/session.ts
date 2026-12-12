import type { Session } from "./components/StartScreen";

export const SESSION_KEY = "pot-session";

/**
 * The last session is kept in localStorage as well as
 * sessionStorage. sessionStorage dies with the tab — and phones
 * kill tabs all the time — so without this a player who comes back
 * has to join by name, which the server rejects while their old
 * connection still looks alive. The start screen offers a one-tap
 * rejoin from this copy when the game is still running. Cleared on
 * Leave, like the session copy.
 */
export function loadSavedSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
