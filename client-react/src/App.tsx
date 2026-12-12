import { useEffect, useState } from "react";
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
/**
 * Branded splash shown briefly when launched as an installed app.
 * The browser's own splash screen disappears the instant the app
 * first paints, which is too fast to see; this holds the branding
 * for a couple of seconds, then fades out. Browser tabs skip it.
 */
function Splash() {
  const [gone, setGone] = useState(false);
  const [fading, setFading] = useState(false);
  const standalone =
    typeof window !== "undefined" &&
    window.matchMedia("(display-mode: standalone)").matches;

  useEffect(() => {
    if (!standalone) return;
    const fade = window.setTimeout(() => setFading(true), 2200);
    const remove = window.setTimeout(() => setGone(true), 2700);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(remove);
    };
  }, [standalone]);

  if (!standalone || gone) return null;
  return (
    <div
      aria-hidden
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#2b0066] transition-opacity duration-500 ${
        fading ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div className="flex items-start">
        <div className="w-36 -rotate-6 rounded-2xl bg-black p-4 shadow-2xl">
          <p className="text-2xl font-black leading-tight text-white">
            PoT Against Humanity
          </p>
        </div>
        <div className="-ml-4 mt-4 w-36 rotate-3 rounded-2xl bg-white p-4 shadow-2xl">
          <p className="text-lg font-bold leading-snug text-purple-950">
            The recognized symbol of excellence in online gaming.
          </p>
        </div>
      </div>
      <p className="absolute bottom-14 text-xl font-bold text-white">
        PoT Against Humanity
      </p>
    </div>
  );
}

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
      <Splash />
      {session ? (
        <GameScreen session={session} onLeave={leave} />
      ) : (
        <StartScreen onEnter={enter} />
      )}
    </div>
  );
}
