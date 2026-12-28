/**
 * Game settings for the owner: the four tabs from the old client —
 * Decks, Rules, Time limits, Privacy.
 *
 * Every tab edits a local draft of the censored config; edits apply
 * automatically (debounced) by diffing the draft against the latest
 * Sync and sending one `Configure` action (an RFC 6902 patch with a
 * version test — see src/config.ts). If the server rejects the
 * patch (stale version, invalid value), the rejection reason
 * surfaces under the panel and the draft is left untouched.
 *
 * Only the owner sees this panel (ConfigTabs is rendered for the
 * owner only); everyone else gets the read-only settings list.
 */
import { useEffect, useRef, useState } from "react";
import { getSources, type BuiltInDeckInfo } from "../api";
import {
  buildConfigurePatch,
  deckLabel,
  draftFromConfig,
  isBuiltIn,
  type DraftConfig,
  type DraftStage,
} from "../config";
import type { PublicConfig } from "../types";
import { ErrorBanner } from "./GameMessage";
import { InfoTip } from "./Onboarding";

type Tab = "decks" | "rules" | "stages" | "privacy";

const TABS: { id: Tab; label: string }[] = [
  { id: "rules", label: "Rules" },
  { id: "decks", label: "Decks" },
  { id: "stages", label: "Time limits" },
  { id: "privacy", label: "Privacy" },
];

const VIRTUAL_PLAYER_NAMES = [
  "Barry White",
  "Bruce Kulick",
  "Dave Mustaine",
  "Dickie Poncho",
  "Diminutive Andrew",
  "Gene Simmons",
  "George Michael",
  "Gerardo",
  "Herb Bread",
  "Jack Noseworthy",
  "Josh Todd",
  "Lou Rawls",
  "Mr. Rake Da Leaves",
  "Nicardo Joñez",
  "Nikki Sixx",
  "Ozzy",
  "Paul Anka",
  "Paul Stanley",
  "Pitbull",
  "Pope Leo XIV",
  "Retard In Boy’s Room",
  "The Big Thropper",
  "Tito Blackwell",
  "Tom Jones",
  "Tooj",
  "Verdine White",
] as const;

function fieldClass(extra = ""): string {
  return `w-full rounded-xl border border-purple-700 bg-purple-950/60 px-3 py-2 text-white placeholder:text-purple-400 focus:border-yellow-300 focus:outline-none ${extra}`;
}

function CheckRow({
  label,
  desc,
  checked,
  onChange,
  info,
}: {
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  info?: string;
}) {
  return (
    <label className="flex items-start gap-2 text-sm text-purple-200">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-yellow-300"
      />
      <span>
        {label}
        {info ? <InfoTip term={info} /> : null}
        {desc ? <span className="block text-xs text-purple-400">{desc}</span> : null}
      </span>
    </label>
  );
}

/**
 * Number input that keeps its own text while typing and commits a
 * clamped integer (or null for "no limit") on blur. Without this,
 * clearing a controlled number field is impossible.
 */
