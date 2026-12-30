import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { checkAlive, createGame, getVersion, joinGame, listGames } from "../api";
import { loadSavedSession } from "../session";
import { randomGameName } from "../randomGameName";
import type { GameSummary } from "../types";
import { ErrorBanner, FieldError } from "./GameMessage";
import { Tutorial } from "./Onboarding";

export interface Session {
  gameCode: string;
  token: string;
  displayName: string;
  /** True when this session created the game (the owner). */
  isOwner: boolean;
  /** True when the owner ticked "List as a public game" on create. */
  makePublic?: boolean;
}

type StartTab = "new" | "join" | "find" | "about";

/** Virtual player names, used as random name-field examples. */
const EXAMPLE_NAMES = [
  "Retard In Boy's Room",
  "Mr. Rake Da Leaves",
  "Herb Bread",
  "Jack Noseworthy",
  "Gerardo",
  "Tito Blackwell",
  "Dickie Poncho",
  "Lou Rawls",
  "Tom Jones",
  "Pope Leo XIV",
  "Paul Anka",
  "Pitbull",
  "George Michael",
  "Tooj",
  "Diminutive Andrew",
  "Nicardo Joñez",
  "The Big Thropper",
  "Verdine White",
  "Barry White",
  "Dave Mustaine",
  "Josh Todd",
  "Paul Stanley",
  "Gene Simmons",
  "Bruce Kulick",
  "Nikki Sixx",
  "Ozzy",
] as const;

const START_TABS: { id: StartTab; label: string }[] = [
  { id: "new", label: "New" },
  { id: "join", label: "Join" },
  { id: "find", label: "Find" },
  { id: "about", label: "About" },
];

function inputClass(extra = "", invalid = false): string {
  return `w-full rounded-xl border ${
    invalid ? "border-red-500" : "border-purple-700"
  } bg-purple-950/60 px-3 py-2 text-white placeholder:text-purple-400 focus:border-yellow-300 focus:outline-none ${extra}`;
}

type FieldErrors = { [field: string]: string };

/**
 * Branded card pair for the create-game page: a black call card reading
 * "PoT Against Humanity" overlapped by a white answer card with the
 * tagline. No lightning-bolt background — the old client's bolt pattern
 * is deliberately not carried over; the page keeps the new design's
 * deep-purple gradient.
 */
function CardHero() {
  return (
    <div
      role="img"
      aria-label="PoT Against Humanity — the recognized symbol of excellence in online gaming."
      className="relative mx-auto h-60 w-full max-w-[300px]"
    >
      <div className="absolute left-0 top-0 h-56 w-40 -rotate-6 rounded-2xl bg-black p-4 shadow-2xl shadow-black/60">
        <p className="text-2xl font-black leading-tight text-white">
          PoT
          <br />
          Against
          <br />
          Humanity
        </p>
      </div>
      <div className="absolute right-0 top-4 h-56 w-40 rotate-3 rounded-2xl bg-white p-4 shadow-2xl shadow-black/60">
        <p className="text-lg font-bold leading-snug text-purple-950">
          The recognized symbol of excellence in online gaming.
        </p>
      </div>
    </div>
  );
}


interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * "Install app" button: triggers the browser's real install prompt
 * where supported (Android/Chrome), and shows the manual steps on
 * iPhone/iPad, where Apple allows no direct prompt. Hidden entirely
 * when the game is already running installed.
 */
