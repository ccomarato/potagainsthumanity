import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildConfigurePatch, draftFromConfig } from "../config";
import { useGameSocket, type ChatMessage } from "../useGameSocket";
import { playSound, setSoundsMuted } from "../sound";
import { useServerNow } from "../serverTime";
import { CallCardView, slotCount } from "./CallCard";
import { ConfigTabs } from "./ConfigTabs";
import { ErrorBanner, useGameMessage } from "./GameMessage";
import { Hint, InfoTip, hintSeen, type HintId } from "./Onboarding";
import { StageTimer } from "./StageTimer";
import type { Session } from "./StartScreen";
import type {
  ActiveGame,
  CallCard,
  CallPart,
  PublicGame,
  ResponseCard,
  Slot,
  Sync,
  UserId,
} from "../types";

/** Read the uid claim out of the JWT (no verification — display only). */
function decodeUid(token: string): string | null {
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

function statusPill(status: string): string {
  switch (status) {
    case "connected":
      return "bg-green-500/20 text-green-300 border-green-500/40";
    case "connecting":
    case "reconnecting":
      return "bg-yellow-500/20 text-yellow-300 border-yellow-500/40";
    default:
      return "bg-gray-500/20 text-gray-300 border-gray-500/40";
  }
}


/** Small robot mark shown on virtual (computer) players' tiles. */
function RobotIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mt-0.5 h-3.5 w-3.5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      role="img"
      aria-label="Virtual player"
    >
      <title>Virtual player</title>
      <path d="M12 3v3" />
      <circle cx="12" cy="2.5" r="1" fill="currentColor" stroke="none" />
      <rect x="4" y="7" width="16" height="12" rx="3" />
      <circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <path d="M9.5 16h5" />
    </svg>
  );
}

// Listed in the same order as the Rules settings and the About
// section: Retard in Boy's Room first, Head Hobo's Pick last.
const HOUSE_RULE_NAMES: { [key: string]: string } = {
  rando: "Retard in Boy's Room",
  noHobo: "#NoHobo",
  czarChoices: "Chris Brown Rule",
  reboot: "The Crackdown",
  packingHeat: "Packing a Blackjack",
  neverHaveIEver: "Bushwick",
  happyEnding: "Happy Ending",
  winnersPick: "Head Hobo's Pick",
};
const HOUSE_RULE_ORDER = Object.keys(HOUSE_RULE_NAMES);

/** The slots of a call, in slot order. */
function callSlots(call: CallCard): Slot[] {
  const slots: Slot[] = [];
  for (const line of call.parts) {
    for (const part of line) {
      if (typeof part === "object" && !("text" in part)) {
        slots.push(part);
      }
    }
  }
  return slots;
}

/** The plain text of a response card, with styling stripped. */
function plainCardText(text: ResponseCard["text"]): string {
  return typeof text === "string"
    ? text
    : text.map((segment) => (typeof segment === "string" ? segment : segment.text)).join("");
}

/** Render a response card's text, honoring styled segments. */
function renderCardText(text: ResponseCard["text"]) {
  if (typeof text === "string") return text;
  return text.map((segment, index) =>
    typeof segment === "string" ? (
      <span key={index}>{segment}</span>
    ) : segment.style === "Em" ? (
      <em key={index}>{segment.text}</em>
    ) : segment.style === "Strong" ? (
      <strong key={index}>{segment.text}</strong>
    ) : (
      <span key={index}>{segment.text}</span>
    ),
  );
}

/** Minor words that stay lowercase in a title (unless first/last). */
const TITLE_MINOR = new Set([
  "a", "an", "the", "and", "but", "or", "nor", "for", "so", "yet",
  "at", "by", "in", "into", "of", "off", "on", "onto", "per", "to",
  "up", "via", "with", "as",
]);

/** Title-case: capitalize main words, minor words stay lowercase. */
function titleCase(text: string): string {
  const words = text.split(/(\s+)/);
  const wordIndices = words
    .map((w, i) => (/\S/.test(w) ? i : -1))
    .filter((i) => i >= 0);
  return words
    .map((word, i) => {
      if (!/\S/.test(word)) return word;
      const bare = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      const isEdge = i === wordIndices[0] || i === wordIndices[wordIndices.length - 1];
      if (!isEdge && TITLE_MINOR.has(bare.toLowerCase())) {
        return word.toLowerCase();
      }
      return word.replace(/\p{L}/u, (c) => c.toUpperCase());
    })
    .join("");
}

/** Apply a slot's transform and style to the response played into it. */
function applySlot(
  text: ResponseCard["text"],
  slot: Slot | undefined,
): ResponseCard["text"] {
  if (slot === undefined || (slot.transform === undefined && slot.style === undefined)) {
    return text;
  }
  const segments = typeof text === "string" ? [text] : text;
  const styled = (segment: string | { text: string; style?: "Em" | "Strong" }, value: string) =>
    slot.style !== undefined
      ? { text: value, style: slot.style }
      : typeof segment === "string"
        ? value
        : { ...segment, text: value };
  if (slot.transform === "UpperCase") {
    return segments.map((segment) =>
      styled(segment, (typeof segment === "string" ? segment : segment.text).toUpperCase()),
    );
  }
  if (slot.transform === "TitleCase") {
    // Title-case across the whole response, then re-segment.
    const whole = titleCase(
      segments.map((s) => (typeof s === "string" ? s : s.text)).join(""),
    );
    return slot.style !== undefined ? [{ text: whole, style: slot.style }] : whole;
  }
  if (slot.transform === "Capitalize") {
    // Uppercase the first character of the first segment.
    let done = false;
    return segments.map((segment) => {
      const value = typeof segment === "string" ? segment : segment.text;
      if (done || value.length === 0) return styled(segment, value);
      done = true;
      return styled(segment, value.charAt(0).toUpperCase() + value.slice(1));
    });
  }
  return segments.map((segment) =>
    styled(segment, typeof segment === "string" ? segment : segment.text),
  );
}

function sourceLabel(card: ResponseCard): string {
  const source = card.source as { source?: unknown; id?: unknown };
  if (source.source === "Custom") return "Wildcard";
  if (source.id === "pah-season1-en") return "PoT Season 1";
  if (source.id === "pah-season2-en") return "PoT Season 2";
  if (source.id === "pah-season3-en") return "PoT Season 3";
  return typeof source.id === "string" ? source.id : "Deck card";
}

function isCustomCard(card: ResponseCard | CallCard): boolean {
  return (card.source as { source?: unknown }).source === "Custom";
}

function parseCustomCall(text: string): CallPart[][] {
  const pieces = text.split(/_{2,}|_/);
  const parts: CallPart[] = [];
  pieces.forEach((piece, index) => {
    if (piece) parts.push(piece);
    if (index < pieces.length - 1) parts.push({ index });
  });
  if (!parts.some((part) => typeof part === "object" && !("text" in part))) {
    if (parts.length > 0 && typeof parts[parts.length - 1] === "string") {
      parts[parts.length - 1] = `${parts[parts.length - 1]} `;
    }
    parts.push({ index: 0 });
  }
  return [parts];
}

