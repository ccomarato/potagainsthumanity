import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

/**
 * Game-styled replacements for the browser's own message UI —
 * native validation bubbles, confirm() and prompt() dialogs all
 * look like the browser, not the game. Everything the game says
 * about an action the player took goes through here instead:
 * a red "!" badge, dark purple surfaces, our wording.
 */

export function AlertBadge() {
  return (
    <span
      aria-hidden
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-red-600 text-base font-black leading-none text-white"
    >
      !
    </span>
  );
}

/** Inline validation message under a field, with the red badge. */
export function FieldError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <span
      role="alert"
      className="mt-1.5 flex items-center gap-2 rounded-lg border border-red-500/70 bg-red-950/80 px-2.5 py-1.5 text-sm font-semibold text-red-100"
    >
      <AlertBadge />
      {message}
    </span>
  );
}

/** Banner for action errors (server rejections and the like). */
export function ErrorBanner({
  messages,
  className = "",
}: {
  messages: string[];
  className?: string;
}) {
  if (messages.length === 0) return null;
  return (
    <div
      role="alert"
      className={`flex items-start gap-2.5 rounded-xl border border-red-400/60 bg-red-950/70 px-4 py-3 text-sm font-semibold text-red-100 ${className}`}
    >
      <AlertBadge />
      <div className="flex flex-col gap-1">
        {messages.map((message, index) => (
          <p key={index}>{message}</p>
        ))}
      </div>
    </div>
  );
}

interface ConfirmRequest {
  message: string;
  confirmLabel: string;
  resolve: (ok: boolean) => void;
}

interface PromptRequest {
  message: string;
  value: string;
  resolve: () => void;
}

interface GameMessageApi {
  /** Game-styled window.confirm. Resolves true to go ahead. */
  confirm: (message: string, confirmLabel?: string) => Promise<boolean>;
  /** Game-styled window.prompt for copyable text (invite links). */
  showCopyable: (message: string, value: string) => Promise<void>;
}

const GameMessageContext = createContext<GameMessageApi>({
  confirm: async () => false,
  showCopyable: async () => undefined,
});

export const useGameMessage = (): GameMessageApi =>
  useContext(GameMessageContext);

export function GameMessageProvider({ children }: { children: ReactNode }) {
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(
    null,
  );
  const [promptRequest, setPromptRequest] = useState<PromptRequest | null>(
    null,
  );
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);

  const confirm = useCallback(
    (message: string, confirmLabel = "Yes") =>
      new Promise<boolean>((resolve) => {
        setConfirmRequest({ message, confirmLabel, resolve });
      }),
    [],
  );

  const showCopyable = useCallback(
    (message: string, value: string) =>
      new Promise<void>((resolve) => {
        setPromptRequest({ message, value, resolve });
      }),
    [],
  );

  useEffect(() => {
    if (confirmRequest) confirmButtonRef.current?.focus();
  }, [confirmRequest]);

  useEffect(() => {
    if (promptRequest) {
      promptInputRef.current?.focus();
      promptInputRef.current?.select();
    }
  }, [promptRequest]);

  const settleConfirm = (ok: boolean) => {
    confirmRequest?.resolve(ok);
    setConfirmRequest(null);
  };

  const settlePrompt = () => {
    promptRequest?.resolve();
    setPromptRequest(null);
  };

  return (
    <GameMessageContext.Provider value={{ confirm, showCopyable }}>
      {children}
      {confirmRequest ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4"
          onClick={() => settleConfirm(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={confirmRequest.message}
            className="w-full max-w-sm rounded-2xl border border-purple-700 bg-[#2b0066] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") settleConfirm(false);
            }}
          >
            <div className="flex items-start gap-3">
              <AlertBadge />
              <p className="text-base font-semibold text-white">
                {confirmRequest.message}
              </p>
            </div>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => settleConfirm(false)}
                className="flex-1 rounded-xl border border-purple-600 px-4 py-2.5 font-bold text-purple-100 hover:bg-purple-800"
              >
                Cancel
              </button>
              <button
                type="button"
                ref={confirmButtonRef}
                onClick={() => settleConfirm(true)}
                className="flex-1 rounded-xl bg-yellow-300 px-4 py-2.5 font-black text-purple-950 hover:bg-yellow-200"
              >
                {confirmRequest.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {promptRequest ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4"
          onClick={settlePrompt}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={promptRequest.message}
            className="w-full max-w-sm rounded-2xl border border-purple-700 bg-[#2b0066] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") settlePrompt();
            }}
          >
            <p className="text-base font-semibold text-white">
              {promptRequest.message}
            </p>
            <input
              ref={promptInputRef}
              readOnly
              value={promptRequest.value}
              onFocus={(e) => e.target.select()}
              className="mt-3 w-full rounded-xl border border-purple-700 bg-purple-950/60 px-3 py-2 text-sm text-white focus:border-yellow-300 focus:outline-none"
            />
            <button
              type="button"
              onClick={settlePrompt}
              className="mt-4 w-full rounded-xl bg-yellow-300 px-4 py-2.5 font-black text-purple-950 hover:bg-yellow-200"
            >
              Done
            </button>
          </div>
        </div>
      ) : null}
    </GameMessageContext.Provider>
  );
}
