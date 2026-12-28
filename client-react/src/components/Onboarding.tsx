import { useRef, useState, type ReactNode } from "react";

/**
 * First-time onboarding (item 3): contextual hints shown once
 * ever, a tap-for-definition glossary, and an optional guided
 * tutorial. Hints remember dismissal in localStorage.
 */

export type HintId = "submit" | "headHobo" | "judging" | "bushwick" | "virtual";

const HINT_TEXT: Record<HintId, string> = {
  submit: "Pick the White Card that best completes the Black Card.",
  headHobo: "You're the Head Hobo — you judge this round. Pick the funniest.",
  judging: "The Head Hobo picks a winner. That player gets a Boner Point.",
  bushwick: "Bushwick: discard a card you hate for a new one — everyone sees what you tossed.",
  virtual: "Virtual players are computer opponents with personalities.",
};

const hintKey = (id: HintId): string => `pot-hint-seen-${id}`;

export const hintSeen = (id: HintId): boolean => {
  try {
    return window.localStorage.getItem(hintKey(id)) === "1";
  } catch {
    return false;
  }
};

const markHintSeen = (id: HintId): void => {
  try {
    window.localStorage.setItem(hintKey(id), "1");
  } catch {
    // Private mode etc.: the hint may show again next time.
  }
};

/** One-line contextual hint; dismissing it hides it forever. */
export function Hint({ id }: { id: HintId }) {
  const [dismissed, setDismissed] = useState(() => hintSeen(id));
  if (dismissed) return null;
  return (
    <div
      role="note"
      className="flex items-center gap-2 rounded-2xl border border-yellow-300/60 bg-[#290062]/90 px-4 py-2.5 text-sm font-bold text-purple-50 shadow-lg"
    >
      <span aria-hidden className="shrink-0 text-yellow-300">
        💡
      </span>
      <span className="min-w-0 flex-1">{HINT_TEXT[id]}</span>
      <button
        type="button"
        aria-label="Dismiss hint"
        onClick={() => {
          markHintSeen(id);
          setDismissed(true);
        }}
        className="shrink-0 rounded-full px-2 py-0.5 font-black text-yellow-300 hover:bg-purple-800"
      >
        ×
      </button>
    </div>
  );
}

export const GLOSSARY: Record<string, string> = {
  "Head Hobo":
    "The judge for the round. Everyone else plays a White Card; the Head Hobo picks the funniest and that player scores.",
  Bushwick:
    "At any time, discard a White Card from your hand and draw a replacement. The discarded card is shown publicly.",
  "Boner Point":
    "A point. Win a round, get a Boner Point. First to the target score wins the game.",
  "Virtual players":
    "Computer opponents with personalities. They play cards, judge rounds, and talk trash in chat.",
};

/** Small circled-i that shows a glossary definition when tapped. */
export function InfoTip({ term, align, dark }: { term: string; align?: "right"; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const definition = GLOSSARY[term];
  if (!definition) return null;
  return (
    <span className="relative -top-[0.45em] inline-block whitespace-nowrap align-baseline">
      <button
        type="button"
        aria-label={`What is ${term}?`}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((value) => !value);
        }}
        className={`ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full border text-[10px] font-black italic leading-none ${dark ? "border-purple-950/50 text-purple-950/70 hover:border-purple-950 hover:text-purple-950" : "border-purple-400/60 text-purple-300/80 hover:border-yellow-300 hover:text-yellow-300"}`}
      >
        i
      </button>
      {open ? (
        <span className={`absolute top-full z-50 mt-1.5 block w-56 rounded-xl border border-purple-600 bg-purple-950 px-3 py-2 text-left text-xs font-bold normal-case leading-snug text-purple-100 shadow-2xl ${align === "right" ? "right-0" : "left-1/2 -translate-x-1/2"}`}>
          <span className="mb-0.5 block font-black text-yellow-300">{term}</span>
          {definition}
        </span>
      ) : null}
    </span>
  );
}


interface TutorialScreen {
  title: string;
  body: ReactNode;
  visual: React.ReactNode;
  /** Render the visual below the title/body (the settings list). */
  visualAfter?: boolean;
}

