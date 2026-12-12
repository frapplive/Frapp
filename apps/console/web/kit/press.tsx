import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { bindOnce, getJson, newOnce } from "../api.js";
import { Toasts, type Toast } from "./toasts.js";

/**
 * One press layer for every console page (#7647). A press is sent at once and runs on its own: its own button alone shows
 * it is on its way, every other button stays live, and several presses run side by side (three Builds in a row go out
 * together). A press belongs to the provider around the pages, not to the page it was pressed on, so leaving the page does
 * not lose it and its toast still reports how it ended.
 *
 * Every press is optimistic (#7787, Paul 2026-12-11: "if it fails, just tell me when we have confirmation it fails"). Its
 * toast says Sent the moment it is pressed, and fades. It says Not sent, with Retry, only on a confirmed failure: the
 * console answered with a refusal, or its one-time value shows the press never landed. A slow answer is not a failure.
 * After `CHECK_AFTER_MS` with no answer, or when the post throws (a dropped connection, a sleeping tab), the layer asks
 * the console where the press's value stands (`GET /once.json`, src/once.ts `onceState`), backing off, alongside any late
 * answer, and the first to settle it wins: done ends it quietly; never received, once `GIVE_UP_MS` has passed, is Not
 * sent; a failure partway, or no way to tell, is a neutral line with no Retry, since it may have run.
 *
 * No lock is needed for safety. A press's post carries one one-time value (api.ts `postForm`), kept across its Retry, so
 * the server does it once however often it arrives (src/once.ts). A new press is a new value. A second press on the very
 * same key while that key is in flight is ignored.
 */

/**
 * How a press ended: done, with the server's words when it said any, or not done, with why. `retry: false` when sending
 * it again cannot help (the server asked a question the page answers in place). `unconfirmed`: it was sent, but the
 * console could not say how it ended; a page treats it as done, and the tray says to look.
 */
export type Outcome = { ok: true; words?: string | null; unconfirmed?: true } | { ok: false; words: string; retry?: false };
/**
 * What a press sends. It gets the press's signal, which names the press's one-time value to `postForm`: pass it to the
 * one post the press makes. The signal fires only once the layer has settled the press by its value, so the post is never
 * given up on for being slow. A post that throws is settled by its value: rethrow, or `await confirmed(signal)`.
 */
export type Send = (signal: AbortSignal) => Promise<Outcome>;

/** A press that has not answered in this long has its one-time value looked up, quietly. It is never called a failure for it. */
export const CHECK_AFTER_MS = 20_000;
/** How long a press may go unseen by the console before it is called not sent: the server's own give-up (src/tool-keys.ts `PENDING_GIVEN_UP_MS`). */
export const GIVE_UP_MS = 120_000;
/** The first wait between looks at a value, and the longest. */
const LOOK_FIRST_MS = 2_000;
const LOOK_MOST_MS = 10_000;
/** How long a Sent toast stays before it fades. */
export const SENT_FADE_MS = 4_000;
/** The most toasts on screen at once: older Sent ones go first. */
export const MOST_TOASTS = 5;

/** A press the console confirms it never received. Retry carries the same value, so it is never done twice. */
export const NOT_RECEIVED = "It did not reach the console. Retry sends the same press, which is never done twice.";
/** A press the console could not settle: it may have been done. */
export const UNCONFIRMED = "Sent, but the console could not confirm it. Open the page to check before sending it again.";

const DONE: Outcome = { ok: true, words: null };
const NEVER_RECEIVED: Outcome = { ok: false, words: NOT_RECEIVED };
const NOT_CONFIRMED: Outcome = { ok: true, words: UNCONFIRMED, unconfirmed: true };