function NumberField({
  label,
  value,
  min,
  max,
  hint,
  onCommit,
  info,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  hint?: string;
  onCommit: (v: number | null) => void;
  info?: string;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => {
    setText(value === null ? "" : String(value));
  }, [value]);
  const commit = () => {
    if (text.trim() === "") {
      onCommit(null);
      return;
    }
    const n = Math.floor(Number(text));
    if (!Number.isFinite(n)) {
      setText(value === null ? "" : String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, n));
    onCommit(clamped);
    setText(String(clamped));
  };
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-purple-200">{label}{info ? <InfoTip term={info} /> : null}</span>
      <input
        type="number"
        className={fieldClass()}
        value={text}
        min={min}
        max={max}
        onChange={(e) => {
          setText(e.target.value);
          // Commit valid numbers as they are typed, not only on
          // blur — otherwise the draft (and the Apply button) does
          // not know anything changed while the keyboard is up.
          // Empty or invalid text waits for blur, which decides
          // between "no value" and reverting.
          const n = Math.floor(Number(e.target.value));
          if (e.target.value.trim() !== "" && Number.isFinite(n)) {
            onCommit(Math.min(max, Math.max(min, n)));
          }
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      {hint ? <span className="mt-1 block text-xs text-purple-400">{hint}</span> : null}
    </label>
  );
}

function StageFields({
  title,
  stage,
  afterHint = "Time to look around before the server acts.",
  onChange,
}: {
  title: string;
  stage: DraftStage;
  afterHint?: string;
  onChange: (s: DraftStage) => void;
}) {
  return (
    <div className="rounded-xl bg-purple-950/60 p-3">
      <p className="mb-2 text-sm font-bold text-white">{title}</p>
      <div className="grid grid-cols-2 gap-3">
        <NumberField
          label="Time limit (seconds)"
          value={stage.duration}
          min={0}
          max={900}
          hint="Blank = no limit."
          onCommit={(duration) => onChange({ ...stage, duration })}
        />
        <NumberField
          label="Grace after (seconds)"
          value={stage.after}
          min={0}
          max={900}
          hint={afterHint}
          onCommit={(after) => onChange({ ...stage, after: after ?? 0 })}
        />
      </div>
    </div>
  );
}

export function ConfigTabs({
  config,
  send,
  lastError,
  onHide,
}: {
  config: PublicConfig;
  send: (action: Record<string, unknown>) => void;
  lastError: string | null;
  /** Hide the settings panel. */
  onHide?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("rules");
  const [showAdvancedVirtuals, setShowAdvancedVirtuals] = useState(false);
  const [draft, setDraft] = useState<DraftConfig>(() => draftFromConfig(config));
  const [dirty, setDirty] = useState(false);
  const [baseVersion, setBaseVersion] = useState(config.version);
  const [expectedVersion, setExpectedVersion] = useState<string | null>(null);
  const [available, setAvailable] = useState<BuiltInDeckInfo[]>([]);
  const [availableError, setAvailableError] = useState(false);
  const [addDeckId, setAddDeckId] = useState("");
  const [retryOnSync, setRetryOnSync] = useState(false);

  useEffect(() => {
    getSources()
      .then((s) => setAvailable(s.builtIn.decks))
      .catch(() => setAvailableError(true));
  }, []);

  // The draft follows the server config: refresh it whenever a new
  // Sync arrives with a different version and there are no unsaved
  // edits, or when the version we just applied shows up.
  useEffect(() => {
    if (expectedVersion !== null && config.version === expectedVersion) {
      inFlight.current = false;
      // The config we just applied arrived. Adopt it only if the
      // draft has not moved on since; edits made while the apply
      // was in flight (e.g. turning Retard in Boy's Room on, then
      // immediately picking 3 virtuals) must not be wiped by the
      // echo of the earlier apply — keep them and re-apply.
      if (JSON.stringify(draft) === appliedDraft.current) {
        setDraft(draftFromConfig(config));
        setDirty(false);
      } else {
        setRetryOnSync(true);
      }
      setBaseVersion(config.version);
      setExpectedVersion(null);
    } else if (!dirty && config.version !== baseVersion) {
      setDraft(draftFromConfig(config));
      setBaseVersion(config.version);
    }
  }, [config, draft, dirty, baseVersion, expectedVersion]);

  const update = (patch: Partial<DraftConfig>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };

  const appliedDraft = useRef<string | null>(null);
  // Only one Configure in flight at a time. The debounce timer,
  // the retry effect, and edits made while an apply is in flight
  // could otherwise each send a patch built against a stale
  // config version; the loser got a TestError, cleared the
  // expected version, and the echo of the winner then overwrote
  // the newer draft (e.g. virtual players 2 flipping back to 1).
  const inFlight = useRef(false);
  const applyBaseVersion = useRef<string | null>(null);
  const apply = () => {
    if (inFlight.current) return;
    const change = buildConfigurePatch(config, draft);
    if (!change) {
      // Draft already matches the server (a retry after the
      // winning apply landed): nothing left to save.
      setDirty(false);
      return;
    }
    inFlight.current = true;
    applyBaseVersion.current = config.version;
    appliedDraft.current = JSON.stringify(draft);
    setExpectedVersion(String(Number(config.version) + 1));
    send({ action: "Configure", change });
  };

  // If the server config moved under us (e.g. virtual players were
  // added, bumping the version), the patch test fails. Retry once
  // the fresh config arrives instead of showing a raw error.
  useEffect(() => {
    if (lastError) {
      // Any rejection ends the in-flight apply; TestError also
      // retries against the fresh config.
      inFlight.current = false;
    }
    if (lastError?.includes("TestError") && dirty) {
      setRetryOnSync(true);
      setExpectedVersion(null);
    }
  }, [lastError, dirty]);
  useEffect(() => {
    // Retry only once a config newer than the failed apply's base
    // has arrived; retrying against the same stale version just
    // fails the version test again.
    if (
      retryOnSync &&
      dirty &&
      !inFlight.current &&
      config.version !== applyBaseVersion.current
    ) {
      setRetryOnSync(false);
      apply();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.version, retryOnSync, dirty]);

  // Settings apply as they are changed: debounce briefly so typing
  // in a number or password field sends one Configure, not one per
  // keystroke.
  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(apply, 800);
    return () => window.clearTimeout(timer);
    // apply reads the current draft/config; dirty/draft are the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, draft]);

  const addable = available.filter(
    (d) => !draft.decks.some((e) => deckLabel(e) === d.name) && !draft.decks.some((e) => {
      const s = e.source as { source?: string; id?: string };
      return s.source === "BuiltIn" && s.id === d.id;
    }),
  );

  return (
    <section className="rounded-2xl bg-purple-900/50 p-5 shadow-lg">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-white">Game settings</h2>
        {onHide ? (
          <button
            type="button"
            onClick={onHide}
            className="rounded-full border border-purple-500 px-3 py-1 text-xs font-black text-purple-100 hover:bg-purple-800"
          >
            Hide settings
          </button>
        ) : null}
      </div>

      <div className="mb-4 flex gap-1 rounded-full bg-purple-950/70 p-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 rounded-full px-2 py-1.5 text-xs font-bold sm:text-sm ${
              tab === t.id
                ? "bg-yellow-300 text-purple-950"
                : "text-purple-200 hover:bg-purple-800"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "decks" ? (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-purple-300">
            Decks in this game. Adding a deck loads its cards from the server; removing one
            takes it out of future rounds.
          </p>
          <ul className="flex flex-col gap-2">
            {draft.decks.map((entry, i) => (
              <li
                key={i}
                className="flex items-center justify-between gap-3 rounded-xl bg-purple-950/60 px-3 py-2"
              >
                <span className="min-w-0 text-sm font-bold text-white">
                  {deckLabel(entry)}
                  {!isBuiltIn(entry) ? (
                    <span className="block text-xs font-normal text-purple-400">
                      External deck — remove it from the server config, not here.
                    </span>
                  ) : null}
                </span>
                {isBuiltIn(entry) ? (
                  <button
                    type="button"
                    onClick={() =>
                      update({ decks: draft.decks.filter((_, j) => j !== i) })
                    }
                    className="shrink-0 rounded-lg border border-red-400/60 px-2 py-1 text-xs text-red-200 hover:bg-red-950"
                  >
                    Remove
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {availableError ? (
            <p className="text-sm text-red-300">
              Could not load the deck list from the server — adding decks is unavailable right
              now.
            </p>
          ) : addable.length > 0 ? (
            <div className="flex gap-2">
              <select
                value={addDeckId}
                onChange={(e) => setAddDeckId(e.target.value)}
                className={fieldClass()}
                aria-label="Deck to add"
              >
                <option value="">Add a deck…</option>
                {addable.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.language})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!addDeckId}
                onClick={() => {
                  if (!addDeckId) return;
                  update({
                    decks: [...draft.decks, { source: { source: "BuiltIn", id: addDeckId } }],
                  });
                  setAddDeckId("");
                }}
                className="shrink-0 rounded-xl bg-yellow-300 px-4 py-2 font-bold text-purple-950 hover:bg-yellow-200 disabled:opacity-50"
              >
                Add
              </button>
            </div>
          ) : (
            <p className="text-sm text-purple-300">All available decks are already in.</p>
          )}
        </div>
      ) : null}

      {tab === "rules" ? (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Hand size"
              value={draft.handSize}
              min={3}
              max={50}
              onCommit={(v) => update({ handSize: v ?? 10 })}
            />
            <NumberField
              label="Boner Points to win"
              info="Boner Point"
              value={draft.scoreLimit}
              min={1}
              max={10000}
              hint="Blank = no limit, the game goes on. Changes apply to the current game."
              onCommit={(v) => update({ scoreLimit: v })}
            />
          </div>
          <CheckRow
            label="Retard in Boy's Room"
            info="Virtual players"
            desc="Adds virtual players (up to three) who play cards from their own hand and take their turn as Head Hobo like anyone else. If one of them wins the game, all players go home in a state of everlasting shame."
            checked={draft.rando > 0}
            onChange={(v) => update({ rando: v ? 1 : 0 })}
          />
          {draft.rando > 0 ? (
            <div className="pl-6">
              <span className="mb-1 block text-sm font-bold text-purple-100">
                Virtual players
              </span>
              <div className="flex gap-2" role="group" aria-label="Virtual players">
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={draft.rando === n}
                    onClick={() => update({ rando: n, randoNames: draft.randoNames.slice(0, n) })}
                    className={`min-w-14 rounded-full px-5 py-2 text-sm font-black transition ${
                      draft.rando === n
                        ? "bg-yellow-300 text-purple-950"
                        : "bg-purple-900/70 text-purple-200 hover:bg-purple-800"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-expanded={showAdvancedVirtuals}
                onClick={() => setShowAdvancedVirtuals((v) => !v)}
                className="mt-2 flex items-center gap-1 text-xs font-bold text-purple-300 hover:text-purple-100"
              >
                <span aria-hidden className="inline-block w-3 text-yellow-300">
                  {showAdvancedVirtuals ? "▾" : "▸"}
                </span>
                Advanced
                {draft.randoNames.length > 0
                  ? ` (${draft.randoNames.length} picked)`
                  : ""}
              </button>
              {showAdvancedVirtuals ? (
                <div className="mt-2 rounded-xl bg-purple-950/40 p-3">
                  <p className="mb-2 text-xs text-purple-400">
                    Pick specific virtual players for this game. Any
                    slots you don't pick fill randomly, same as usual.
                  </p>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                    {VIRTUAL_PLAYER_NAMES.map((name) => {
                      const picked = draft.randoNames.includes(name);
                      return (
                        <label
                          key={name}
                          className="flex items-center gap-1.5 text-xs text-purple-200"
                        >
                          <input
                            type="checkbox"
                            checked={picked}
                            onChange={(e) => {
                              const names = e.target.checked
                                ? [...draft.randoNames, name].slice(0, 3)
                                : draft.randoNames.filter((n) => n !== name);
                              update({
                                randoNames: names,
                                rando: Math.max(draft.rando, names.length),
                              });
                            }}
                            className="h-3.5 w-3.5 shrink-0 accent-yellow-300"
                          />
                          {name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          <CheckRow
            label="#NoHobo"
            desc="There is no Head Hobo. Everyone plays every round, then the players and spectators vote with their likes — the most-liked play wins the Boner Point, and a tie means nobody scores. Can't be combined with Head Hobo's Pick or the Chris Brown Rule."
            checked={draft.noHobo}
            onChange={(v) =>
              update(
                v
                  ? { noHobo: true, winnersPick: false, czarChoices: null }
                  : { noHobo: false },
              )
            }
          />
          {/*
            Packing a Blackjack is hidden: no Pick 2 cards in the decks.
            Restore this toggle if multi-blank cards are ever added.
          <CheckRow
            label="Packing a Blackjack"
            desc="Any Black Cards with Pick 2 also get Draw 1, so everyone has more options."
            checked={draft.packingHeat}
            onChange={(v) => update({ packingHeat: v })}
          />
          */}
          <CheckRow
            label="Chris Brown Rule"
            desc="At the beginning of the round, the Head Hobo draws three Black Cards and chooses one of them. If custom prompts are allowed, the Head Hobo also has the option to write their own."
            checked={draft.czarChoices !== null}
            onChange={(v) =>
              update(
                v
                  ? {
                      czarChoices: { numberOfChoices: 3, custom: false },
                      noHobo: false,
                    }
                  : { czarChoices: null },
              )
            }
          />
          {draft.czarChoices !== null ? (
            <div className="flex flex-col gap-3 pl-6">
              <CheckRow
                label="Allow a custom prompt"
                desc="The Head Hobo can write their own prompt instead of picking one."
                checked={draft.czarChoices.custom}
                onChange={(v) =>
                  update({ czarChoices: { numberOfChoices: 3, custom: v } })
                }
              />
            </div>
          ) : null}
          <CheckRow
            label="The Crackdown"
            desc="At any time, players may trade in a Boner Point to discard their hand and draw a new one."
            checked={draft.reboot !== null}
            onChange={(v) => update({ reboot: v ? 1 : null })}
          />
          <CheckRow
            label="Bushwick"
            desc="At any time, a player may discard a White Card from their hand and draw a new card. When they do this, the discarded card is shown publicly."
            checked={draft.neverHaveIEver}
            onChange={(v) => update({ neverHaveIEver: v })}
          />
          {draft.neverHaveIEver ? (
            <div className="flex flex-col gap-3 pl-6">
              <CheckRow
                label="Allow a custom response"
                desc="When a player Bushwicks, they may write their own replacement White Card — a wildcard — instead of drawing one. Once per game per player."
                checked={draft.bushwickCustom}
                onChange={(v) => update({ bushwickCustom: v })}
              />
            </div>
          ) : null}
          {/*
            Happy Ending is hidden for now. Restore this toggle if the
            final-round haiku is wanted again.
          <CheckRow
            label="Happy Ending"
            desc="When the game ends, the final round is a 'Make a Haiku' Black Card."
            checked={draft.happyEnding}
            onChange={(v) => update({ happyEnding: v })}
          />
          */}
          <CheckRow
            label="Head Hobo's Pick"
            info="Head Hobo"
            desc="The winner of each round becomes the Head Hobo for the next round."
            checked={draft.winnersPick}
            onChange={(v) =>
              update(v ? { winnersPick: true, noHobo: false } : { winnersPick: false })
            }
          />
        </div>
      ) : null}

      {tab === "stages" ? (
        <div className="flex flex-col gap-3">
          <label className="block">
            <span className="mb-1 block text-sm text-purple-200">When a time limit runs out</span>
            <select
              value={draft.timeLimitMode}
              onChange={(e) =>
                update({ timeLimitMode: e.target.value as "Hard" | "Soft" })
              }
              className={fieldClass()}
            >
              <option value="Soft">Soft — ready players can set stragglers away</option>
              <option value="Hard">Hard — stragglers are set away automatically</option>
            </select>
          </label>
          <NumberField
            label="Starting — time for the Head Hobo to pick a prompt (seconds)"
            value={draft.starting}
            min={0}
            max={900}
            hint="Only matters with the Chris Brown Rule. Blank = no limit."
            onCommit={(v) => update({ starting: v })}
          />
          <StageFields
            title="Playing"
            stage={draft.playing}
            onChange={(playing) => update({ playing })}
          />
          <div className="rounded-xl bg-purple-950/60 p-3">
            <CheckRow
              label="Revealing stage"
              desc="When off, the reveal phase is skipped."
              checked={draft.revealing !== null}
              onChange={(v) =>
                update({ revealing: v ? { duration: 45, after: 6 } : null })
              }
            />
            {draft.revealing !== null ? (
              <div className="mt-3">
                <StageFields
                  title="Revealing"
                  stage={draft.revealing}
                  onChange={(revealing) => update({ revealing })}
                />
              </div>
            ) : null}
          </div>
          <StageFields
            title="Judging"
            stage={draft.judging}
            afterHint="Pause on the winning play before the next round."
            onChange={(judging) => update({ judging })}
          />
        </div>
      ) : null}

      {tab === "privacy" ? (
        <div className="flex flex-col gap-3">
          <CheckRow
            label="List as a public game"
            desc="Anyone can find and join it from the Find tab."
            checked={draft.public}
            onChange={(v) => update({ public: v })}
          />
          <CheckRow
            label="Audience mode"
            desc="New joiners watch as spectators instead of playing."
            checked={draft.audienceMode}
            onChange={(v) => update({ audienceMode: v })}
          />
          <div className="rounded-xl bg-purple-950/60 p-3">
            <p className="mb-2 text-sm font-bold text-white">Game password</p>
            {draft.hasPassword && draft.passwordMode !== "remove" ? (
              <p className="mb-2 text-sm text-purple-200">
                A password is set. Joiners need it to get in.
              </p>
            ) : null}
            {draft.passwordMode === "remove" ? (
              <p className="mb-2 text-sm text-yellow-200">
                The password is being removed.
              </p>
            ) : null}
            <input
              type="password"
              className={fieldClass()}
              placeholder={draft.hasPassword ? "New password (blank = keep it)" : "Set a password"}
              value={draft.passwordValue}
              autoComplete="off"
              onChange={(e) =>
                update({ passwordValue: e.target.value, passwordMode: "set" })
              }
            />
            {draft.hasPassword ? (
              <button
                type="button"
                onClick={() =>
                  update({
                    passwordMode: draft.passwordMode === "remove" ? "unchanged" : "remove",
                    passwordValue: "",
                  })
                }
                className="mt-2 rounded-lg border border-red-400/60 px-2.5 py-1 text-xs text-red-200 hover:bg-red-950"
              >
                {draft.passwordMode === "remove" ? "Keep the password" : "Remove password"}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <p className="mt-4 border-t border-purple-800 pt-4 text-xs text-purple-400">
        Changes apply automatically to the live game.
      </p>
      {lastError && !lastError.includes("TestError") ? (
        <ErrorBanner
          messages={[`The server rejected the last change: ${lastError}`]}
          className="mt-3"
        />
      ) : null}
    </section>
  );
}