const blackCard = (text: string) => (
  <div className="mx-auto w-44 -rotate-2 rounded-2xl bg-gradient-to-b from-[#6d28b8] to-[#4c1d95] p-4 shadow-2xl">
    <p className="text-lg font-black leading-snug text-white">
      {text.split("____").map((chunk, i, all) => (
        <span key={i}>
          {chunk}
          {i < all.length - 1 ? (
            <span className="mx-0.5 inline-block w-14 border-b-4 border-yellow-300 align-baseline">
              {"\u00a0"}
            </span>
          ) : null}
        </span>
      ))}
    </p>
  </div>
);

const whiteCard = (text: string) => (
  <div className="mx-auto w-44 rotate-2 rounded-2xl bg-white p-4 shadow-2xl">
    <p className="text-lg font-black leading-snug text-purple-950">{text}</p>
  </div>
);


const SETTINGS: [string, string][] = [
  ["The Crackdown", "Trade a Boner Point to dump your hand and draw fresh."],
  ["Decks", "Select which card decks are in the game."],
  ["Time limits", "Clocks for playing, revealing, and judging; soft or hard when time runs out."],
  ["Privacy", "Public listing, audience mode, and a game password."],
];

const settingsList = (
  <ul className="w-full space-y-1.5 text-left text-base leading-snug text-purple-100">
    {SETTINGS.map(([name, desc]) => (
      <li key={name}>
        <span className="font-black text-yellow-300">{name}:</span> {desc}
      </li>
    ))}
  </ul>
);

const SCREENS: TutorialScreen[] = [
  {
    title: "The lobby",
    body: "Create a game and you land in the waiting room with a join code. Tap Copy invite link and send it to your friends — they tap the link to join, or enter the code on the Join tab. Start whenever you're ready; virtual players can fill empty seats.",
    visual: (
      <div className="rounded-2xl bg-purple-950/70 px-6 py-4 text-center shadow-2xl">
        <p className="text-xs font-black uppercase tracking-[0.3em] text-yellow-300">
          Join code
        </p>
        <p className="mt-1 text-4xl font-black tracking-[0.2em] text-white">H0B0</p>
      </div>
    ),
  },
  {
    title: "The Black Card",
    body: "Every round starts with a Black Card — a question or a fill-in-the-blank. This is the prompt everyone answers.",
    visual: blackCard("The secret ingredient is ____."),
  },
  {
    title: "Your hand",
    body: "You hold ten White Cards. Pick the one that best completes the Black Card and tap it to play. Funniest wins, not most sensible.",
    visual: whiteCard("A disappointing birthday party."),
  },
  {
    title: "The Head Hobo judges",
    body: <>One player each round is the <em className="text-yellow-300">Head Hobo</em>. They don't play a card — they read everyone's answers and pick the winner.</>,
    visual: (
      <div className="text-center text-6xl" aria-hidden>
        ★
      </div>
    ),
  },
  {
    title: "#NoHobo",
    body: <>Turn on <em className="text-yellow-300">#NoHobo</em> in the game settings and there is no Head Hobo at all: everyone plays a White Card every round, then players and spectators vote with their likes. The most-liked play wins the Boner Point — a tie means nobody scores.</>,
    visual: (
      <div className="text-center text-6xl" aria-hidden>
        👍
      </div>
    ),
  },
  {
    title: "Chris Brown Rule",
    body: <>Turn on the <em className="text-yellow-300">Chris Brown Rule</em> in the game settings and the Head Hobo starts each round by drawing three Black Cards and choosing which one everyone answers. If custom prompts are allowed, the Head Hobo can also write their own.</>,
    visual: (
      <div className="flex items-center justify-center gap-2" aria-hidden>
        <div className="h-20 w-14 -rotate-6 rounded-xl bg-gradient-to-b from-[#6d28b8] to-[#4c1d95] shadow-2xl" />
        <div className="h-20 w-14 rounded-xl bg-gradient-to-b from-[#6d28b8] to-[#4c1d95] shadow-2xl ring-2 ring-yellow-300" />
        <div className="h-20 w-14 rotate-6 rounded-xl bg-gradient-to-b from-[#6d28b8] to-[#4c1d95] shadow-2xl" />
      </div>
    ),
  },
  {
    title: "Boner Points",
    body: <>Win a round, get a <em className="text-yellow-300">Boner Point</em>. First player to the target score wins the game and the glory.</>,
    visual: (
      <div className="text-center text-6xl" aria-hidden>
        🏆
      </div>
    ),
  },
  {
    title: "Bushwick",
    body: <>Stuck with a card you hate? <em className="text-yellow-300">Bushwick it</em>: discard it and draw a replacement, any time. The catch — everyone sees what you tossed.</>,
    visual: whiteCard("This card. Discard this card."),
  },

  {
    title: "Virtual players",
    body: <>Short on humans? Virtual players fill the table — computer opponents with personalities who play, judge, and talk trash in chat. They are configurable via the <em className="text-yellow-300">Retard in Boy's Room</em> rule in the game settings.</>,
    visual: (
      <div className="text-center text-6xl" aria-hidden>
        🤖
      </div>
    ),
  },
  {
    title: "Other Optional Settings",
    body: "The game owner can also change these in the settings panel, any time:",
    visual: settingsList,
    visualAfter: true,
  },
];