export function GameScreen({
  session,
  onLeave,
}: {
  session: Session;
  onLeave: () => void;
}) {
  const { status, sync, syncReceivedAt, lastEvent, lastError, eventLog, chatMessages, mentionAlert, dismissMentionAlert, reportReceivedCount, resync, send, disconnect } =
    useGameSocket(session.gameCode, session.token);
  const serverNow = useServerNow(sync, syncReceivedAt);
  const myUid = decodeUid(session.token);
  // A resumed owner rejoins through the join form, so trust the
  // server's owner id over how this session was entered.
  const isOwner =
    sync && myUid ? sync.state.owner === myUid : session.isOwner;
  const [showSettings, setShowSettings] = useState<boolean | null>(null);
  const [showHeaderPanel, setShowHeaderPanel] = useState<boolean | null>(null);
  const { confirm, showCopyable } = useGameMessage();
  const [muted, setMuted] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const inviteUrl = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(session.gameCode)}`;
  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      await showCopyable("Copy this invite link:", inviteUrl);
    }
  };
  const scoreLimit = sync?.state.config.rules.scoreLimit ?? null;
  const previousScoreLimit = useRef<number | null | undefined>(undefined);
  const [scoreLimitNotice, setScoreLimitNotice] = useState<string | null>(null);

  // Tell every player when the cards needed to win changes mid-game.
  useEffect(() => {
    if (!sync) return;
    if (
      previousScoreLimit.current !== undefined &&
      previousScoreLimit.current !== scoreLimit
    ) {
      setScoreLimitNotice(
        scoreLimit === null
          ? "Boner Points to win changed: no limit — the game goes on."
          : `Boner Points to win changed to ${scoreLimit}.`,
      );
    }
    previousScoreLimit.current = scoreLimit;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoreLimit]);

  // Flash the notice for a few seconds, then it goes away. Its
  // own effect so unrelated sync updates can't cancel the timer
  // and leave it stuck on screen.
  useEffect(() => {
    if (!scoreLimitNotice) return;
    const timer = window.setTimeout(() => setScoreLimitNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [scoreLimitNotice]);

  // Surface each new Bushwick at the top of the screen so nobody
  // has to scroll down to the Bushwicked panel to see who did it.
  const discards = sync?.discards ?? [];
  const seenDiscards = useRef<number | null>(null);
  const [bushwickNotice, setBushwickNotice] = useState<string | null>(null);
  useEffect(() => {
    if (seenDiscards.current === null) {
      seenDiscards.current = discards.length;
      return;
    }
    if (discards.length <= seenDiscards.current) {
      seenDiscards.current = discards.length;
      return;
    }
    seenDiscards.current = discards.length;
    const latest = discards[discards.length - 1];
    if (!latest || latest.player === myUid) return;
    const name = sync?.state.users[latest.player]?.name ?? latest.player;
    const text = plainCardText(latest.card.text);
    setBushwickNotice(
      text ? `${name} Bushwicked: “${text}”` : `${name} Bushwicked a card.`,
    );
    const timer = window.setTimeout(() => setBushwickNotice(null), 12000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discards.length]);

  // Every new game session starts with sound on, whatever the last
  // session's toggle was set to.
  useEffect(() => {
    setSoundsMuted(false);
  }, []);

  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    setSoundsMuted(next);
  };

  // Flip the game's public/private listing (owner only). The server has
  // no "public" field on create, so visibility is a config change: an
  // RFC 6902 patch against the censored config with a version test.
  const makePublicDone = useRef(false);
  const makePublicAttempts = useRef(0);
  const setVisibility = (makePublic: boolean) => {
    if (!sync || status !== "connected") return;
    const isPublic = sync.state.config.public === true;
    if (makePublic === isPublic) return;
    makePublicDone.current = true;
    send({
      action: "Configure",
      change: [
        { op: "test", path: "/version", value: sync.state.config.version },
        makePublic
          ? { op: "add", path: "/public", value: true }
          : { op: "replace", path: "/public", value: false },
      ],
    });
  };

  useEffect(() => {
    if (!session.makePublic || !session.isOwner || !sync) return;
    if (makePublicDone.current) return;
    if (sync.state.config.public === true) {
      makePublicDone.current = true;
      return;
    }
    if (makePublicAttempts.current >= 3) return;
    makePublicAttempts.current += 1;
    setVisibility(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync, session, send]);

  const handleLeave = async () => {
    const gameOver = Boolean(sync?.state.game?.winner);
    if (
      !gameOver &&
      !(await confirm(
        "Leave this game? You can rejoin with the same code and name to resume as your player.",
        "Leave",
      ))
    ) {
      return;
    }
    disconnect();
    onLeave();
  };

  const headerMe = myUid ? sync?.state.users[myUid] : undefined;
  const headerMyPlayer = myUid ? sync?.state.game?.players[myUid] : undefined;
  const headerPrivileged = headerMe?.privilege === "Privileged";

  // A game that ended with nobody scoring just goes home.
  const nobodyWon =
    sync?.state.game?.winner !== undefined &&
    sync.state.game.winner.length === 0;
  useEffect(() => {
    if (nobodyWon) {
      disconnect();
      onLeave();
    }
  }, [nobodyWon, disconnect, onLeave]);
  // Settings show by default only in the lobby, before a game
  // starts — not on the final page after a winner.
  const effectiveShowSettings = showSettings ?? !sync?.state.game;
  // The code/buttons panel hides behind the cog during a game;
  // it starts open in the lobby so the invite link is handy.
  const headerPanelOpen = showHeaderPanel ?? !sync?.state.game;

  // Contextual first-game hints: one at a time, each shown once
  // ever (dismissal remembered in localStorage).
  const hintRound = sync?.state.game?.round;
  const hintNoHobo =
    sync?.state.game?.rules.houseRules.noHobo !== undefined;
  const hintIsCzar = Boolean(
    !hintNoHobo && myUid && hintRound?.czar === myUid,
  );
  const hintCanPlay = Boolean(
    hintRound?.stage === "Playing" &&
      myUid &&
      hintRound.players.includes(myUid) &&
      !hintIsCzar &&
      !hintRound.played.includes(myUid) &&
      headerMe?.role === "Player",
  );
  const hintBushwick = Boolean(
    hintCanPlay &&
      (sync?.state.game?.rules.houseRules.neverHaveIEver ??
        sync?.state.config.rules.houseRules.neverHaveIEver),
  );
  const virtualSpoke = chatMessages.some(
    (message) => sync?.state.users[message.user]?.control === "Computer",
  );
  const activeHint: HintId | null =
    hintIsCzar && hintRound && !hintSeen("headHobo")
      ? "headHobo"
      : hintCanPlay && !hintSeen("submit")
        ? "submit"
        : hintRound?.stage === "Judging" && !hintSeen("judging")
          ? "judging"
          : hintBushwick && !hintSeen("bushwick")
            ? "bushwick"
            : virtualSpoke && !hintSeen("virtual")
              ? "virtual"
              : null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-3 py-3 sm:px-4 sm:py-4">
      {mentionAlert ? (
        <div
          role="alert"
          className="sticky top-2 z-20 flex items-start gap-3 rounded-2xl border-2 border-yellow-300 bg-[#290062] p-3 shadow-xl"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-sm font-black text-white">
            @
          </span>
          <p className="min-w-0 flex-1 text-sm text-purple-50">
            <strong className="text-yellow-300">{mentionAlert.name}</strong>{" "}
            mentioned you:{" "}
            <span className="break-words">{mentionAlert.text}</span>
          </p>
          <button
            type="button"
            onClick={() => {
              dismissMentionAlert();
              document
                .getElementById("game-chat")
                ?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
            className="shrink-0 rounded-lg bg-yellow-300 px-3 py-1.5 text-sm font-black text-[#290062]"
          >
            View
          </button>
          <button
            type="button"
            aria-label="Dismiss mention alert"
            onClick={dismissMentionAlert}
            className="shrink-0 rounded-lg border border-purple-500 px-2.5 py-1.5 text-sm font-black text-purple-100"
          >
            ×
          </button>
        </div>
      ) : null}
      <header className="relative flex flex-col gap-2 rounded-2xl bg-[#290062]/85 px-3 py-2.5 shadow-lg backdrop-blur">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-xl font-black leading-tight text-white">
              {sync ? sync.state.config.name : "Game"}
            </h1>
            {sync ? (
              <p className="text-xs font-black text-yellow-300">
                {scoreLimit === null
                  ? "No card limit — the game goes on"
                  : `First to ${scoreLimit} Boner Point${scoreLimit === 1 ? "" : "s"} wins`}
              </p>
            ) : null}
          </div>
          <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-bold ${statusPill(status)}`}>
            {status === "connected"
              ? "● Live"
              : status === "connecting"
                ? "○ Connecting…"
                : status === "reconnecting"
                  ? "○ Reconnecting…"
                  : "○ Disconnected"}
          </span>
          <button
            type="button"
            aria-expanded={headerPanelOpen}
            aria-label={headerPanelOpen ? "Hide game menu" : "Show game menu"}
            title="Game menu"
            onClick={() => setShowHeaderPanel(!headerPanelOpen)}
            className="shrink-0 rounded-full border border-purple-500 px-2.5 py-1 text-base leading-none text-purple-100 hover:bg-purple-800"
          >
            ⚙
          </button>
        </div>
        {headerPanelOpen ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-sm text-purple-200">
            Code: <span className="font-black text-yellow-300">{session.gameCode}</span>
            {" · "}You: {session.displayName}
            {isOwner ? " (owner)" : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              title="Copy a link players can use to join this game"
              onClick={copyInvite}
              className="rounded-lg border border-yellow-300/70 px-2.5 py-1 text-xs font-black text-yellow-200 hover:bg-yellow-300 hover:text-purple-950"
            >
              {inviteCopied ? "Invite link copied!" : "Copy invite link"}
            </button>
            <button
              type="button"
              aria-pressed={muted}
              title={muted ? "Unmute sound effects" : "Mute sound effects"}
              onClick={toggleMuted}
              className="rounded-lg border border-purple-500 px-2.5 py-1 text-xs font-bold text-purple-100 hover:bg-purple-800"
            >
              {muted ? "🔇 Muted" : "🔊 Sound"}
            </button>
            <button
              type="button"
              aria-expanded={effectiveShowSettings}
              aria-controls="game-settings"
              onClick={() => {
                const next = !effectiveShowSettings;
                setShowSettings(next);
                if (next) {
                  window.setTimeout(() => {
                    document
                      .getElementById("game-settings")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }, 50);
                }
              }}
              className="rounded-lg border border-purple-500 px-2.5 py-1 text-xs font-bold text-purple-100 hover:bg-purple-800"
            >
              {effectiveShowSettings ? "Hide game settings" : "Game settings"}
            </button>
            {headerMe ? (
              <>
            {headerMyPlayer ? (
              <button
                type="button"
                onClick={async () => {
                  const nextPresence = headerMyPlayer.presence === "Away" ? "Active" : "Away";
                  if (
                    nextPresence === "Away" &&
                    !(await confirm(
                      "Mark yourself away? The game will continue without you this round.",
                      "Mark away",
                    ))
                  ) {
                    return;
                  }
                  send({ action: "SetPresence", presence: nextPresence });
                }}
                className="rounded-lg border border-purple-500 px-2.5 py-1 text-xs font-bold text-purple-100 hover:bg-purple-800"
              >
                {headerMyPlayer.presence === "Away" ? "I'm back" : "Mark me away"}
              </button>
            ) : null}
            <button
              type="button"
              disabled={Boolean(sync?.state.config.audienceMode && !headerPrivileged)}
              onClick={async () => {
                const nextRole = headerMe.role === "Player" ? "Spectator" : "Player";
                if (
                  nextRole === "Spectator" &&
                  sync?.state.game &&
                  !(await confirm(
                    "Spectate instead? You will leave the current game and lose your hand and score.",
                    "Spectate",
                  ))
                ) {
                  return;
                }
                send({ action: "SetUserRole", role: nextRole });
              }}
              className="rounded-lg border border-purple-500 px-2.5 py-1 text-xs font-bold text-purple-100 hover:bg-purple-800 disabled:opacity-50"
            >
              {headerMe.role === "Player" ? "Spectate" : "Join as player"}
            </button>
            <button
              type="button"
              onClick={handleLeave}
              className="rounded-lg border border-red-400/60 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-red-950"
            >
              Leave game
            </button>
            {headerPrivileged ? (
              <button
                type="button"
                onClick={async () => {
                  // Once the game is over, End game just leaves.
                  if (sync?.state.game?.winner) {
                    handleLeave();
                    return;
                  }
                  const noGameYet = !sync?.state.game;
                  if (
                    await confirm(
                      noGameYet
                        ? "End this game before it starts? The lobby will close."
                        : "End the game now? The current score leader will be declared the winner.",
                      "End game",
                    )
                  ) {
                    send({ action: "EndGame" });
                    // No game in progress means no final page to
                    // land on — ending the lobby goes home.
                    // (A started game where nobody scored already
                    // goes home via the nobodyWon effect.)
                    if (noGameYet) {
                      disconnect();
                      onLeave();
                    }
                  }
                }}
                className="rounded-lg border border-red-400/60 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-red-950"
              >
                End game
              </button>
            ) : null}
              </>
            ) : (
              <button
                type="button"
                onClick={handleLeave}
                className="rounded-lg border border-red-400/60 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-red-950"
              >
                Leave game
              </button>
            )}
          </div>
        </div>
        ) : null}
      </header>


      {scoreLimitNotice ? (
        <div role="status" className="rounded-2xl border border-yellow-300/60 bg-yellow-300 px-4 py-3 text-center text-sm font-black text-purple-950 shadow-lg">
          {scoreLimitNotice}
        </div>
      ) : null}

      {bushwickNotice ? (
        <div role="status" className="flex items-center gap-2 rounded-2xl border border-purple-300/50 bg-purple-900/90 px-4 py-2.5 text-sm font-bold text-purple-50 shadow-lg">
          <span className="min-w-0 flex-1">{bushwickNotice}</span>
          <button
            type="button"
            aria-label="Dismiss Bushwick notice"
            onClick={() => setBushwickNotice(null)}
            className="shrink-0 rounded-full px-2 py-0.5 font-black text-purple-300 hover:bg-purple-800"
          >
            ×
          </button>
        </div>
      ) : null}

      {lastError && !lastError.includes("TestError") ? (
        <ErrorBanner messages={[lastError]} className="rounded-2xl shadow-lg" />
      ) : null}

      {status !== "connected" && !sync ? (
        <div className="rounded-2xl bg-purple-900/70 p-5 text-sm text-purple-100 shadow-lg">
          {status === "connecting"
            ? "Opening the WebSocket and authenticating…"
            : status === "reconnecting"
              ? "Connection dropped — reconnecting…"
              : "Not connected."}
        </div>
      ) : null}

      {activeHint ? <Hint key={activeHint} id={activeHint} /> : null}

      {sync ? (
        <SyncView
          sync={sync}
          serverNow={serverNow}
          myUid={myUid}
          isOwner={isOwner}
          gameCode={session.gameCode}
          showSettings={effectiveShowSettings}
          onHideSettings={() => setShowSettings(false)}
          copyInvite={copyInvite}
          inviteCopied={inviteCopied}
          send={send}
          lastError={lastError}
          reportReceivedCount={reportReceivedCount}
          onEndGame={handleLeave}
        />
      ) : null}

      {sync ? (
        <ChatPanel messages={chatMessages} myUid={myUid} users={sync.state.users} send={send} />
      ) : null}

        {(sync?.discards?.length ?? 0) > 0 && !sync?.state.game?.winner ? (
          <details
            className="group scroll-mt-4 rounded-2xl bg-purple-950/60 p-4 text-sm text-purple-200"
            onToggle={(e) => {
              if (e.currentTarget.open) {
                const panel = e.currentTarget;
                window.requestAnimationFrame(() => {
                  panel.scrollIntoView({ behavior: "smooth", block: "start" });
                });
              }
            }}
          >
            <summary className="cursor-pointer list-none font-black text-purple-100 [&::-webkit-details-marker]:hidden">
              <span aria-hidden className="inline-block w-3 text-yellow-300"><span className="group-open:hidden">▸</span><span className="hidden group-open:inline">▾</span></span> Bushwicked cards ({sync?.discards?.length ?? 0})
              {sync?.discards?.length ? (
                <span className="font-bold text-yellow-300">
                  {" "}— latest: {sync.state.users[sync.discards[sync.discards.length - 1].player]?.name ?? sync.discards[sync.discards.length - 1].player}
                </span>
              ) : null}
            </summary>
            <div className="mt-2 flex snap-x items-start gap-2 overflow-x-auto overflow-y-hidden pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-3">
              {[...(sync?.discards ?? [])].reverse().map((discard, index) => (
                <article
                  key={`${discard.card.id}-${index}`}
                  className="w-[calc((100%-0.5rem)/2)] min-w-0 shrink-0 snap-start rounded-3xl bg-purple-900/60 p-2 shadow-xl sm:w-[calc((100%-0.75rem)/2)] sm:p-3"
                >
                  <ResponseCardView card={discard.card} disabled compact />
                  <p className="mt-3 font-black text-white">
                    {sync?.state.users[discard.player]?.name ?? discard.player}
                  </p>
                </article>
              ))}
            </div>
          </details>
        ) : null}


        {(sync?.state.game?.history ?? []).length > 0 ? (
          <details className="group rounded-2xl bg-purple-950/60 p-4 text-sm text-purple-200">
            <summary className="cursor-pointer list-none font-black text-purple-100 [&::-webkit-details-marker]:hidden">
              <span aria-hidden className="inline-block w-3 text-yellow-300"><span className="group-open:hidden">▸</span><span className="hidden group-open:inline">▾</span></span> Round history ({(sync?.state.game?.history ?? []).length})
            </summary>
            <ul className="mt-3 flex flex-col gap-2">
              {(sync?.state.game?.history ?? []).map((past) => (
                <li key={past.id} className="rounded-xl bg-purple-900/60 px-3 py-2">
                  Round {Number(past.id) + 1} —{" "}
                  {past.winner ? (
                    <>
                      won by <strong className="text-yellow-300">{(sync?.state.users[past.winner]?.name ?? past.winner)}</strong>
                    </>
                  ) : (
                    <strong className="text-yellow-300">tie, no Boner Point</strong>
                  )}
                </li>
              ))}
            </ul>
          </details>
        ) : null}

      {isOwner ? (
        <details className="group rounded-2xl bg-purple-950/60 p-4 text-xs text-purple-300">
          <summary className="cursor-pointer list-none font-bold text-purple-200 [&::-webkit-details-marker]:hidden"><span aria-hidden className="inline-block w-3 text-yellow-300"><span className="group-open:hidden">▸</span><span className="hidden group-open:inline">▾</span></span> Connection details</summary>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span>
              Last event: <span className="font-mono text-purple-100">{lastEvent ?? "none yet"}</span>
            </span>
            <button
              type="button"
              onClick={resync}
              className="rounded-lg border border-purple-600 px-2.5 py-1 font-bold text-purple-100 hover:bg-purple-800"
            >
              Re-sync
            </button>
          </div>
          {eventLog.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {eventLog.map((name, i) => (
                <li key={`${name}-${i}`} className="rounded-full bg-purple-900 px-2 py-0.5 font-mono text-purple-100">
                  {name}
                </li>
              ))}
            </ul>
          ) : null}
        </details>
      ) : null}
    </div>
  );
}