function InstallAppButton() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true;

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (standalone || installed) return null;
  if (!installPrompt && !isIos) return null;

  async function handleInstall() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
      setInstallPrompt(null);
    } else {
      setShowSteps((s) => !s);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-2">
      <button
        type="button"
        onClick={handleInstall}
        className="rounded-full border border-yellow-300/70 px-3 py-1.5 text-xs font-bold text-yellow-200 transition hover:bg-yellow-300 hover:text-purple-950"
      >
        📲 Install app
      </button>
      {showSteps ? (
        <p className="max-w-xs text-right text-xs text-purple-300">
          On iPhone or iPad: tap the Share button in Safari, then choose
          “Add to Home Screen”. The game gets its own icon and plays
          full-screen, like a regular app.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Start page, like the old client's New / Join / Find / About tabs.
 * One tab is visible at a time, on every screen size — on mobile each
 * tab is a portrait single-column panel, and on a PC the panel is
 * wider instead of a narrow centered column.
 */
export function StartScreen({ onEnter }: { onEnter: (session: Session) => void }) {
  const inviteCode = new URLSearchParams(window.location.search)
    .get("join")
    ?.trim()
    .toUpperCase();
  const [activeTab, setActiveTab] = useState<StartTab>(inviteCode ? "join" : "new");
  const [showTutorial, setShowTutorial] = useState(false);
  const [version, setVersion] = useState<string | null | false>(null);
  const [games, setGames] = useState<GameSummary[]>([]);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const fieldRefs = useRef<{ [field: string]: HTMLInputElement | null }>({});

  const clearFieldError = (field: string) =>
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  /** Validate required fields our way, not the browser's bubble. */
  const validate = (fields: [string, string, string][]): boolean => {
    const errors: FieldErrors = {};
    for (const [field, value, message] of fields) {
      if (!value.trim()) errors[field] = message;
    }
    setFieldErrors(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      fieldRefs.current[first]?.focus();
      return false;
    }
    return true;
  };
  const [savedSession, setSavedSession] = useState<Session | null>(null);

  const [createGameName, setCreateGameName] = useState(() => randomGameName());
  const [exampleName] = useState(
    () => EXAMPLE_NAMES[Math.floor(Math.random() * EXAMPLE_NAMES.length)],
  );
  const [createPlayerName, setCreatePlayerName] = useState("");
  const [createPublic, setCreatePublic] = useState(true);
  const [joinCode, setJoinCode] = useState(inviteCode ?? "");
  const [joinPlayerName, setJoinPlayerName] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [showJoinPassword, setShowJoinPassword] = useState(false);

  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => setVersion(false));
    refreshGames();
    // Offer a one-tap rejoin when this browser was in a game that is
    // still running (the tab was closed or killed mid-game).
    const saved = loadSavedSession();
    if (saved) {
      checkAlive([saved.token])
        .then((alive) => {
          if (alive.includes(saved.token)) setSavedSession(saved);
        })
        .catch(() => {
          // No rejoin offer if the check itself fails.
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The public list goes stale fast — refresh it whenever the Find
  // tab is opened, not just on first load.
  useEffect(() => {
    if (activeTab === "find") refreshGames();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  async function refreshGames() {
    try {
      setGames(await listGames());
      setGamesError(null);
    } catch (e) {
      setGamesError(e instanceof Error ? e.message : "Could not list games.");
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (
      !validate([
        ["createGameName", createGameName, "Please fill out this field."],
        ["createPlayerName", createPlayerName, "Please fill out this field."],
      ])
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { token, gameCode } = await createGame({
        name: createGameName.trim(),
        owner: { name: createPlayerName.trim() },
      });
      onEnter({
        gameCode,
        token,
        displayName: createPlayerName.trim(),
        isOwner: true,
        makePublic: createPublic,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the game.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    if (
      !validate([
        ["joinCode", joinCode, "Please fill out this field."],
        ["joinPlayerName", joinPlayerName, "Please fill out this field."],
      ])
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const code = joinCode.trim().toUpperCase();
      const token = await joinGame(code, {
        name: joinPlayerName.trim(),
        ...(joinPassword ? { password: joinPassword } : {}),
      });
      onEnter({ gameCode: code, token, displayName: joinPlayerName.trim(), isOwner: false });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join the game.");
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinListed(game: GameSummary) {
    if (
      !validate([
        [
          "findPlayerName",
          joinPlayerName,
          "Enter your name first, then pick a game to join.",
        ],
      ])
    ) {
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const token = await joinGame(game.gameCode, { name: joinPlayerName.trim() });
      onEnter({ gameCode: game.gameCode, token, displayName: joinPlayerName.trim(), isOwner: false });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join the game.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-8 sm:max-w-2xl">
      <header className="text-center">
        <CardHero />
      </header>

      {error ? <ErrorBanner messages={[error]} /> : null}

      {savedSession ? (
        <button
          type="button"
          onClick={() => onEnter(savedSession)}
          className="w-full rounded-2xl bg-yellow-300 px-4 py-3 text-base font-black text-purple-950 shadow-lg hover:bg-yellow-200"
        >
          Rejoin game {savedSession.gameCode} as {savedSession.displayName}
        </button>
      ) : null}

      <nav className="flex gap-1 rounded-full bg-purple-950/70 p-1" role="tablist" aria-label="Start">
        {START_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id)}
            className={`flex-1 rounded-full px-2 py-2 text-sm font-bold sm:text-base ${
              activeTab === t.id
                ? "bg-yellow-300 text-purple-950"
                : "text-purple-200 hover:bg-purple-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {activeTab === "new" ? (
        <section className="rounded-2xl bg-purple-900/50 p-5 shadow-lg">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white">Create a game</h2>
            <InstallAppButton />
          </div>
          <form onSubmit={handleCreate} noValidate className="flex flex-col gap-3">
            <label className="block">
              <span className="mb-1 block text-sm text-purple-200">Game name</span>
              <input
                ref={(el) => {
                  fieldRefs.current["createGameName"] = el;
                }}
                className={inputClass("", Boolean(fieldErrors["createGameName"]))}
                value={createGameName}
                onChange={(e) => {
                  setCreateGameName(e.target.value);
                  clearFieldError("createGameName");
                }}
                placeholder="Give it a ridiculous name"
                aria-invalid={Boolean(fieldErrors["createGameName"])}
                maxLength={100}
              />
              <FieldError message={fieldErrors["createGameName"] ?? null} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm text-purple-200">Your name</span>
              <input
                ref={(el) => {
                  fieldRefs.current["createPlayerName"] = el;
                }}
                className={inputClass("", Boolean(fieldErrors["createPlayerName"]))}
                value={createPlayerName}
                onChange={(e) => {
                  setCreatePlayerName(e.target.value);
                  clearFieldError("createPlayerName");
                }}
                placeholder={`e.g. ${exampleName}`}
                aria-invalid={Boolean(fieldErrors["createPlayerName"])}
                maxLength={100}
              />
              <FieldError message={fieldErrors["createPlayerName"] ?? null} />
            </label>
            <label className="flex items-start gap-2 text-sm text-purple-200">
              <input
                type="checkbox"
                checked={createPublic}
                onChange={(e) => setCreatePublic(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-yellow-300"
              />
              <span>
                List as a public game
                <span className="block text-xs text-purple-400">
                  Anyone can find and join it. Uncheck to keep it private — only people with
                  the game code can join.
                </span>
              </span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-yellow-300 px-4 py-2.5 font-bold text-purple-950 transition hover:bg-yellow-200 disabled:opacity-50"
            >
              {busy ? "Creating…" : "Create game"}
            </button>
          </form>
          <p className="mt-2 text-xs text-purple-300">
            Default rules apply. Decks, rules, time limits and privacy are set in the game
            screen once you are in.
          </p>
          <button
            type="button"
            onClick={() => setShowTutorial(true)}
            className="mt-3 text-sm font-black text-yellow-300 underline decoration-dotted underline-offset-4 hover:text-yellow-200"
          >
            New here? Take the tutorial
          </button>
        </section>
      ) : null}

      {activeTab === "join" ? (
        <section className="rounded-2xl bg-purple-900/50 p-5 shadow-lg">
          <h2 className="mb-3 text-lg font-bold text-white">Join a game</h2>
          <form onSubmit={handleJoin} noValidate className="flex flex-col gap-3">
            <label className="block">
              <span className="mb-1 block text-sm text-purple-200">Game code</span>
              <input
                ref={(el) => {
                  fieldRefs.current["joinCode"] = el;
                }}
                className={inputClass("uppercase", Boolean(fieldErrors["joinCode"]))}
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value);
                  clearFieldError("joinCode");
                }}
                placeholder="e.g. AB12CD"
                aria-invalid={Boolean(fieldErrors["joinCode"])}
              />
              <FieldError message={fieldErrors["joinCode"] ?? null} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm text-purple-200">Your name</span>
              <input
                ref={(el) => {
                  fieldRefs.current["joinPlayerName"] = el;
                }}
                className={inputClass("", Boolean(fieldErrors["joinPlayerName"]))}
                value={joinPlayerName}
                onChange={(e) => {
                  setJoinPlayerName(e.target.value);
                  clearFieldError("joinPlayerName");
                }}
                placeholder="Must be unique in the game"
                aria-invalid={Boolean(fieldErrors["joinPlayerName"])}
                maxLength={100}
              />
              <FieldError message={fieldErrors["joinPlayerName"] ?? null} />
            </label>
            <div className="block">
              <button
                type="button"
                onClick={() => setShowJoinPassword((v) => !v)}
                aria-expanded={showJoinPassword}
                className="mb-1 flex items-center gap-1 text-left text-sm text-purple-200"
              >
                <span aria-hidden className="inline-block w-3 text-yellow-300">
                  {showJoinPassword ? "▾" : "▸"}
                </span>
                Game password{" "}
                <span className="text-purple-400">(only if the game has one)</span>
              </button>
              {showJoinPassword ? (
                <input
                  className={inputClass()}
                  type="password"
                  value={joinPassword}
                  onChange={(e) => setJoinPassword(e.target.value)}
                  autoComplete="off"
                />
              ) : null}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-white px-4 py-2.5 font-bold text-purple-950 transition hover:bg-purple-100 disabled:opacity-50"
            >
              {busy ? "Joining…" : "Join game"}
            </button>
          </form>
        </section>
      ) : null}

      {activeTab === "find" ? (
        <section className="rounded-2xl bg-purple-900/50 p-5 shadow-lg">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Public games</h2>
            <button
              type="button"
              onClick={refreshGames}
              className="rounded-lg border border-purple-600 px-3 py-1 text-sm text-purple-200 hover:bg-purple-800"
            >
              Refresh
            </button>
          </div>
          <label className="mb-3 block">
            <span className="mb-1 block text-sm text-purple-200">Your name</span>
            <input
              ref={(el) => {
                fieldRefs.current["findPlayerName"] = el;
              }}
              className={inputClass("", Boolean(fieldErrors["findPlayerName"]))}
              value={joinPlayerName}
              onChange={(e) => {
                setJoinPlayerName(e.target.value);
                clearFieldError("findPlayerName");
              }}
              placeholder="Enter your name, then pick a game below"
              aria-invalid={Boolean(fieldErrors["findPlayerName"])}
              maxLength={100}
            />
            <FieldError message={fieldErrors["findPlayerName"] ?? null} />
          </label>
          {gamesError ? (
            <ErrorBanner messages={[gamesError]} />
          ) : games.length === 0 ? (
            <p className="text-sm text-purple-300">
              No public games right now — create one on the New tab.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {games.map((game) => (
                <li
                  key={game.gameCode}
                  className="flex items-center justify-between gap-3 rounded-xl bg-purple-950/60 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{game.name}</p>
                    <p className="text-xs text-purple-300">
                      {game.gameCode} · {game.state} · {game.users.players} player
                      {game.users.players === 1 ? "" : "s"}
                      {game.users.spectators > 0 ? ` · ${game.users.spectators} watching` : ""}
                      {game.password ? " · password" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleJoinListed(game)}
                    disabled={busy || game.password === true}
                    title={game.password ? "Password games: use the Join tab" : undefined}
                    className="shrink-0 rounded-lg bg-yellow-300 px-3 py-1.5 text-sm font-bold text-purple-950 hover:bg-yellow-200 disabled:opacity-50"
                  >
                    Join
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {activeTab === "about" ? (
        <section className="rounded-2xl bg-purple-900/50 p-5 shadow-lg">
          <h2 className="mb-3 text-lg font-bold text-white">
            What is PoT Against Humanity?
          </h2>
          <div className="flex flex-col gap-3 text-sm text-purple-200">
            <p>
              PoT Against Humanity is the recognized symbol of excellence in online gaming
              inspired by Pod of Thunder, the recognized symbol of excellence in rock and roll
              podcasting, and Cards Against Humanity. It was developed by a hobo from the
              Republic of Podthundistan as a heavily bastardized fork of the GitHub project
              Massive Decks.
            </p>
            <h3 className="mt-2 text-base font-bold text-white">How to play:</h3>
            <p>Each player has a hand of White Cards.</p>
            <p>
              The first player begins as the Head Hobo. The Head Hobo reads the question or
              fill-in-the-blank phrase on the Black Card out loud.
            </p>
            <p>
              Everyone else answers the question or fills in the blank by choosing a White Card
              from their hand to play for the round.
            </p>
            <p>
              The answers are then shuffled, and the Head Hobo reads them out to the other
              players. For full effect, it is suggested that the Head Hobo reread the Black
              Card before presenting each answer. The Head Hobo then picks the funniest answer,
              and the player who played it gets one Boner Point.
            </p>
            {/*
              No multiple-blank Black Cards in the current decks, so the
              Pick 2 explanation is hidden for now. Restore this block if
              multi-blank cards are ever added.
            <figure className="my-1">
              <div className="w-40 rounded-2xl bg-black p-4 shadow-xl">
                <p className="text-lg font-black leading-snug text-white">
                  ___ + ___ = ___
                </p>
              </div>
              <figcaption className="mt-2 text-xs text-purple-400">
                Black Cards like this will require picking more White Cards, but give you more
                to pick from.
              </figcaption>
            </figure>
            <h3 className="mt-2 text-base font-bold text-white">Pick 2</h3>
            <p>
              Some Black Cards will need more than one White Card as an answer. Play the cards
              in the order the Head Hobo should read them—the order matters.
            </p>
            <p>
              Some Black Cards will need even more White Cards—these will say Draw 2 or more,
              and the player will receive that many extra cards before playing.
            </p>
            */}
            <h3 className="mt-2 text-base font-bold text-white">House Rules</h3>
            <p>
              You can change the way the game is played in a variety of ways. While setting up
              the game, choose as many house rules as you would like to use.
            </p>
            <ul className="flex flex-col gap-3">
              <li>
                <p className="font-bold text-white">Retard in Boy&apos;s Room</p>
                <p>
                  Adds up to three virtual players, drawn at random from a roster of boners
                  that includes Retard in Boy&apos;s Room himself. They play cards from their
                  own hand and take their turn as Head Hobo like anyone else — picking the
                  Black Card, revealing the plays, and judging the winner with absolutely no
                  taste.
                </p>
                <p className="mt-2">
                  A game always needs at least three players, so if live players leave
                  or go away and the table gets short-handed, a virtual player will join on
                  their own and announce themselves in the chat. If one of them wins the game,
                  all live players go home in a state of everlasting shame.
                </p>
                <details className="group mt-2">
                  <summary className="cursor-pointer list-none font-bold text-purple-200 [&::-webkit-details-marker]:hidden">
                    <span aria-hidden className="inline-block w-3 text-yellow-300"><span className="group-open:hidden">▸</span><span className="hidden group-open:inline">▾</span></span> Advanced
                  </summary>
                  <p className="mt-2">
                    Don&apos;t want to leave it to chance? In game settings, under Virtual
                    players, the Advanced toggle lets the owner pick exactly which virtual
                    players join the game. Pick fewer than the number of virtual players and
                    the remaining slots still fill at random; pick none and it&apos;s fully
                    random, same as always. The virtual players join when the game starts.
                  </p>
                </details>
              </li>
              <li>
                <p className="font-bold text-white">#NoHobo</p>
                <p>
                  There is no Head Hobo. Everyone plays every round, and once the plays are
                  revealed the players and spectators vote with their likes. The play with the most likes
                  wins the Boner Point; if there is a tie, nobody scores. #NoHobo can&apos;t
                  be combined with Head Hobo&apos;s Pick or the Chris Brown Rule — turning one
                  on turns the others off.
                </p>
              </li>
              <li>
                <p className="font-bold text-white">Chris Brown Rule</p>
                <p>
                  At the beginning of the round, the Head Hobo draws three Black Cards and
                  chooses one of them. If custom prompts are allowed, the Head Hobo also has the option
                  to write their own.
                </p>
              </li>
              <li>
                <p className="font-bold text-white">The Crackdown</p>
                <p>
                  At any time, players may trade in a Boner Point to discard their hand and draw
                  a new one.
                </p>
              </li>
              {/*
                Packing a Blackjack is hidden: no Pick 2 cards in the decks.
              <li>
                <p className="font-bold text-white">Packing a Blackjack</p>
                <p>
                  Any Black Cards with Pick 2 also get Draw 1, so everyone has more options.
                </p>
              </li>
              */}
              <li>
                <p className="font-bold text-white">Bushwick</p>
                <p>
                  At any time, a player may discard a White Card from their hand and draw a new card. When they do this, the discarded card is shown publicly. If custom responses are allowed, a player may instead write their own replacement — a wildcard — once per game.
                </p>
              </li>
              {/*
                Happy Ending is hidden for now.
              <li>
                <p className="font-bold text-white">Happy Ending</p>
                <p>
                  When the game ends, the final round is a &apos;Make a Haiku&apos; Black Card.
                </p>
              </li>
              */}
              <li>
                <p className="font-bold text-white">Head Hobo&apos;s Pick</p>
                <p>
                  The winner of each round becomes the Head Hobo for the next round. With
                  this rule off, the Head Hobo role simply rotates in player order — the
                  next active player in line judges each round, and winning has no effect
                  on who judges next.
                </p>
              </li>
            </ul>
            <h3 className="mt-2 text-base font-bold text-white">Install the app</h3>
            <p>
              PoT Against Humanity can be installed on your phone like a regular app — its
              own icon on your home screen, full-screen, no browser bars. Use the Install
              app button beside “Create a game” on the New tab. On iPhone or iPad, tap the Share button
              in Safari and choose “Add to Home Screen”.
            </p>
            <p className="mt-4">
              Find the podcast at{" "}
              <a
                className="text-yellow-300 underline"
                href="https://podofthunder.com"
                target="_blank"
                rel="noreferrer"
              >
                podofthunder.com
              </a>
              , and become a patron at{" "}
              <a
                className="text-yellow-300 underline"
                href="https://patreon.com/podofthunder"
                target="_blank"
                rel="noreferrer"
              >
                patreon.com/podofthunder
              </a>
              .
            </p>
            <details className="group mt-2">
              <summary className="cursor-pointer list-none text-xs text-purple-400">
                <span aria-hidden className="inline-block w-3">
                  <span className="group-open:hidden">▸</span>
                  <span className="hidden group-open:inline">▾</span>
                </span>
                Legal &amp; privacy
              </summary>
              <div className="mt-2 flex flex-col gap-2 text-xs text-purple-400">
              <p>
                PoT Against Humanity is an unofficial, noncommercial project. It is not
                affiliated with or endorsed by Cards Against Humanity LLC or any of the real
                people, living or dead, that the virtual players are named after. All of the
                content of the white cards is the intellectual property of{" "}
                <a
                  className="underline"
                  href="https://www.podofthunder.com"
                  target="_blank"
                  rel="noreferrer"
                >
                  Pod of Thunder
                </a>
                . All trademarks belong to their owners. Contains adult humor; 18+ suggested.
              </p>
              <p>
                The game concept is based on Cards Against Humanity, used under a{" "}
                <a
                  className="underline"
                  href="https://creativecommons.org/licenses/by-nc-sa/2.0/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Creative Commons BY-NC-SA 2.0 license
                </a>
                . The built-in card decks are shared under the same license.
              </p>
              <p>
                The code is a fork of MassiveDecks by Reread Games, licensed under the GNU
                Affero General Public License v3. Source code:{" "}
                <a
                  className="underline"
                  href="https://github.com/ccomarato/potagainsthumanity"
                  target="_blank"
                  rel="noreferrer"
                >
                  github.com/ccomarato/potagainsthumanity
                </a>
                .
              </p>
              <p>
                Privacy: there are no accounts. Basic usage analytics count visits and games
                using a daily-salted hash of your IP address and browser — your raw IP address
                is never stored — plus approximate country. Chat messages are not stored except
                for a snapshot that may be taken if a player is reported. Your display name, custom
                cards, and chat are visible to the other players in your game.
              </p>
              <p>© Webswerve.</p>
              </div>
            </details>
          </div>
        </section>
      ) : null}

      {showTutorial ? (
        <Tutorial
          onClose={() => setShowTutorial(false)}
          onCreate={() => {
            setShowTutorial(false);
            setActiveTab("new");
          }}
          onJoin={() => {
            setShowTutorial(false);
            setActiveTab("join");
          }}
        />
      ) : null}

      <footer className="text-center text-xs text-purple-400">
        {version === null ? (
          <p>Checking server version…</p>
        ) : version ? (
          <p>
            Server version <span className="font-mono">{version}</span>
          </p>
        ) : (
          <p>Could not reach the game server.</p>
        )}
      </footer>
    </div>
  );
}