/**
 * Optional guided tutorial: swipeable cards, skippable anytime,
 * ending with Create / Join actions.
 */
export function Tutorial({
  onClose,
  onCreate,
  onJoin,
}: {
  onClose: () => void;
  onCreate: () => void;
  onJoin: () => void;
}) {
  const [index, setIndex] = useState(0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const last = index === SCREENS.length - 1;

  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(SCREENS.length - 1, next));
    setIndex(clamped);
    scrollerRef.current?.scrollTo({
      left: clamped * scrollerRef.current.clientWidth,
      behavior: "smooth",
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="How to play"
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-purple-700 bg-[#290062] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "ArrowRight") goTo(index + 1);
          if (e.key === "ArrowLeft") goTo(index - 1);
        }}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-black text-white">How to play</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-purple-500 px-3 py-1 text-sm font-bold text-purple-100 hover:bg-purple-800"
          >
            Skip
          </button>
        </div>
        <div
          ref={scrollerRef}
          className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.clientWidth > 0) {
              setIndex(Math.round(el.scrollLeft / el.clientWidth));
            }
          }}
        >
          {SCREENS.map((screen) => (
            <section
              key={screen.title}
              className="flex w-full shrink-0 snap-center flex-col gap-4 px-1 py-2"
            >
              {screen.visualAfter ? null : (
                <div className="flex min-h-44 items-center justify-center">
                  {screen.visual}
                </div>
              )}
              <h3 className="text-center text-xl font-black text-yellow-300">
                {screen.title}
              </h3>
              <p className="text-center font-bold text-purple-100">
                {screen.body}
              </p>
              {screen.visualAfter ? screen.visual : null}
            </section>
          ))}
        </div>
        <div
          className="mt-4 flex justify-center gap-1.5"
          aria-label={`Step ${index + 1} of ${SCREENS.length}`}
        >
          {SCREENS.map((screen, i) => (
            <button
              key={screen.title}
              type="button"
              aria-label={`Go to ${screen.title}`}
              onClick={() => goTo(i)}
              className={`h-2.5 w-2.5 rounded-full ${i === index ? "bg-yellow-300" : "bg-purple-600"}`}
            />
          ))}
        </div>
        {last ? (
          <div className="mt-5 flex gap-2">
            <button
              type="button"
              onClick={onCreate}
              className="flex-1 rounded-xl bg-yellow-300 px-4 py-3 font-black text-purple-950 hover:bg-yellow-200"
            >
              Create a game
            </button>
            <button
              type="button"
              onClick={onJoin}
              className="flex-1 rounded-xl border border-purple-500 px-4 py-3 font-black text-purple-100 hover:bg-purple-800"
            >
              Join a game
            </button>
          </div>
        ) : (
          <div className="mt-5 flex gap-2">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => goTo(index - 1)}
              className="rounded-xl border border-purple-500 px-4 py-3 font-black text-purple-100 hover:bg-purple-800 disabled:opacity-40"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => goTo(index + 1)}
              className="flex-1 rounded-xl bg-yellow-300 px-4 py-3 font-black text-purple-950 hover:bg-yellow-200"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