function ChatPanel({
  messages,
  myUid,
  users,
  send,
}: {
  messages: ChatMessage[];
  myUid: string | null;
  users: PublicGame["users"];
  send: (action: Record<string, unknown>) => void;
}) {
  const [draft, setDraft] = useState("");
  const [caret, setCaret] = useState(0);
  const [highlighted, setHighlighted] = useState(0);
  const [picked, setPicked] = useState<{ user: string; name: string }[]>([]);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [chatVisible, setChatVisible] = useState(true);
  const [unread, setUnread] = useState(0);
  const seenCount = useRef(0);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setChatVisible(Boolean(entry?.isIntersecting)),
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (chatVisible) {
      seenCount.current = messages.length;
      setUnread(0);
    } else {
      setUnread(
        messages
          .slice(seenCount.current)
          .filter((message) => message.user !== myUid).length,
      );
    }
  }, [messages, chatVisible, myUid]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  // Typing @ surfaces everyone else in the game; keep typing to filter.
  const mentionMatch = /(?:^|\s)@([^\s@]*)$/.exec(draft.slice(0, caret));
  const mentionQuery = mentionMatch?.[1]?.toLowerCase();
  const candidates =
    mentionQuery === undefined
      ? []
      : Object.entries(users)
          .filter(
            ([id, user]) =>
              id !== myUid &&
              user.presence === "Joined" &&
              user.name.toLowerCase().includes(mentionQuery),
          )
          .sort(([, a], [, b]) => a.name.localeCompare(b.name))
          .slice(0, 8);
  const pickerOpen = mentionQuery !== undefined && candidates.length > 0;

  const pickMention = (id: string, name: string) => {
    if (!mentionMatch) return;
    const at = caret - mentionMatch[0].length + (mentionMatch[0].startsWith("@") ? 0 : 1);
    const next = `${draft.slice(0, at)}@${name} ${draft.slice(caret)}`;
    setDraft(next);
    setPicked((current) =>
      current.some((mention) => mention.user === id)
        ? current
        : [...current, { user: id, name }],
    );
    const nextCaret = at + name.length + 2;
    setCaret(nextCaret);
    setHighlighted(0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  };

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    // Only alert players whose @name is still in the message.
    const mentions = picked
      .filter((mention) => text.includes(`@${mention.name}`))
      .map((mention) => mention.user);
    send({ action: "SendChat", text, ...(mentions.length > 0 ? { mentions } : {}) });
    setDraft("");
    setCaret(0);
    setPicked([]);
  };

  const renderText = (message: ChatMessage) => {
    const names = [...message.mentions]
      .sort((a, b) => b.name.length - a.name.length)
      .map((mention) => mention.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const renderMentions = (text: string, keyPrefix: string) => {
      if (names.length === 0) return text;
      const parts = text.split(new RegExp(`(@(?:${names.join("|")}))`, "g"));
      return parts.map((part, index) =>
        part.startsWith("@") &&
        message.mentions.some((mention) => part === `@${mention.name}`) ? (
          <span
            key={`${keyPrefix}-${index}`}
            className="rounded bg-yellow-300/25 px-0.5 font-black text-yellow-200"
          >
            {part}
          </span>
        ) : (
          <span key={`${keyPrefix}-${index}`}>{part}</span>
        ),
      );
    };
    // *...* renders italic (book titles in virtual lines).
    const segments = message.text.split(/(\*[^*]+\*)/g);
    if (segments.length === 1) return renderMentions(message.text, "m");
    return segments.map((segment, index) =>
      segment.startsWith("*") && segment.endsWith("*") && segment.length > 2 ? (
        <em key={index}>{renderMentions(segment.slice(1, -1), `i${index}`)}</em>
      ) : (
        <span key={index}>{renderMentions(segment, `s${index}`)}</span>
      ),
    );
  };


  return (
    <section
      ref={sectionRef}
      id="game-chat"
      aria-label="Game chat"
      className="rounded-2xl bg-[#1f0d4d]/85 p-4 shadow-lg backdrop-blur"
    >
      <h2 className="mb-2 text-sm font-black uppercase tracking-wide text-purple-200">
        Game chat
      </h2>
      <div ref={listRef} className="flex max-h-48 flex-col gap-1.5 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <p className="text-sm text-purple-300">No messages yet. Say something to the whole game.</p>
        ) : (
          messages.map((message, index) => {
            const mentionsMe =
              myUid !== null &&
              message.user !== myUid &&
              message.mentions.some((mention) => mention.user === myUid);
            return (
              <p
                key={`${message.receivedAt}-${index}`}
                className={
                  mentionsMe
                    ? "rounded-lg border border-yellow-300/60 bg-yellow-300/10 px-2 py-1 text-sm text-purple-50"
                    : "text-sm text-purple-50"
                }
              >
                <span className={message.user === myUid ? "font-black text-yellow-300" : "font-black text-purple-200"}>
                  {message.name}
                  {message.user === myUid ? " (you)" : ""}:
                </span>{" "}
                <span className="whitespace-pre-wrap break-words">{renderText(message)}</span>
              </p>
            );
          })
        )}
      </div>
      <div className="relative mt-3">
        {pickerOpen ? (
          <ul
            aria-label="Mention a player"
            className="absolute bottom-full left-0 z-10 mb-2 w-64 max-w-full overflow-hidden rounded-xl border border-purple-500 bg-[#290062] shadow-xl"
          >
            {candidates.map(([id, user], index) => (
              <li key={id}>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pickMention(id, user.name)}
                  className={
                    index === highlighted
                      ? "flex w-full items-center justify-between gap-2 bg-purple-700 px-3 py-2 text-left text-sm font-bold text-white"
                      : "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-bold text-purple-100 hover:bg-purple-800"
                  }
                >
                  <span className="min-w-0 truncate">@{user.name}</span>
                  <span className="shrink-0 text-xs font-semibold text-purple-300">
                    {user.control === "Computer"
                      ? "Virtual player"
                      : user.role === "Spectator"
                        ? "Spectator"
                        : "Player"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex gap-2">
          <input
            ref={inputRef}
            value={draft}
            maxLength={500}
            onChange={(event) => {
              setDraft(event.target.value);
              setCaret(event.target.selectionStart ?? event.target.value.length);
              setHighlighted(0);
            }}
            onSelect={(event) =>
              setCaret(event.currentTarget.selectionStart ?? draft.length)
            }
            onKeyDown={(event) => {
              if (pickerOpen && event.key === "ArrowDown") {
                event.preventDefault();
                setHighlighted((current) => (current + 1) % candidates.length);
              } else if (pickerOpen && event.key === "ArrowUp") {
                event.preventDefault();
                setHighlighted(
                  (current) => (current - 1 + candidates.length) % candidates.length,
                );
              } else if (
                pickerOpen &&
                (event.key === "Enter" || event.key === "Tab")
              ) {
                event.preventDefault();
                const candidate = candidates[highlighted] ?? candidates[0];
                if (candidate) pickMention(candidate[0], candidate[1].name);
              } else if (pickerOpen && event.key === "Escape") {
                setCaret(0);
              } else if (event.key === "Enter") {
                submit();
              }
            }}
            placeholder="Message everyone… (@ to mention)"
            aria-label="Message everyone"
            className="min-w-0 flex-1 rounded-lg border border-purple-600 bg-purple-950/70 px-3 py-2 text-sm text-white placeholder:text-purple-400 focus:border-yellow-300 focus:outline-none"
          />
          <button
            type="button"
            disabled={draft.trim().length === 0}
            onClick={submit}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-black text-white hover:bg-red-500 disabled:opacity-40"
          >
            Send
          </button>
        </div>
      </div>
      {unread > 0
        ? createPortal(
            <button
          type="button"
          onClick={() =>
            sectionRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "center",
            })
          }
          className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-full bg-yellow-300 px-4 py-2 text-sm font-black text-purple-950 shadow-xl hover:bg-yellow-200"
        >
              💬 {unread} new {unread === 1 ? "message" : "messages"} ↓
            </button>,
            document.body,
          )
        : null}
    </section>
  );
}

function PlayerStrip({
  state,
  game,
  myUid,
  canModerate,
  send,
  reportReceivedCount,
}: {
  state: PublicGame;
  game?: ActiveGame;
  myUid: string | null;
  canModerate: boolean;
  send: (action: Record<string, unknown>) => void;
  reportReceivedCount: number;
}) {
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>("Harassment");
  const [reportNote, setReportNote] = useState("");
  const [reportThanks, setReportThanks] = useState(false);
  const seenReportCount = useRef(reportReceivedCount);
  useEffect(() => {
    if (reportReceivedCount > seenReportCount.current) {
      seenReportCount.current = reportReceivedCount;
      setReportThanks(true);
      setReportOpen(false);
      setMenuFor(null);
      const timer = window.setTimeout(() => setReportThanks(false), 6000);
      return () => window.clearTimeout(timer);
    }
  }, [reportReceivedCount]);
  const { confirm } = useGameMessage();
  const longPressTimer = useRef<number | null>(null);
  const clearLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };
  const menuUser = menuFor ? state.users[menuFor] : undefined;
  const menuPlayer = menuFor ? game?.players[menuFor] : undefined;
  const round = game?.round;
  const submitted = new Set(round?.stage === "Playing" ? round.played : []);
  // Leaderboard order: most rounds won first, then alphabetical.
  const orderedIds = Object.keys(state.users).sort((a, b) => {
    const scoreDiff = (game?.players[b]?.score ?? 0) - (game?.players[a]?.score ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return (state.users[a]?.name ?? "").localeCompare(state.users[b]?.name ?? "", undefined, {
      sensitivity: "base",
    });
  });

  return (
    <section aria-label="Players and scores" className="rounded-2xl bg-[#1f0d4d]/85 p-2 shadow-lg backdrop-blur">
      <div className="flex gap-2 overflow-x-auto px-0.5 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {orderedIds.map((id) => {
          const user = state.users[id];
          if (!user) return null;
          const player = game?.players[id];
          const noHobo = game?.rules.houseRules.noHobo !== undefined;
          const isCzar = !noHobo && round?.czar === id;
          const isWinner = game?.winner?.includes(id);
          const dimmed = user.presence === "Left" || user.connection === "Disconnected" || player?.presence === "Away";
          const moderatable =
            canModerate && id !== myUid && user.control === "Human" && user.presence === "Joined";
          // Anyone may report a human player; virtuals cannot be reported.
          const reportable =
            id !== myUid && user.control === "Human" && user.presence === "Joined";
          const hasMenu = moderatable || reportable;
          return (
            <div
              key={id}
              onClick={
                hasMenu
                  ? () => {
                      setReportOpen(false);
                      setMenuFor(menuFor === id ? null : id);
                    }
                  : undefined
              }
              onContextMenu={
                hasMenu
                  ? (event) => {
                      event.preventDefault();
                      setMenuFor(id);
                    }
                  : undefined
              }
              onPointerDown={
                hasMenu
                  ? () => {
                      clearLongPress();
                      longPressTimer.current = window.setTimeout(() => setMenuFor(id), 500);
                    }
                  : undefined
              }
              onPointerUp={hasMenu ? clearLongPress : undefined}
              onPointerLeave={hasMenu ? clearLongPress : undefined}
              onPointerCancel={hasMenu ? clearLongPress : undefined}
              title={hasMenu ? "Tap for player options" : undefined}
              className={`relative flex w-max min-w-24 max-w-40 shrink-0 select-none flex-col rounded-xl px-2.5 py-1.5 text-center ${
                isWinner
                  ? "bg-yellow-300 text-purple-950 ring-4 ring-yellow-100"
                  : isCzar
                    ? "bg-yellow-300/20 ring-2 ring-yellow-300"
                    : "bg-purple-950/60"
              } ${dimmed ? "opacity-55" : ""}`}
            >
              <div className="flex items-start gap-1.5">
                {user.control === "Computer" ? <RobotIcon /> : null}
                <p className="min-w-0 flex-1 whitespace-normal break-words text-sm font-black leading-tight [overflow-wrap:anywhere]" title={user.name}>
                  {user.name}
                  {id === myUid ? " (you)" : ""}
                </p>
                {player ? (
                  <span className="min-w-6 shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-black text-white shadow">
                    {player.score}
                  </span>
                ) : null}
              </div>
              <p className={`mt-auto whitespace-nowrap pt-0.5 text-[10px] leading-tight font-bold ${isWinner ? "text-purple-800" : "text-purple-300"}`}>
                {isWinner
                  ? "Winner"
                  : isCzar
                    ? "★ Head Hobo"
                    : submitted.has(id)
                      ? "✓ Played"
                      : user.role === "Spectator"
                        ? "Spectating"
                        : player?.presence === "Away"
                          ? "Away"
                          : user.connection === "Disconnected"
                            ? "Offline"
                            : id === state.owner
                              ? "Owner"
                              : user.control === "Computer"
                                ? "Virtual player"
                                : "Player"}
              </p>
              {player && player.likes > 0 ? (
                <p className={`text-[10px] ${isWinner ? "text-purple-800" : "text-pink-300"}`}>♥ {player.likes}</p>
              ) : null}
            </div>
          );
        })}
      </div>
      {reportThanks ? (
        <p role="status" className="mt-3 rounded-xl bg-purple-950/80 px-3 py-2 text-sm font-bold text-purple-100">
          Thanks — we&apos;ll take a look.
        </p>
      ) : null}
      {menuFor && menuUser ? (
        <div className="mt-3 rounded-xl bg-purple-950/80 p-3">
          <p className="mb-2 text-sm font-black text-white">{menuUser.name}</p>
          {reportOpen ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-bold text-purple-200">
                Report {menuUser.name} for:
              </p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Report reason">
                {["Harassment", "Hate speech", "Spam"].map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    role="radio"
                    aria-checked={reportReason === reason}
                    onClick={() => setReportReason(reason)}
                    className={`rounded-lg px-3 py-2 text-sm font-black ${
                      reportReason === reason
                        ? "bg-yellow-300 text-purple-950"
                        : "border border-purple-500 text-purple-100 hover:bg-purple-800"
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <input
                value={reportNote}
                onChange={(event) => setReportNote(event.target.value)}
                maxLength={500}
                placeholder="Optional note"
                aria-label="Optional report note"
                className="w-full rounded-xl border border-purple-600 bg-purple-950/70 px-3 py-2 text-sm font-bold text-white placeholder:text-purple-400 focus:border-yellow-300 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    send({
                      action: "ReportPlayer",
                      user: menuFor,
                      reason: reportReason,
                      ...(reportNote.trim() ? { note: reportNote.trim() } : {}),
                    });
                    setReportNote("");
                  }}
                  className="rounded-lg bg-red-600 px-3 py-2 text-sm font-black text-white hover:bg-red-500"
                >
                  Send report
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="rounded-lg border border-purple-500 px-3 py-2 text-sm font-bold text-purple-100 hover:bg-purple-800"
                >
                  Back
                </button>
              </div>
              <p className="text-xs text-purple-400">
                Reports are silent — {menuUser.name} won&apos;t be told.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="rounded-lg border border-red-400/60 px-3 py-2 text-sm font-black text-red-200 hover:bg-red-950"
              >
                Report player
              </button>
              {canModerate ? (
                <button
                  type="button"
                  onClick={async () => {
                    if (await confirm(`Remove ${menuUser.name} from the game?`, "Remove")) {
                      send({ action: "Kick", user: menuFor });
                      setMenuFor(null);
                    }
                  }}
                  className="rounded-lg bg-red-600 px-3 py-2 text-sm font-black text-white hover:bg-red-500"
                >
                  Remove from game
                </button>
              ) : null}
              {canModerate && game && menuPlayer && menuPlayer.presence !== "Away" ? (
                <button
                  type="button"
                  onClick={() => {
                    send({ action: "SetPlayerAway", player: menuFor });
                    setMenuFor(null);
                  }}
                  className="rounded-lg border border-purple-500 px-3 py-2 text-sm font-black text-purple-100 hover:bg-purple-800"
                >
                  Mark as away
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setMenuFor(null)}
                className="rounded-lg border border-purple-500 px-3 py-2 text-sm font-bold text-purple-100 hover:bg-purple-800"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function ReadOnlySettings({ state }: { state: PublicGame }) {
  const houseRules = Object.entries(state.config.rules.houseRules)
    .filter(([, value]) => value !== undefined && value !== null && value !== false)
    .map(([key]) => key)
    .sort((a, b) => HOUSE_RULE_ORDER.indexOf(a) - HOUSE_RULE_ORDER.indexOf(b))
    .map((key) => HOUSE_RULE_NAMES[key] ?? key);

  return (
    <section className="rounded-2xl bg-purple-900/60 p-5 shadow-lg backdrop-blur">
      <h2 className="mb-3 text-lg font-black text-white">Game settings</h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-purple-300">Hand size</dt>
        <dd className="text-right font-bold text-white">{state.config.rules.handSize}</dd>
        <dt className="text-purple-300">Boner Points to win<InfoTip term="Boner Point" /></dt>
        <dd className="text-right font-bold text-white">{state.config.rules.scoreLimit ?? "none"}</dd>
        <dt className="text-purple-300">Time limits</dt>
        <dd className="text-right font-bold text-white">{state.config.rules.stages.timeLimitMode}</dd>
        <dt className="text-purple-300">Visibility</dt>
        <dd className="text-right font-bold text-white">
          {state.config.public ? "Public" : "Private"}
          {state.config.audienceMode ? " · audience mode" : ""}
        </dd>
      </dl>
      {houseRules.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {houseRules.map((rule) => (
            <li key={rule} className="rounded-full bg-purple-950/70 px-2 py-0.5 text-xs font-bold text-purple-100">
              {rule}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-purple-300">No house rules on.</p>
      )}
    </section>
  );
}

function ResponseCardView({
  card,
  selected = false,
  submitted = false,
  disabled = false,
  compact = false,
  onClick,
}: {
  card: ResponseCard;
  selected?: boolean;
  submitted?: boolean;
  disabled?: boolean;
  compact?: boolean;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className={`block break-words text-left font-black leading-snug text-purple-950 ${compact ? "min-h-16 text-sm" : "min-h-20 text-base"}`}>
        {plainCardText(card.text) ? renderCardText(card.text) : <span className="italic text-purple-500">Blank card — write your own</span>}
      </span>
      <span className="mt-3 flex flex-wrap items-start justify-between gap-x-2 gap-y-1 text-[10px] font-bold uppercase tracking-wide text-purple-500">
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="whitespace-nowrap">{sourceLabel(card)}</span>
          {card.episode !== undefined ? <span className="whitespace-nowrap font-bold italic">Episode {card.episode}</span> : null}
        </span>
        {submitted ? <span className="shrink-0 rounded-full bg-green-600 px-2 py-0.5 text-white">Played</span> : null}
        {selected ? <span className="shrink-0 rounded-full bg-yellow-300 px-2 py-0.5 text-purple-950">Selected</span> : null}
      </span>
    </>
  );
  const className = `block h-full w-full rounded-2xl bg-white shadow-xl transition ${compact ? "p-2.5" : "p-3"} ${
    selected ? "-translate-y-2 ring-4 ring-yellow-300" : ""
  } ${disabled ? "opacity-60" : ""}`;

  return onClick ? (
    <button type="button" disabled={disabled} onClick={onClick} className={`${className} text-left hover:-translate-y-1 disabled:hover:translate-y-0`}>
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  );
}

function SyncView({
  sync,
  serverNow,
  myUid,
  isOwner,
  gameCode,
  showSettings,
  onHideSettings,
  copyInvite,
  inviteCopied,
  send,
  lastError,
  reportReceivedCount,
  onEndGame,
}: {
  sync: Sync;
  serverNow: number | null;
  myUid: string | null;
  isOwner: boolean;
  gameCode: string;
  showSettings: boolean;
  onHideSettings: () => void;
  copyInvite: () => void;
  inviteCopied: boolean;
  send: (action: Record<string, unknown>) => void;
  lastError: string | null;
  reportReceivedCount: number;
  onEndGame: () => void;
}) {
  const state = sync.state;
  const { confirm } = useGameMessage();
  const game = state.game;
  const round = game?.round;
  const me = myUid ? state.users[myUid] : undefined;
  const privileged = me?.privilege === "Privileged";
  const playerEntries = Object.entries(state.users).filter(
    ([, user]) => user.role === "Player" && user.presence === "Joined",
  );
  const spectatorCount = Object.values(state.users).filter((user) => user.role === "Spectator").length;
  const nameOf = (id: UserId) => state.users[id]?.name ?? id;

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customText, setCustomText] = useState<Record<string, string>>({});
  const [discardMode, setDiscardMode] = useState(false);
  const [bushwickCard, setBushwickCard] = useState<ResponseCard | null>(null);
  const [wildcardText, setWildcardText] = useState("");
  const [writingWildcard, setWritingWildcard] = useState(false);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [customCallText, setCustomCallText] = useState("");
  const [writingCustomCall, setWritingCustomCall] = useState(false);
  const [startPending, setStartPending] = useState(false);
  const [showShortHandedPrompt, setShowShortHandedPrompt] = useState(false);
  const promptRef = useRef<HTMLDivElement | null>(null);
  const roundHeaderRef = useRef<HTMLDivElement | null>(null);
  const [pendingVirtualTarget, setPendingVirtualTarget] = useState<number | null>(null);
  // When a start prompt appears below the fold, scroll it into view.
  useEffect(() => {
    if (showShortHandedPrompt) {
      promptRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [showShortHandedPrompt]);

  const hand = useMemo(() => sync.hand ?? [], [sync.hand]);
  const handById = useMemo(() => new Map(hand.map((card) => [card.id, card])), [hand]);
  const submittedIds = sync.play ?? [];
  const submittedCards = submittedIds
    .map((id) => handById.get(id))
    .filter((card): card is ResponseCard => Boolean(card));
  const selectedCards = selectedIds
    .map((id) => handById.get(id))
    .filter((card): card is ResponseCard => Boolean(card));

  const call = round && "call" in round ? round.call : undefined;
  const slots = call ? slotCount(call) : 0;
  const noHobo = game?.rules.houseRules.noHobo !== undefined;
  const isCzar = Boolean(!noHobo && myUid && round?.czar === myUid);
  const inRound = Boolean(myUid && round?.players.includes(myUid));
  const hasSubmitted = Boolean(
    myUid && (submittedIds.length > 0 || (round?.stage === "Playing" && round.played.includes(myUid))),
  );
  const canPlay = Boolean(
    round?.stage === "Playing" && inRound && !isCzar && !hasSubmitted && me?.role === "Player",
  );
  const houseRules = game?.rules.houseRules ?? state.config.rules.houseRules;
  const reboot = houseRules.reboot as object | undefined;
  const bushwickCustom =
    (houseRules.neverHaveIEver as { custom?: boolean } | undefined)?.custom === true;
  const myPlayer = myUid ? game?.players[myUid] : undefined;

  useEffect(() => {
    setSelectedIds([]);
    setDiscardMode(false);
    setLikedIds([]);
    setCustomCallText("");
    setWritingCustomCall(false);
    setStartPending(false);
  }, [round?.id]);

  // At the start of each round, scroll to the round header so
  // you're ready to go without hunting for it. The Head Hobo
  // always scrolls; everyone else scrolls unless they're
  // actively messaging (chat box focused), so a half-typed
  // message isn't yanked away.
  useEffect(() => {
    if (!round?.id) return;
    const messaging =
      document.activeElement?.getAttribute("aria-label") ===
      "Message everyone";
    if (isCzar || !messaging) {
      roundHeaderRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
    // Only on a new round, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.id]);

  // When judging starts and you're not the Head Hobo, land in
  // the same place as at the start of the round.
  useEffect(() => {
    if (round?.stage !== "Judging" || isCzar) return;
    const messaging =
      document.activeElement?.getAttribute("aria-label") ===
      "Message everyone";
    if (!messaging) {
      roundHeaderRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round?.id, round?.stage]);

  useEffect(() => {
    if (game && !game.winner) setStartPending(false);
  }, [game]);

  useEffect(() => {
    if (lastError) setStartPending(false);
  }, [lastError]);

  // If the Start tap never reaches the server (dead socket, dropped
  // connection), neither the game nor an error arrives and the button
  // would sit on "Starting…" forever. Reset it after a few seconds so
  // the owner can tap again once the connection is back.
  useEffect(() => {
    if (!startPending) return;
    const timer = window.setTimeout(() => setStartPending(false), 8000);
    return () => window.clearTimeout(timer);
  }, [startPending]);

  useEffect(() => {
    setSelectedIds((ids) => ids.filter((id) => handById.has(id)));
  }, [handById]);

  const livePlayerCount = playerEntries.filter(([, user]) => user.control === "Human").length;
  const virtualPlayerCount = playerEntries.length - livePlayerCount;
  // Configured virtual players join at Start Game, so they count
  // toward the table size before they appear in the lobby.
  const configuredVirtuals =
    (state.config.rules.houseRules.rando as { number?: number } | undefined)
      ?.number ?? 0;
  const effectivePlayerCount =
    playerEntries.length +
    Math.max(0, configuredVirtuals - virtualPlayerCount);

  const proceedStart = () => {
    // A game needs at least three live + virtual players in the
    // lobby. Short-handed, the owner chooses: add virtual players
    // and start, or wait for more live players to join.
    if (effectivePlayerCount < 3) {
      setShowShortHandedPrompt(true);
      return;
    }
    setStartPending(true);
    send({ action: "StartGame" });
  };

  const startGame = () => {
    proceedStart();
  };

  const addVirtualsAndStart = () => {
    const target = configuredVirtuals + (3 - effectivePlayerCount);
    const draft = draftFromConfig(state.config);
    draft.rando = target;
    const change = buildConfigurePatch(state.config, draft);
    setShowShortHandedPrompt(false);
    setStartPending(true);
    if (change) {
      send({ action: "Configure", change });
    }
    // Virtual players materialize server-side at Start Game.
    send({ action: "StartGame" });
  };

  useEffect(() => {
    if (pendingVirtualTarget !== null && virtualPlayerCount >= pendingVirtualTarget) {
      setPendingVirtualTarget(null);
      send({ action: "StartGame" });
    }
  }, [pendingVirtualTarget, virtualPlayerCount, send]);

  const shortHandedPrompt = showShortHandedPrompt ? (
    <div ref={promptRef} className="mx-auto mt-5 max-w-md rounded-2xl bg-purple-950/80 p-4 text-left shadow-xl">
      <p className="font-bold text-purple-50">
        There aren&apos;t enough live players to start a game. Would you like to add virtual
        players and start the game or wait for more players to join?
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={livePlayerCount < 1}
          onClick={addVirtualsAndStart}
          className="rounded-xl bg-red-600 px-4 py-2 font-black text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Add virtual players and start
        </button>
        <button
          type="button"
          onClick={() => setShowShortHandedPrompt(false)}
          className="rounded-xl border border-purple-500 px-4 py-2 font-bold text-purple-100 hover:bg-purple-800"
        >
          Wait for more players
        </button>
      </div>
      {livePlayerCount < 1 ? (
        <p className="mt-3 text-sm text-purple-300">
          A game also needs at least one live player, so someone has to be playing, not just
          spectating.
        </p>
      ) : null}
    </div>
  ) : null;

  const toggleRole = async () => {
    if (!me) return;
    const nextRole = me.role === "Player" ? "Spectator" : "Player";
    if (
      nextRole === "Spectator" &&
      game &&
      !(await confirm(
        "Spectate instead? You will leave the current game and lose your hand and score.",
        "Spectate",
      ))
    ) {
      return;
    }
    send({ action: "SetUserRole", role: nextRole });
  };

  const submitSelection = (ids: string[]) => {
    if (!canPlay || ids.length !== slots) return false;
    const cards = ids
      .map((id) => handById.get(id))
      .filter((card): card is ResponseCard => Boolean(card));
    if (cards.length !== slots) return false;
    for (const card of cards) {
      if (isCustomCard(card)) {
        const text = (customText[card.id] ?? plainCardText(card.text)).trim();
        if (!text) return false;
        send({ action: "Fill", card: card.id, text });
      }
    }
    send({ action: "Submit", play: ids });
    setSelectedIds([]);
    setDiscardMode(false);
    return true;
  };

  const finishBushwick = (card: ResponseCard, customText?: string) => {
    send({
      action: "Discard",
      card: card.id,
      ...(customText === undefined ? {} : { customText }),
    });
    setSelectedIds((ids) => ids.filter((id) => id !== card.id));
    setDiscardMode(false);
    setBushwickCard(null);
    setWildcardText("");
    setWritingWildcard(false);
  };

  const handleCardTap = async (card: ResponseCard) => {
    if (discardMode) {
      if (bushwickCustom && !myPlayer?.wildcardUsed) {
        setWildcardText("");
        setWritingWildcard(false);
        setBushwickCard(card);
        return;
      }
      if (
        !(await confirm(
          `Discard “${plainCardText(card.text) || "blank card"}” publicly and draw a replacement?`,
          "Discard",
        ))
      )
        return;
      finishBushwick(card);
      return;
    }
    if (!canPlay) return;
    let nextIds: string[];
    if (selectedIds.includes(card.id)) {
      nextIds = selectedIds.filter((id) => id !== card.id);
    } else if (selectedIds.length < slots) {
      nextIds = [...selectedIds, card.id];
    } else if (slots === 1) {
      nextIds = [card.id];
    } else {
      nextIds = [...selectedIds.slice(0, -1), card.id];
    }
    // Click on selecting a card, not on deselecting one.
    if (!selectedIds.includes(card.id)) playSound("click");
    // Completing the selection is the submission: Pick 1 submits on the
    // tap, Pick 2 submits on the second tap. A wildcard card
    // is the one exception, since it still needs its text written first.
    if (nextIds.length === slots && submitSelection(nextIds)) return;
    setSelectedIds(nextIds);
  };

  const submitPlay = () => {
    submitSelection(selectedIds);
  };

  const takeBack = () => {
    // Clear the old selection so the next tap (or taps, for Pick 2)
    // builds and auto-submits a fresh play.
    setSelectedIds([]);
    send({ action: "TakeBack" });
  };

  const likePlay = (playId: string) => {
    // #NoHobo voting: one like, movable until voting closes.
    if (noHobo && round?.stage === "Judging") {
      if (likedIds.includes(playId)) return;
      setLikedIds([playId]);
      send({ action: "Like", play: playId });
      return;
    }
    if (likedIds.includes(playId) || sync.likeDetail?.liked.includes(playId)) return;
    setLikedIds((ids) => [...ids, playId]);
    send({ action: "Like", play: playId });
  };

  const pickCall = (choice: CallCard) => {
    if (isCustomCard(choice)) {
      const text = customCallText.trim();
      if (!text) return;
      send({ action: "PickCall", call: choice.id, fill: parseCustomCall(text) });
    } else {
      send({ action: "PickCall", call: choice.id });
    }
  };

  const stageInstruction = (() => {
    if (!round) return "";
    if (game?.paused) return "Paused — waiting for enough active players.";
    switch (round.stage) {
      case "Starting":
        return isCzar ? "Pick the Black Card for this round." : `${nameOf(round.czar)} is picking the Black Card.`;
      case "Playing":
        if (isCzar) return "You are the Head Hobo. Sit back and judge these degenerates.";
        if (hasSubmitted) return "Your play is in. Take it back and tap another card to change it until everyone has played.";
        if (canPlay) return slots > 1 ? `Tap ${slots} White Cards in order — the last tap submits.` : "Tap a White Card to play it.";
        return "Waiting for the players to submit.";
      case "Revealing":
        return isCzar ? "Tap each play to reveal it." : `${nameOf(round.czar)} is revealing the plays.`;
      case "Judging":
        if (noHobo) return "Vote with your like — the most-liked play wins the Boner Point. A tie means nobody scores.";
        return isCzar ? "Pick the winner and award the Boner Point." : `${nameOf(round.czar)} is choosing the winner.`;
      case "Complete":
        return round.winner
          ? `${nameOf(round.winner)} wins the round. Next round starts automatically.`
          : "Tie — no Boner Point awarded. Next round starts automatically.";
    }
  })();

  return (
    <>
      <PlayerStrip state={state} game={game} myUid={myUid} canModerate={privileged} send={send} reportReceivedCount={reportReceivedCount} />

      {state.errors && state.errors.length > 0 ? (
        <ErrorBanner
          messages={state.errors.map((error) => error.error)}
          className="rounded-2xl"
        />
      ) : null}

      {!game ? (
        <section className="rounded-3xl bg-purple-900/60 p-5 text-center shadow-xl backdrop-blur sm:p-7">
          <p className="text-sm font-black uppercase tracking-[0.2em] text-yellow-300">Waiting room</p>
          <h2 className="mt-2 text-3xl font-black text-white">Waiting for players</h2>
          <p className="mt-2 text-purple-200">
            {playerEntries.length} player{playerEntries.length === 1 ? "" : "s"} in
            {spectatorCount ? ` · ${spectatorCount} spectating` : ""}. Share the code:
          </p>
          <p className="mx-auto mt-4 w-fit rounded-2xl bg-purple-950/80 px-5 py-3 font-mono text-3xl font-black tracking-[0.2em] text-yellow-300">
            {gameCode}
          </p>
          <div className="mt-3 flex justify-center">
            <button
              type="button"
              title="Copy a link players can use to join this game"
              onClick={copyInvite}
              className="rounded-full border border-yellow-300/70 px-4 py-1.5 text-sm font-black text-yellow-200 hover:bg-yellow-300 hover:text-purple-950"
            >
              {inviteCopied ? "Invite link copied!" : "Copy invite link"}
            </button>
          </div>

          {privileged ? (
            <>
              <button
                type="button"
                disabled={startPending}
                onClick={startGame}
                className="mt-6 w-full rounded-2xl bg-red-600 px-5 py-4 text-lg font-black text-white shadow-xl transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-72"
              >
                {startPending ? "Starting…" : "Start game"}
              </button>
              {playerEntries.length < 3 ? (
                <p className="mt-2 text-sm text-purple-300">
                  You may start the game now with virtual players, or wait until your friends join.
                </p>
              ) : null}
              {shortHandedPrompt}
            </>
          ) : (
            <p className="mt-6 font-bold text-purple-100">Waiting for the owner to start the game…</p>
          )}

          {me ? (
            <div className="mt-5">
              <button
                type="button"
                disabled={Boolean(state.config.audienceMode && !privileged)}
                onClick={toggleRole}
                className="rounded-xl border border-purple-500 px-4 py-2 text-sm font-bold text-purple-100 hover:bg-purple-800 disabled:opacity-50"
              >
                {me.role === "Player" ? "Spectate instead" : "Join as a player"}
              </button>
              {state.config.audienceMode && !privileged ? (
                <p className="mt-2 text-xs text-purple-300">Audience mode is on, so the owner controls player roles.</p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : game.winner ? (
        <section className="rounded-3xl bg-yellow-300 p-6 text-center text-purple-950 shadow-xl sm:p-8">
          <p className="text-sm font-black uppercase tracking-[0.2em]">Game over</p>
          <h2 className="mt-2 text-4xl font-black">
            {game.winner.map(nameOf).join(" & ")} win{game.winner.length === 1 ? "s" : ""}!
          </h2>
          <div className="mx-auto mt-5 max-w-md rounded-2xl bg-white/70 p-4 text-left">
            {Object.entries(game.players)
              .sort(([, a], [, b]) => b.score - a.score)
              .map(([id, player]) => (
                <div key={id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-purple-950/10 py-2 last:border-0">
                  <span className="min-w-0 font-black">{nameOf(id)}</span>
                  <span className="whitespace-nowrap text-right font-black tabular-nums">
                    {player.score} Boner Point{player.score === 1 ? "" : "s"}
                  </span>
                </div>
              ))}
          </div>
          {privileged ? (
            <>
              <button
                type="button"
                disabled={startPending}
                onClick={startGame}
                className="mt-6 rounded-2xl bg-red-600 px-8 py-4 text-lg font-black text-white shadow-xl hover:bg-red-500 disabled:opacity-50"
              >
                {startPending ? "Starting…" : "Play again"}
              </button>
              <button
                type="button"
                onClick={onEndGame}
                className="mx-auto mt-3 block rounded-full border-2 border-purple-950/40 px-5 py-2 text-sm font-black text-purple-950 hover:bg-purple-950/10"
              >
                End game
              </button>
              {shortHandedPrompt}
            </>
          ) : (
            <p className="mt-5 font-bold">Waiting for the owner to start another game…</p>
          )}
        </section>
      ) : round ? (
        <section className="flex flex-col gap-2">
          <div
            ref={roundHeaderRef}
            className={`rounded-2xl p-4 shadow-xl backdrop-blur ${
              isCzar ? "bg-yellow-300 text-purple-950" : "bg-[#290062]/85 text-white"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] opacity-75">
                  Round {Number(round.id) + 1} · {round.stage}
                </p>
                <h2 className="text-xl font-black">
                  {noHobo ? (
                    "#NoHobo — likes decide"
                  ) : (
                    <>
                      {isCzar ? "★ You are the " : `${nameOf(round.czar)} is the `}
                      <span className="whitespace-nowrap">
                        Head Hobo
                        <InfoTip term="Head Hobo" align="right" dark={isCzar} />
                      </span>
                    </>
                  )}
                </h2>
              </div>
              <StageTimer round={round} stages={game.rules.stages} serverNow={serverNow} dark={isCzar} />
            </div>
            <p className="mt-2 font-bold">{stageInstruction}</p>
            {round.stage !== "Complete" && round.timedOut && game.rules.stages.timeLimitMode === "Soft" && me?.role === "Player" && me?.control === "Human" ? (
              <button
                type="button"
                onClick={() => send({ action: "EnforceTimeLimit", round: round.id, stage: round.stage })}
                className="mt-3 rounded-xl bg-red-600 px-4 py-2 text-sm font-black text-white hover:bg-red-500"
              >
                Enforce time limit
              </button>
            ) : null}
          </div>

          {noHobo && (round.stage === "Revealing" || round.stage === "Judging") ? (
            <div className="rounded-2xl bg-[#1f0d4d]/85 p-3 shadow-lg backdrop-blur">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <p className="text-sm font-black text-white">
                  {round.players.filter((id) => (round.voted ?? []).includes(id)).length} of {round.players.length} voted
                </p>
                <p className="text-xs font-bold text-purple-300">
                  {round.players.map((id, index) => (
                    <span key={id}>
                      {index > 0 ? " · " : null}
                      <span className="inline-block">
                        {(round.voted ?? []).includes(id) ? "✓" : "…"}
                        {"\u00A0"}
                        {nameOf(id)}
                      </span>
                    </span>
                  ))}
                </p>
              </div>
            </div>
          ) : null}

          {round.stage === "Starting" ? (
            isCzar && sync.calls ? (
              <div className="flex flex-col gap-3">
                {[
                  ...sync.calls.filter((choice) => !isCustomCard(choice)),
                  ...sync.calls.filter((choice) => isCustomCard(choice)),
                ].map((choice) =>
                  isCustomCard(choice) ? (
                    <div key={choice.id} className="rounded-2xl bg-purple-900/70 p-4 shadow-xl">
                      {writingCustomCall ? (
                        <>
                          <label className="block">
                            <span className="mb-2 block font-black text-white">...or write your own Black Card</span>
                            <textarea
                              autoFocus
                              value={customCallText}
                              onChange={(event) => setCustomCallText(event.target.value)}
                              placeholder="Use ___ where the White Card goes. Example: The secret ingredient is ___."
                              rows={3}
                              className="w-full rounded-xl border border-purple-600 bg-purple-950/70 px-3 py-2 font-bold text-white placeholder:text-purple-400 focus:border-yellow-300 focus:outline-none"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={!customCallText.trim()}
                            onClick={() => pickCall(choice)}
                            className="mt-3 w-full rounded-xl bg-red-600 px-4 py-3 font-black text-white hover:bg-red-500 disabled:opacity-50"
                          >
                            Use my Black Card
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setWritingCustomCall(true)}
                          className="w-full rounded-xl border border-purple-600 px-4 py-3 font-black text-white hover:bg-purple-800"
                        >
                          ...or write your own Black Card
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      key={choice.id}
                      type="button"
                      onClick={() => pickCall(choice)}
                      className="text-left transition hover:-translate-y-0.5 focus:outline-none focus:ring-4 focus:ring-yellow-300 rounded-2xl"
                    >
                      <CallCardView call={choice} />
                    </button>
                  ),
                )}
              </div>
            ) : (
              <div className="rounded-3xl border-2 border-dashed border-yellow-300/70 bg-purple-950/50 p-8 text-center">
                <p className="text-4xl">★</p>
                <p className="mt-2 font-black text-white">Waiting for the Head Hobo to pick a Black Card…</p>
              </div>
            )
          ) : call ? (
            <div className="grid grid-cols-2 items-stretch gap-3">
              <CallCardView call={call} compact className="min-h-44" />
              <div className="flex min-h-36 flex-col gap-2">
                {round.stage === "Playing" && (canPlay || hasSubmitted) ? (
                  Array.from({ length: slots }, (_, index) => {
                    const card = hasSubmitted ? submittedCards[index] : selectedCards[index];
                    return card ? (
                      <div key={card.id} className="flex-1">
                        <ResponseCardView
                          card={{
                            ...card,
                            text: applySlot(card.text, call ? callSlots(call)[index] : undefined),
                          }}
                          selected={!hasSubmitted}
                          submitted={hasSubmitted}
                        />
                      </div>
                    ) : (
                      <div
                        key={index}
                        className="flex flex-1 items-center justify-center rounded-2xl border-2 border-dashed border-yellow-300 bg-purple-950/40 p-3 text-center text-sm font-black text-yellow-200"
                      >
                        {slots > 1 ? `Place answer ${index + 1} here` : "Place your favourite answer here"}
                      </div>
                    );
                  })
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-yellow-300 bg-purple-950/40 p-4 text-center">
                    <p className="text-3xl">{round.stage === "Complete" ? "🏆" : "…"}</p>
                    <p className="mt-2 text-sm font-black text-yellow-200">
                      {round.stage === "Playing"
                        ? `${round.played.length} of ${round.players.length} plays in`
                        : round.stage === "Revealing"
                          ? "Revealing plays"
                          : round.stage === "Judging"
                            ? noHobo
                              ? "Voting"
                              : "Judging plays"
                            : round.winner
                              ? `${nameOf(round.winner)} takes the Boner Point`
                              : "Tie — no Boner Point"}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : null}


          {(round.stage === "Revealing" || round.stage === "Judging") && (
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              {round.plays.map((play, index) => {
                const liked = likedIds.includes(play.id) || sync.likeDetail?.liked.includes(play.id);
                const ownPlay = sync.likeDetail?.played === play.id;
                return (
                  <article key={play.id} className="min-w-0 rounded-3xl bg-purple-900/60 p-2 shadow-xl backdrop-blur sm:p-3">
                    {play.play ? (
                      <div className="flex flex-col gap-2">
                        {play.play.map((card, cardIndex) => (
                          <ResponseCardView
                            key={card.id}
                            card={{
                              ...card,
                              text: applySlot(card.text, call ? callSlots(call)[cardIndex] : undefined),
                            }}
                            compact
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="flex min-h-36 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-purple-700 to-purple-950 p-4 text-center shadow-xl">
                        <p className="text-3xl font-black text-yellow-300">PoT</p>
                        <p className="mt-1 text-sm font-bold text-purple-200">Play {index + 1} is face down</p>
                      </div>
                    )}
                    <div className="mt-2 flex flex-col gap-2">
                      {round.stage === "Revealing" && isCzar && !play.play ? (
                        <button
                          type="button"
                          onClick={() => send({ action: "Reveal", play: play.id })}
                          className="w-full rounded-xl bg-yellow-300 px-3 py-2.5 text-sm font-black text-purple-950 hover:bg-yellow-200"
                        >
                          Reveal play {index + 1}
                        </button>
                      ) : null}
                      {round.stage === "Judging" && isCzar ? (
                        <button
                          type="button"
                          onClick={() => send({ action: "Judge", winner: play.id })}
                          className="w-full rounded-xl bg-red-600 px-3 py-2.5 text-sm font-black text-white hover:bg-red-500"
                        >
                          Pick winner
                        </button>
                      ) : null}
                      {play.play ? (
                        <button
                          type="button"
                          disabled={Boolean(ownPlay || (liked && !(noHobo && round.stage === "Judging")))}
                          onClick={() => likePlay(play.id)}
                          className="w-full rounded-xl border border-pink-400/60 px-3 py-2 text-sm font-black text-pink-200 hover:bg-pink-950 disabled:opacity-50"
                        >
                          {ownPlay
                            ? "Your play"
                            : noHobo && round.stage === "Judging"
                              ? liked
                                ? "♥ Your vote"
                                : "♡ Vote"
                              : liked
                                ? "♥ Liked"
                                : "♡ Like"}
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {round.stage === "Complete" ? (
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              {round.playOrder.map((playerId) => {
                const details = round.plays[playerId];
                if (!details) return null;
                const winning = details.playedBy === round.winner;
                return (
                  <article
                    key={playerId}
                    className={`min-w-0 rounded-3xl p-2 shadow-xl sm:p-3 ${winning ? "bg-yellow-300 ring-4 ring-yellow-100" : "bg-purple-900/60"}`}
                  >
                    <div className="flex flex-col gap-2">
                      {details.play.map((card, cardIndex) => (
                        <ResponseCardView
                          key={card.id}
                          card={{
                            ...card,
                            text: applySlot(card.text, call ? callSlots(call)[cardIndex] : undefined),
                          }}
                          compact
                        />
                      ))}
                    </div>
                    <p className={`mt-3 font-black ${winning ? "text-purple-950" : "text-white"}`}>
                      {winning ? "🏆 " : ""}
                      {nameOf(details.playedBy)}
                      {details.likes ? <span className="ml-2 text-pink-500">♥ {details.likes}</span> : null}
                    </p>
                  </article>
                );
              })}
            </div>
          ) : null}

          {hand.length > 0 && me?.role === "Player" && !isCzar && !hasSubmitted && (round.stage === "Starting" || round.stage === "Playing") ? (
            <section aria-label="Your hand" className="rounded-3xl bg-[#19014d]/85 p-3 shadow-xl backdrop-blur">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <h3 className="font-black text-white">
                  Your hand <span className="text-purple-300">({hand.length})</span>
                </h3>
                <div className="flex flex-wrap gap-2">
                  {houseRules.neverHaveIEver ? (
                    <span className="flex items-center">
                      <button
                        type="button"
                        disabled={hasSubmitted}
                        onClick={() => setDiscardMode((value) => !value)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-black ${
                          discardMode ? "bg-red-600 text-white" : "border border-purple-500 text-purple-100 hover:bg-purple-800"
                        } disabled:opacity-40`}
                      >
                        {discardMode ? "Tap a card to discard" : "Bushwick a card"}
                      </button>
                      <InfoTip term="Bushwick" align="right" />
                    </span>
                  ) : null}
                  {reboot ? (
                    <button
                      type="button"
                      disabled={hasSubmitted || (myPlayer?.score ?? 0) < 1}
                      onClick={async () => {
                        if (
                          await confirm(
                            "The Crackdown: trade 1 Boner Point for a new hand?",
                            "Trade",
                          )
                        ) {
                          setSelectedIds([]);
                          send({ action: "Redraw" });
                        }
                      }}
                      className="rounded-lg border border-purple-500 px-3 py-1.5 text-xs font-black text-purple-100 hover:bg-purple-800 disabled:opacity-40"
                    >
                      Crackdown redraw (1)
                    </button>
                  ) : null}
                </div>
              </div>

              {discardMode ? (
                <p className="mb-2 rounded-xl bg-red-950/80 px-3 py-2 text-sm font-bold text-red-100">
                  Bushwick mode: tap a White Card to discard it publicly
                  {bushwickCustom && !myPlayer?.wildcardUsed
                    ? " — then draw a replacement or write your wildcard."
                    : " and draw a new card."}
                </p>
              ) : null}

              <div className="flex snap-x gap-3 overflow-x-auto px-1 pb-3 pt-2">
                {hand.map((card) => {
                  const selected = selectedIds.includes(card.id);
                  const submitted = submittedIds.includes(card.id);
                  return (
                    <div key={card.id} className="w-[43%] min-w-[150px] max-w-[190px] shrink-0 snap-start sm:w-48">
                      <ResponseCardView
                        card={{ ...card, text: customText[card.id] ?? card.text }}
                        selected={selected}
                        submitted={submitted}
                        disabled={submitted || (!canPlay && !discardMode)}
                        onClick={() => handleCardTap(card)}
                      />
                      {isCustomCard(card) && canPlay ? (
                        <>
                          <input
                            value={customText[card.id] ?? plainCardText(card.text)}
                            onChange={(event) =>
                              setCustomText((values) => ({ ...values, [card.id]: event.target.value }))
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Enter") submitPlay();
                            }}
                            placeholder="Write your answer"
                            className="mt-2 w-full rounded-xl border border-purple-600 bg-purple-950/80 px-3 py-2 text-sm font-bold text-white placeholder:text-purple-400 focus:border-yellow-300 focus:outline-none"
                          />
                          {selected && selectedIds.length === slots ? (
                            <button
                              type="button"
                              disabled={!(customText[card.id] ?? plainCardText(card.text)).trim()}
                              onClick={submitPlay}
                              className="mt-2 w-full rounded-xl bg-red-600 px-3 py-2 text-sm font-black text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Play written card
                            </button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {round.stage === "Playing" ? (
            <div className="rounded-2xl bg-[#1f0d4d]/85 px-3 py-2 shadow-lg backdrop-blur">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
                <p className="text-sm font-black text-white">
                  {round.played.length}/{round.players.length} in
                </p>
                <p className="text-xs font-bold text-purple-300">
                  {round.players.map((id, index) => (
                    <span key={id}>
                      {index > 0 ? " · " : null}
                      <span className="inline-block">
                        {round.played.includes(id) ? "✓" : "…"}
                        {"\u00A0"}
                        {nameOf(id)}
                      </span>
                    </span>
                  ))}
                </p>
              </div>
              {hasSubmitted ? (
                <button
                  type="button"
                  onClick={takeBack}
                  className="mt-2 w-full rounded-xl bg-yellow-300 px-4 py-3 font-black text-purple-950 hover:bg-yellow-200"
                >
                  Take back my play
                </button>
              ) : canPlay ? (
                selectedIds.length === slots &&
                selectedCards.some(
                  (card) => isCustomCard(card) && !(customText[card.id] ?? plainCardText(card.text)).trim(),
                ) ? (
                  <p className="px-1 py-2 text-sm font-bold text-purple-200">
                    Write your answer on the blank card, then tap Play written card.
                  </p>
                ) : (
                  <div className="flex items-center gap-2 px-1 py-1">
                    <p className="flex-1 text-sm font-bold text-purple-200">
                      {slots > 1
                        ? `Tap ${slots} White Cards in order — the last tap submits automatically. ${selectedIds.length}/${slots} picked.`
                        : "Tap a White Card to play it."}
                    </p>
                    {selectedIds.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        className="rounded-xl border border-purple-500 px-4 py-2 text-sm font-black text-purple-100 hover:bg-purple-800"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                )
              ) : null}
            </div>
          ) : null}

        </section>
      ) : null}

      {isOwner ? (
        // Kept mounted while hidden so the settings draft survives
        // closing and reopening the panel.
        <div id="game-settings" className={showSettings ? "scroll-mt-4" : "hidden"}>
          <ConfigTabs
            config={state.config}
            send={send}
            lastError={lastError}
            onHide={onHideSettings}
          />
        </div>
      ) : showSettings ? (
        <div id="game-settings" className="scroll-mt-4">
          <ReadOnlySettings state={state} />
        </div>
      ) : null}

      {bushwickCard ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4"
          onClick={() => setBushwickCard(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Bushwick replacement"
            className="w-full max-w-sm rounded-2xl border border-purple-700 bg-[#2b0066] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") setBushwickCard(null);
            }}
          >
            <p className="text-base font-semibold text-white">
              Discard “{plainCardText(bushwickCard.text) || "blank card"}”
              publicly. Draw a replacement, or write your wildcard?
            </p>
            <p className="mt-1 text-sm text-purple-300">
              One wildcard per game.
            </p>
            {writingWildcard ? (
              <input
                autoFocus
                value={wildcardText}
                onChange={(e) => setWildcardText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && wildcardText.trim()) {
                    finishBushwick(bushwickCard, wildcardText.trim());
                  }
                }}
                placeholder="Write your custom response"
                className="mt-3 w-full rounded-xl border border-purple-700 bg-purple-950/60 px-3 py-2 text-sm font-bold text-white placeholder:text-purple-400 focus:border-yellow-300 focus:outline-none"
              />
            ) : null}
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                autoFocus={!writingWildcard}
                onClick={() => finishBushwick(bushwickCard)}
                className="w-full rounded-xl bg-yellow-300 px-4 py-2.5 font-black text-purple-950 hover:bg-yellow-200"
              >
                Draw a White Card
              </button>
              <button
                type="button"
                disabled={writingWildcard && !wildcardText.trim()}
                onClick={() =>
                  writingWildcard
                    ? finishBushwick(bushwickCard, wildcardText.trim())
                    : setWritingWildcard(true)
                }
                className="w-full rounded-xl border border-purple-600 px-4 py-2.5 font-bold text-purple-100 hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Write my wildcard
              </button>
              <button
                type="button"
                onClick={() => setBushwickCard(null)}
                className="w-full rounded-xl px-4 py-2 font-bold text-purple-300 hover:bg-purple-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
