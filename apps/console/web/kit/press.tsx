import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { bindOnce, newOnce } from "../api.js";
import { Toasts } from "./toasts.js";

/**
 * One press layer for every console page (#7647). A press is sent at once and runs on its own: its own button alone shows
 * it is on its way, every other button stays live, and several presses run side by side (three Builds in a row go out
 * together). A small tray in the corner says what each one is doing: Sending, then Sent (which fades), or Not sent with
 * Retry. A press belongs to the provider around the pages, not to the page it was pressed on, so leaving the page does
 * not lose it and its toast still reports how it ended.
 *
 * No lock is needed for safety. A press's post carries one one-time value (api.ts `postForm`), kept across its Retry, so
 * the server does it once however often it arrives (src/once.ts): a retry of a press that ran out of time here but was
 * done there is answered "already sent". A new press is a new value. A second press on the very same key while that
 * key is in flight is ignored.
 */

/**
 * How a press ended: done, with the server's words when it said any, or not done, with why. `retry: false` when sending
 * it again cannot help (the server asked a question the page answers in place).
 */
export type Outcome = { ok: true; words?: string | null } | { ok: false; words: string; retry?: false };
/**
 * What a press sends. It gets the press's abort signal, which fires when the press runs out of time and names the
 * press's one-time value to `postForm`: pass it to the one post the press makes. A throw is said as no answer.
 */
export type Send = (signal: AbortSignal) => Promise<Outcome>;

/** A press that has not answered in this long is given up on, and its toast says so with Retry. */
export const PRESS_TIMEOUT_MS = 20_000;
/** How long a Sent toast stays before it fades. */
export const SENT_FADE_MS = 4_000;
/** The most toasts on screen at once: older Sent ones go first. */
export const MOST_TOASTS = 5;

export const TIMED_OUT = `The console did not answer in ${PRESS_TIMEOUT_MS / 1000} seconds. It may still have been done: Retry sends the same press, which is never done twice.`;
export const NO_ANSWER = "The console did not answer.";

export interface Toast {
  id: number;
  key: string;
  label: string;
  state: "sending" | "sent" | "failed";
  words: string | null;
  /** False when a refusal's Retry could not help. */
  retry: boolean;
}

interface Options {
  /**
   * No toast: the press is said in place instead, as a form that keeps what was typed does. Pending and the timeout still
   * hold, and if its page has gone by the time it ends, a toast says how it ended after all, so it never ends unheard.
   */
  quiet?: boolean;
  /** Whether the page that pressed is still on screen: set by `usePress`. */
  owner?: { readonly current: boolean };
}

interface PressApi {
  /** Sends one press, keyed by what was pressed (`build-7601`, `card-12`). Null when that key is already in flight. */
  run: (key: string, label: string, send: Send, options?: Options) => Promise<Outcome | null>;
  /** Whether the press with this key is on its way. */
  pending: (key: string) => boolean;
}

// Only `run` and `pending` are handed to pages: the toasts are the tray's alone, so a toast fading re-draws no page.
const PressContext = createContext<PressApi | null>(null);

/** One press run to its end: its answer, a refusal, a throw, or its time running out, whichever comes first. */
async function settle(send: Send, once: string): Promise<Outcome> {
  const control = new AbortController();
  bindOnce(control.signal, once);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Outcome>((resolve) => {
    timer = setTimeout(() => {
      control.abort();
      resolve({ ok: false, words: TIMED_OUT });
    }, PRESS_TIMEOUT_MS);
  });
  try {
    return await Promise.race([send(control.signal).catch(() => thrown(control.signal)), late]);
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
  const sends = useRef(new Map<number, { key: string; label: string; send: Send; options: Options; once: string }>());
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

  /** Sends a press, with its one-time value: a fresh one, or on Retry the one its first send carried. */
  const start = useCallback(
    async (key: string, label: string, send: Send, options: Options, once: string): Promise<Outcome | null> => {
      if (flying.current.has(key)) return null;
      flying.current.add(key);
      setInFlight(new Set(flying.current));
      const id = next.current++;
      if (!options.quiet) {
        sends.current.set(id, { key, label, send, options, once });
        setToasts((before) => trimmed([...before, { id, key, label, state: "sending", words: null, retry: true }]));
      }
      const outcome = await settle(send, once);
      flying.current.delete(key);
      setInFlight(new Set(flying.current));
      const ended: Toast = { id, key, label, state: outcome.ok ? "sent" : "failed", words: outcome.words ?? null, retry: outcome.ok || outcome.retry !== false };
      const unheard = options.quiet === true && options.owner?.current === false;
      if (unheard) {
        // Its page, which would have said it in place, has gone: its Retry is an ordinary press now.
        sends.current.set(id, { key, label, send, options: {}, once });
        setToasts((before) => trimmed([...before, ended]));
      } else if (!options.quiet) setToasts((before) => before.map((toast) => (toast.id === id ? ended : toast)));
      if (!options.quiet || unheard) {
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
  const run = useCallback((key: string, label: string, send: Send, options: Options = {}) => start(key, label, send, options, newOnce()), [start]);

  const retry = useCallback(
    (id: number) => {
      const sent = sends.current.get(id);
      if (!sent || flying.current.has(sent.key)) return;
      dismiss(id);
      void start(sent.key, sent.label, sent.send, sent.options, sent.once);
    },
    [dismiss, start],
  );

  const pending = useCallback((key: string) => inFlight.has(key), [inFlight]);
  const layer = useMemo(() => ({ run, pending }), [run, pending]);
  return (
    <PressContext.Provider value={layer}>
      {children}
      <Toasts toasts={toasts} onRetry={retry} onDismiss={dismiss} />
    </PressContext.Provider>
  );
}

/** The press layer: `run` a press, and ask whether one is `pending`. Its presses know whether this page is still shown. */
export function usePress(): PressApi {
  const layer = useContext(PressContext);
  if (!layer) throw new Error("usePress needs a PressProvider around it (shell/shell.tsx).");
  const owner = useStillShown();
  return useMemo(() => ({ pending: layer.pending, run: (key: string, label: string, send: Send, options: Options = {}) => layer.run(key, label, send, { ...options, owner }) }), [layer, owner]);
}

/** What a console write may answer in JSON: what came of it, or why it was not done. */
type Said = { notice?: string | null; problem?: string | null } | null;

/**
 * A console write's answer as an outcome, the one rule every press reads its answer by: not done when it was refused
 * or said a problem, with that problem (or the status when it sent none); otherwise done, with its notice.
 */
export function outcomeOf(response: Response, body: Said): Outcome {
  if (response.ok && !body?.problem) return { ok: true, words: body?.notice ?? null };
  return { ok: false, words: body?.problem ?? `The console answered ${response.status}.` };
}

/** A write's answer read once: its JSON body (null when it sent none) and its outcome by `outcomeOf`. */
export async function readAnswer<T extends object>(response: Response): Promise<{ body: T | null; outcome: Outcome }> {
  const body = (await response.json().catch(() => null)) as T | null;
  return { body, outcome: outcomeOf(response, body as Said) };
}

/** Why a press that threw was not done: its time ran out, or the console did not answer. */
export const thrown = (signal: AbortSignal): Outcome => ({ ok: false, words: signal.aborted ? TIMED_OUT : NO_ANSWER });

/**
 * Whether the page that made a press is still on screen. A press outlives its page, so a press that moves the reader
 * (to Work, to a new issue, Back) checks this first: the reader who has gone somewhere else stays there.
 */
export function useStillShown() {
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  return shown;
}
