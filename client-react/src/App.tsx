import { useState } from "react";
import backdrop from "./assets/pot-backdrop.jpg";
import { GameScreen } from "./components/GameScreen";
import { StartScreen } from "./components/StartScreen";
import type { Session } from "./components/StartScreen";
import { SESSION_KEY } from "./session";

/** Read a saved session (survives a tab refresh; cleared on Leave). */
function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

/**
 * Two screens, no router.
 *  - Start: create / join / browse games (REST only).
 *  - Game: lobby and playable rounds over one WebSocket.
 */
export default function App() {
  const [session, setSession] = useState<Session | null>(loadSession);

  const enter = (next: Session) => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable — the session copy still works.
    }
    setSession(next);
  };

  const leave = () => {
    sessionStorage.removeItem(SESSION_KEY);
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // Nothing to clear.
    }
    setSession(null);
  };

  return (
    <div
      className="min-h-screen bg-[#15013d] bg-cover bg-center bg-fixed text-white"
      style={{
        backgroundImage: `linear-gradient(to bottom, rgba(21,1,61,0.72), rgba(43,0,102,0.38) 42%, rgba(21,1,61,0.82)), url(${backdrop})`,
      }}
    >
      {session ? (
        <GameScreen session={session} onLeave={leave} />
      ) : (
        <StartScreen onEnter={enter} />
      )}
    </div>
  );
}