interface Options {
  /**
   * No toast: the press is said in place instead, as a form that keeps what was typed does. Pending still holds, and if
   * its page has gone by the time it ends, a toast says how it ended after all, so it never ends unheard.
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

/** A press's look-up of its one-time value: started once, it settles the press by what the console says of the value. */
interface Check {
  /** How the value settled the press, once it has: never while the look has not begun. */
  verdict: Promise<Outcome>;
  /** Starts looking (once), and gives how the value settles the press. */
  begin: () => Promise<Outcome>;
  /** Stops looking: the press was settled by its answer. */
  stop: () => void;
}

/** Each press's look-up, by its signal, so a page whose post threw can wait for it (`confirmed`). */
const checks = new WeakMap<AbortSignal, Check>();

/** The look-up of `once`'s state, for the press whose signal `control` fires once it has settled. */
function lookUp(control: AbortController, once: string, startedAt: number): Check {
  let begun = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = LOOK_FIRST_MS;
  let settle: (outcome: Outcome) => void = () => {};
  const verdict = new Promise<Outcome>((resolve) => (settle = resolve));
  const end = (outcome: Outcome) => {
    stopped = true;
    settle(outcome);
    // The post, if it is still out, ends now with the press settled: its page reads how by `confirmed`.
    control.abort();
  };
  const look = async () => {
    if (stopped) return;
    let state: string | null = null;
    try {
      state = (await getJson<{ state: string }>(`/once.json?value=${encodeURIComponent(once)}`)).state;
    } catch {
      // No answer to the look either: looked at again, and past the give-up the press is said as not confirmed.
    }
    if (stopped) return;
    const over = Date.now() - startedAt > GIVE_UP_MS;
    if (state === "done") return end(DONE);
    if (state === "unknown") return end(NOT_CONFIRMED);
    if (state === "none" && over) return end(NEVER_RECEIVED);
    // Pending is given up on by the server itself, which then reads unknown; a look that never answers is not a failure.
    if (over && (state === null || Date.now() - startedAt > GIVE_UP_MS + LOOK_MOST_MS * 6)) return end(NOT_CONFIRMED);
    timer = setTimeout(() => void look(), wait);
    wait = Math.min(wait * 1.5, LOOK_MOST_MS);
  };
  return {
    verdict,
    begin() {
      if (!begun && !stopped) {
        begun = true;
        void look();
      }
      return verdict;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

/**
 * How a press whose post threw ended, settled by its one-time value (#7787): done, never received, or not confirmed.
 * A page's catch awaits it in place of calling the press failed. A signal that is no press's is said as not confirmed.
 */
export function confirmed(signal: AbortSignal): Promise<Outcome> {
  return checks.get(signal)?.begin() ?? Promise.resolve(NOT_CONFIRMED);
}

/** One press run to its end: its answer, or what its one-time value says once the answer is slow or the post threw. */
async function settle(send: Send, once: string): Promise<Outcome> {
  const control = new AbortController();
  bindOnce(control.signal, once);
  const check = lookUp(control, once, Date.now());
  checks.set(control.signal, check);
  const timer = setTimeout(() => void check.begin(), CHECK_AFTER_MS);
  try {
    return await Promise.race([send(control.signal).catch(() => check.begin()), check.verdict]);
  } finally {
    clearTimeout(timer);
    check.stop();
  }
}

/** Keeps the newest toasts, dropping the oldest Sent ones first, then the oldest unconfirmed, then the oldest refusals. */
export function trimmed(toasts: readonly Toast[]): Toast[] {
  const kept = [...toasts];
  for (const state of ["sent", "unconfirmed", "failed"] as const) {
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

  /** Puts a toast on the tray, over the one with its id while that is still shown, else as the newest; clears its fade. */
  const land = useCallback((toast: Toast) => {
    const fade = fades.current.get(toast.id);
    if (fade) clearTimeout(fade);
    fades.current.delete(toast.id);
    setToasts((before) => (before.some((one) => one.id === toast.id) ? before.map((one) => (one.id === toast.id ? toast : one)) : trimmed([...before, toast])));
  }, []);
  const fadeLater = useCallback(
    (id: number) =>
      fades.current.set(
        id,
        setTimeout(() => dismiss(id), SENT_FADE_MS),
      ),
    [dismiss],
  );

  /**
   * Sends a press, with its one-time value: a fresh one, or on Retry the one its first send carried. Its toast says Sent
   * at once and fades; it changes only when the press's end says more: the server's words, not confirmed, or not sent.
   */
  const start = useCallback(
    async (key: string, label: string, send: Send, options: Options, once: string): Promise<Outcome | null> => {
      if (flying.current.has(key)) return null;
      flying.current.add(key);
      setInFlight(new Set(flying.current));
      const id = next.current++;
      if (!options.quiet) {
        land({ id, key, label, state: "sent", words: null, retry: false });
        fadeLater(id);
      }
      const outcome = await settle(send, once);
      flying.current.delete(key);
      setInFlight(new Set(flying.current));
      const unheard = options.quiet === true && options.owner?.current === false;
      if (options.quiet && !unheard) return outcome;
      if (!outcome.ok) {
        // Kept for Retry, which carries the same value; and, from a quiet press whose page has gone, as an ordinary press.
        sends.current.set(id, { key, label, send, options: unheard ? {} : options, once });
        land({ id, key, label, state: "failed", words: outcome.words, retry: outcome.retry !== false });
      } else if (outcome.unconfirmed) {
        land({ id, key, label, state: "unconfirmed", words: outcome.words ?? null, retry: false });
      } else if (outcome.words || unheard) {
        // The server's words (where a build went in line, what it could not do) are worth reading: shown, then faded.
        land({ id, key, label, state: "sent", words: outcome.words ?? null, retry: false });
        fadeLater(id);
      }
      return outcome;
    },
    [land, fadeLater],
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
