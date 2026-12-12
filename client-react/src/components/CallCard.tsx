import type { CallCard, CallPart } from "../types";

/**
 * Render a call card's parts. Plain text and styled text render as
 * text; slots render as a dashed blank. Slot indices come from the
 * server — a call can reuse a slot index, so the blank shows the
 * slot number when there is more than one distinct slot.
 *
 * The text shown here is live data from the server, not text baked
 * into this client. This scaffold ships no deck card text of its own.
 */
export function CallCardView({
  call,
  compact = false,
  className = "",
}: {
  call: CallCard;
  compact?: boolean;
  className?: string;
}) {
  const slotIndices = new Set<number>();
  for (const line of call.parts) {
    for (const part of line) {
      if (typeof part === "object" && !("text" in part) && part.index !== undefined) {
        slotIndices.add(part.index);
      }
    }
  }
  const multiSlot = slotIndices.size > 1;

  const isSlot = (part: CallPart): boolean =>
    typeof part === "object" && !("text" in part);

  const textOf = (part: CallPart): string | null =>
    typeof part === "string" ? part : "text" in part ? part.text : null;

  const renderText = (part: CallPart, text: string, key: string) =>
    typeof part === "object" && "text" in part && part.style === "Strong" ? (
      <strong key={key}>{text}</strong>
    ) : typeof part === "object" && "text" in part && part.style === "Em" ? (
      <em key={key}>{text}</em>
    ) : (
      <span key={key}>{text}</span>
    );

  const renderSlot = (part: CallPart, key: string, gluedRight: boolean) => (
    <span
      key={key}
      className={`${
        gluedRight ? "ml-1" : "mx-1"
      } inline-block min-w-16 rounded border-2 border-dashed border-yellow-300 bg-yellow-300/10 px-2 py-0.5 text-center align-middle text-sm font-bold text-yellow-200`}
    >
      {multiSlot && typeof part === "object" && !("text" in part) && part.index !== undefined
        ? `Blank ${part.index + 1}`
        : "Blank"}
    </span>
  );

  // Render one line of parts, gluing punctuation to the blank it
  // touches: closing punctuation right after a blank (the "." in
  // "caused by ____.") and opening punctuation right before one
  // (the quote in "\u201c____\u201d") are kept on the same line as
  // the blank, so a period or quote never ends up alone on a line.
  const renderLine = (line: CallPart[]) => {
    const out: React.ReactNode[] = [];
    for (let j = 0; j < line.length; j++) {
      const part = line[j];
      if (isSlot(part)) {
        const next = line[j + 1];
        const nextText = next !== undefined ? textOf(next) : null;
        const closing = nextText?.match(/^[.,!?;:'"\u2019\u201d)\]]+/);
        if (next !== undefined && nextText !== null && closing) {
          out.push(
            <span key={`g${j}`} className="whitespace-nowrap">
              {renderSlot(part, `s${j}`, true)}
              {renderText(next, closing[0], `p${j}`)}
            </span>,
          );
          const rest = nextText.slice(closing[0].length);
          if (rest) out.push(renderText(next, rest, `r${j}`));
          j++;
        } else {
          out.push(renderSlot(part, `s${j}`, false));
        }
        continue;
      }
      const text = textOf(part);
      if (text === null) continue;
      const next = line[j + 1];
      const opening = text.match(/["'\u2018\u201c(\[]+$/);
      if (next !== undefined && isSlot(next) && opening && opening[0].length < text.length) {
        out.push(renderText(part, text.slice(0, -opening[0].length), `t${j}`));
        out.push(
          <span key={`g${j}`} className="whitespace-nowrap">
            {renderText(part, opening[0], `p${j}`)}
            {renderSlot(next, `s${j}`, false)}
          </span>,
        );
        j++;
      } else {
        out.push(renderText(part, text, `t${j}`));
      }
    }
    return out;
  };

  return (
    <div
      className={`rounded-2xl bg-gradient-to-b from-[#6d28b8] to-[#4c1d95] shadow-lg ${
        compact ? "p-3 text-base sm:p-4 sm:text-lg" : "p-4 text-lg sm:p-5 sm:text-xl"
      } font-black leading-snug text-white ${className}`}
    >
      {call.parts.map((line, i) => (
        <p key={i} className="mb-1 last:mb-0">
          {renderLine(line)}
        </p>
      ))}
    </div>
  );
}

/** Count the distinct slots on a call (how many responses it takes). */
export function slotCount(call: CallCard): number {
  const indices = new Set<number>();
  let next = 0;
  for (const line of call.parts) {
    for (const part of line) {
      if (typeof part === "object" && !("text" in part)) {
        indices.add(part.index !== undefined ? part.index : next++);
      }
    }
  }
  return indices.size;
}
