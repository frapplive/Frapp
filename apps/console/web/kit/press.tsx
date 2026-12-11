import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Toasts } from "./toasts.js";

/**
 * One press layer for every console page (#7647). A press is sent at once and runs on its own: its own button alone shows
 * it is on its way, every other button stays live, and several presses run side by side (three Builds in a row go out
 * together). A small tray in the corner says what each one is doing: Sending, then Sent (which fades), or Not sent with
 * Retry. A press belongs to the provider around the pages, not to the page it was pressed on, so leaving the page does
 * not lose it and its toast still reports how it ended.
 *
 * No lock is needed for safety: every write carries a fresh one-time value (api.ts `postForm`), so the server does a
 * press once however often it arrives. A second press on the very same key while that key is in flight is ignored.
 */

/** How a press ended: done, with the server's words when it said any, or not done, with why. */
export type Outcome = { ok: true; words?: string | null } | { ok: false; words: string };
/** What a press sends. It gets the press's abort signal, which fires when the press runs out of time. */
export type Send = (signal: AbortSignal) => Promise<Outcome>;

/** A press that has not answered in this long is given up on, and its toast says so with Retry. */
export const PRESS_TIMEOUT_MS = 20_000;
/** How long a Sent toast stays before it fades. */
export const SENT_FADE_MS = 4_000;
/** The most toasts on screen at once: older Sent ones go first. */
export const MOST_TOASTS = 5;

export const TIMED_OUT = "The console did not answer in 20 seconds.";
export const NO_ANSWER = "The console did not answer.";

export interface Toast {
  id: number;
  key: string;
  label: string;
  state: "sending" | "sent" | "failed";
  words: string | null;
}

interface Options {
  /** No toast: the press is said in place instead, as a form that keeps what was typed does. Pending and the timeout still hold. */
  quiet?: boolean;
}

interface PressApi {
  /** Sends one press, keyed by what was pressed (`build-7601`, `card-12`). Null when that key is already in flight. */
  run: (key: string, label: string, send: Send, options?: Options) => Promise<Outcome | null>;
  /** Whether the press with this key is on its way. */
  pending: (key: string) => boolean;
}

interface Layer extends PressApi {
  toasts: readonly Toast[];
  retry: (id: number) => void;
  dismiss: (id: number) => void;
}

const PressContext = createContext<Layer | null>(null);

/** One press run to its end: its answer, a refusal, a throw, or its time running out, whichever comes first. */
async function settle(send: Send): Promise<Outcome> {
  const control = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Outcome>((resolve) => {
    timer = setTimeout(() => {
      control.abort();
      resolve({ ok: false, words: TIMED_OUT });
    }, PRESS_TIMEOUT_MS);
  });
  try {
    return await Promise.race([send(control.signal).catch((): Outcome => ({ ok: false, words: control.signal.aborted ? TIMED_OUT : NO_ANSWER })), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Keeps the newest toasts, dropping the oldest Sent ones first, then the oldest refusals; one still sending stays. */
export function trimmed(toasts: readonly Toast[]): Toast[] {
  const kept = [...toasts];
  for (const state of ["sent", "failed"] as const) {
    while (kept.length > MOST_TOASTS) {
      const at = kept.findIndex((toast) => toast.state === state);
      if (at < 0) break;
      kept.splice(at, 1);
    }
  }
  return kept;
}

/** Mounted once around every page (shell/shell.tsx), with the toast tray. */
export function PressProvider({ children }: { children: ReactNode }) {
  const [inFlight, setInFlight] = useState<ReadonlySet<string>>(new Set());
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  // What each toast's press sent, for Retry; and the keys in flight, read synchronously so a double click sends once.
  const sends = useRef(new Map<number, { key: string; label: string; send: Send; options: Options }>());
  const flying = useRef(new Set<string>());
  const fades = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const next = useRef(1);

  const dismiss = useCallback((id: number) => {
    sends.current.delete(id);
    const fade = fades.current.get(id);
    if (fade) clearTimeout(fade);
    fades.current.delete(id);
    setToasts((before) => before.filter((toast) => toast.id !== id));
  }, []);

  useEffect(
    () => () => {
      for (const fade of fades.current.values()) clearTimeout(fade);
    },
    [],
  );

  const run = useCallback(
    async (key: string, label: string, send: Send, options: Options = {}): Promise<Outcome | null> => {
      if (flying.current.has(key)) return null;
      flying.current.add(key);
      setInFlight(new Set(flying.current));
      const id = next.current++;
      if (!options.quiet) {
        sends.current.set(id, { key, label, send, options });
        setToasts((before) => trimmed([...before, { id, key, label, state: "sending", words: null }]));
      }
      const outcome = await settle(send);
      flying.current.delete(key);
      setInFlight(new Set(flying.current));
      if (!options.quiet) {
        setToasts((before) => before.map((toast) => (toast.id === id ? { ...toast, state: outcome.ok ? "sent" : "failed", words: outcome.words ?? null } : toast)));
        if (outcome.ok) {
          sends.current.delete(id);
          fades.current.set(
            id,
            setTimeout(() => dismiss(id), SENT_FADE_MS),
          );
        }
      }
      return outcome;
    },
    [dismiss],
  );

  const retry = useCallback(
    (id: number) => {
      const sent = sends.current.get(id);
      if (!sent || flying.current.has(sent.key)) return;
      dismiss(id);
      void run(sent.key, sent.label, sent.send, sent.options);
    },
    [dismiss, run],
  );

  const pending = useCallback((key: string) => inFlight.has(key), [inFlight]);
  const layer = useMemo(() => ({ run, pending, toasts, retry, dismiss }), [run, pending, toasts, retry, dismiss]);
  return (
    <PressContext.Provider value={layer}>
      {children}
      <Toasts toasts={toasts} onRetry={retry} onDismiss={dismiss} />
    </PressContext.Provider>
  );
}

/** The press layer: `run` a press, and ask whether one is `pending`. */
export function usePress(): PressApi {
  const layer = useContext(PressContext);
  if (!layer) throw new Error("usePress needs a PressProvider around it (shell/shell.tsx).");
  return layer;
}

/**
 * A console write's answer as an outcome: ok with its notice, or not done with its problem (or the status when it sent
 * none). `body` is the JSON the server answered, read once by the caller when it needs more of it.
 */
export function outcomeOf(response: Response, body: { notice?: string | null; problem?: string | null } | null): Outcome {
  if (response.ok) return { ok: true, words: body?.notice ?? null };
  return { ok: false, words: body?.problem ?? `The console answered ${response.status}.` };
}
