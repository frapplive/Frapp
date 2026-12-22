"use client";

import * as RadixToast from "@radix-ui/react-toast";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { tellWith } from "@repo/hooks/use-failure-line";
import { useFailureOver } from "@repo/hooks/use-failure-over";
import { useSecondMove } from "@repo/hooks/use-second-move";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { timing } from "@repo/theme/tokens";
import {
  CONTROL_WORDS,
  ERROR_CARD_WORDS,
  TOAST_UNDO_WORD,
  toastSpokenLine,
} from "@repo/validation";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { IconButton } from "./icon-button";
import { pressAttributes } from "./press-name";
import { S } from "./symbol";
import { isTextEntry } from "./text-entry";

/**
 * A toast: one solid floating line at the bottom of the window, above
 * the composer where there is one (`useFootCleared`), for something that has just left the screen ("Deleted", "Moved to Minutes"),
 * with at most one action, usually Undo.
 *
 * It is never the only sign of a success the screen itself could show
 * (P4.7), and never a stack: a new one replaces the one showing. It leaves
 * on its own after five seconds and waits while it is hovered or focused;
 * a `lasting` one stays until its Dismiss is pressed.
 *
 * Something the member did that failed is an error toast (`errorToast`,
 * Paul, 2026-12-21, #8544), the phone's on web: the problem symbol in the
 * bad colour, one line saying what failed and why, Try again only where
 * trying again can work. It stays until it is acted on or closed, or until
 * the failure clears and its caller takes it down (`dismissToast(id)`), and
 * comes down on the second move to another page. A thing still on screen
 * that failed keeps its own mark too; a page that couldn't load keeps its
 * error card, and a field check stays beside its field.
 *
 * A screen reader hears it the way the phone says it, in one line
 * (`toastSpokenLine`): "Deleted. Undo available."
 *
 * An Undo (`TOAST_UNDO_WORD`) is also Ctrl+Z, or ⌘Z on a Mac, for
 * `UNDO_KEY_MS` after it was offered, whether or not its toast still shows
 * (Paul, 2026-12-15: "CANT control z or undo"). Only the newest Undo is
 * reachable, it runs once, and a key pressed in a box that takes typing is
 * the box's own undo.
 */
export type ToastMessage = {
  /** What happened, in a few words. No full stop needed for one word. */
  line: string;
  /**
   * The name it is recorded under when it shows (#8313), when the line is
   * built at runtime (a member's name, a reason). Fixed wording needs none:
   * the line is the name (`press-name.ts`).
   */
  track?: string;
  /** The one action it offers, and what pressing it does. */
  action?: { label: string; track?: string; onAction: () => void };
  /**
   * Stays until its Dismiss is pressed, rather than leaving after five
   * seconds: for an outcome nobody could piece together later ("Couldn't
   * confirm the event was created"), which, missed, gets the thing made
   * twice.
   */
  lasting?: boolean;
  /** Something the member did failed: see `errorToast`. */
  tone?: "error";
};

type Shown = ToastMessage & { id: number };

let current: Shown | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

/** How long Ctrl+Z still reaches the newest Undo. */
export const UNDO_KEY_MS = timing.undoKey;

/** The newest Undo offered, while Ctrl+Z may still run it. */
let lastUndo: { id: number; at: number; run: () => void } | null = null;

function publish(next: Shown | null) {
  current = next;
  for (const listener of listeners) listener();
}

/**
 * Shows a toast from anywhere in the new tree. Returns its id, for taking
 * down that one toast once what it says is over (`dismissToast`).
 */
export function toast(message: ToastMessage): number {
  captureUiEvent("toast-shown", {
    toast: message.track ?? message.line,
    tone: message.tone ?? (message.action ? "action" : "plain"),
  });
  const id = nextId++;
  const action = message.action;
  if (action?.label === TOAST_UNDO_WORD) {
    // Pressed or keyed, an Undo runs once.
    const once = () => {
      if (lastUndo?.id === id) lastUndo = null;
      action.onAction();
    };
    lastUndo = { id, at: Date.now(), run: once };
    publish({ ...message, id, action: { ...action, onAction: once } });
    return id;
  }
  // A newer toast says something else happened since: Ctrl+Z no longer
  // reaches back past it to an Undo no longer on screen.
  lastUndo = null;
  publish({ ...message, id });
  return id;
}

/**
 * Says that something the member did failed: one line, what then why
 * (`toastLine`), with Try again when `retry` is given, which only a failure
 * that trying again can fix should be. Returns its id, so the caller can
 * take it down once the failure clears by itself.
 */
export function errorToast(message: {
  line: string;
  track?: string;
  retry?: () => void;
  /** Stays through any number of moves: it holds words kept nowhere else. */
  lasting?: boolean;
}): number {
  return toast({
    line: message.line,
    track: message.track,
    tone: "error",
    lasting: message.lasting,
    action: message.retry
      ? {
          label: ERROR_CARD_WORDS.retry,
          track: `${message.track ?? message.line}: try again`,
          onAction: message.retry,
        }
      : undefined,
  });
}

/**
 * How a shared hook says that something is done or that it failed
 * (`tellWith`): a plain toast, or the error toast.
 */
export const { tellAs, tellNoticeAs } = tellWith({ toast, errorToast });

/**
 * Takes the showing toast down (a test, or the thing it was about is back).
 * With an id, only that toast: one that has since been replaced stays.
 * Whether it took one down.
 */
export function dismissToast(id?: number): boolean {
  if (id !== undefined && current?.id !== id) return false;
  publish(null);
  return true;
}

/**
 * Runs the newest Undo, if one was offered in the last `UNDO_KEY_MS` and
 * hasn't run. Whether it ran: the key's default is left alone when not.
 */
export function runLastUndo(now: number = Date.now()): boolean {
  const undo = lastUndo;
  if (!undo || now - undo.at > UNDO_KEY_MS) return false;
  lastUndo = null;
  // Its toast, if it still shows, is about something now taken back.
  if (current?.id === undo.id) publish(null);
  undo.run();
  return true;
}

/** Forgets the Undo Ctrl+Z would run (a test's clean slate). */
export function forgetLastUndo(): void {
  lastUndo = null;
}

/**
 * Screens that keep Ctrl+Z for their own undo (the backwork box editor),
 * mounted now. While one is, the key is theirs alone.
 */
let undoKeyOwners = 0;

/** Keeps Ctrl+Z for this screen's own undo while it is mounted. */
export function useOwnUndoKey(): void {
  useEffect(() => {
    undoKeyOwners += 1;
    return () => {
      undoKeyOwners -= 1;
    };
  }, []);
}

/**
 * Ctrl+Z, or ⌘Z on a Mac, with nothing else held. Modifiers first: Chrome's
 * autofill sends a keydown with no `key`. The key's place (`code`) counts
 * when its letter isn't a Latin one, so a Greek or Russian layout works too.
 */
function isUndoKey(event: KeyboardEvent): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) {
    return false;
  }
  const key = event.key?.toLowerCase() ?? "";
  return key === "z" || (!/^[a-z]$/.test(key) && event.code === "KeyZ");
}

function onUndoKey(event: KeyboardEvent) {
  if (event.defaultPrevented || !isUndoKey(event)) return;
  if (undoKeyOwners > 0 || isTextEntry(event.target)) return;
  if (runLastUndo()) event.preventDefault();
}

/**
 * Takes down the error toast said under `track` (its line, when it has none),
 * if that is what shows: the member does the same thing again, or it has gone
 * through with nothing to say, so what failed is over.
 */
export function clearFailure(track: string): void {
  if (current?.tone !== "error") return;
  if ((current.track ?? current.line) === track) publish(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Mounted once, by the Window. */
export function Toaster() {
  const shown = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  useEffect(() => {
    window.addEventListener("keydown", onUndoKey);
    return () => window.removeEventListener("keydown", onUndoKey);
  }, []);
  const error = shown?.tone === "error";
  const pathname = usePathname();
  useSecondMove(
    error && !shown.lasting ? shown.id : null,
    pathname,
    dismissToast,
  );
  // One with a Try again is its screen's to take down, and a lasting one
  // holds words kept nowhere else.
  useFailureOver(
    shown?.tone === "error" && !shown.action && !shown.lasting
      ? shown.id
      : null,
    dismissToast,
    timing.toast,
  );
  const cleared = useFootCleared(shown?.id ?? null, pathname);
  const stays = shown?.lasting === true || error;
  return (
    <RadixToast.Provider duration={timing.toast} swipeDirection="down">
      {shown ? (
        <RadixToast.Root
          key={shown.id}
          duration={stays ? Infinity : undefined}
          onOpenChange={(open) => {
            if (!open && current?.id === shown.id) publish(null);
          }}
          // A press here takes no focus from the box it is about: one that
          // saves as it is left would send again on Close, and twice on Try
          // again.
          onMouseDown={(event) => event.preventDefault()}
          className="fr:pointer-events-auto fr:flex fr:max-w-toast fr:items-center fr:gap-4 fr:rounded-group fr:border fr:border-lift-on-page-edge fr:bg-lift-on-page fr:py-2.5 fr:pr-3 fr:pl-4 fr:font-sans fr:text-label fr:font-medium fr:text-text fr:shadow-lift-on-page fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none"
        >
          {error ? (
            <S.problem
              aria-hidden="true"
              className="fr:size-icon fr:shrink-0 fr:text-bad"
            />
          ) : null}
          <RadixToast.Description
            className="fr:min-w-0 fr:flex-1"
            // Radix reads out the toast's own text, then each action's
            // `altText`. With an action, the line is said in the action's
            // spoken line instead, so it is heard once, in the phone's words.
            data-radix-toast-announce-exclude={shown.action ? "" : undefined}
          >
            {shown.line}
          </RadixToast.Description>
          {shown.action ? (
            <RadixToast.Action
              {...pressAttributes(shown.action.track ?? shown.action.label)}
              altText={toastSpokenLine(shown.line, shown.action.label)}
              onClick={shown.action.onAction}
              className={cn(
                "fr:shrink-0 fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:px-1 fr:font-semibold fr:text-accent-text fr:hover:underline",
                FOCUS_CLASS,
              )}
            >
              {shown.action.label}
            </RadixToast.Action>
          ) : null}
          {stays ? (
            <RadixToast.Close asChild>
              <IconButton
                label={CONTROL_WORDS.dismiss}
                size="small"
                track={
                  error ? `${shown.track ?? shown.line}: close` : undefined
                }
              >
                <S.close aria-hidden="true" />
              </IconButton>
            </RadixToast.Close>
          ) : null}
        </RadixToast.Root>
      ) : null}
      {/* Fixed, so the viewport's own wrapper is no box in the window's row. */}
      <div
        className={cn(
          "fr:pointer-events-none fr:fixed fr:inset-x-0 fr:z-toast fr:flex fr:justify-center",
          cleared === null ? "fr:bottom-6" : "fr:pb-3",
        )}
        style={cleared === null ? undefined : { bottom: cleared }}
      >
        <RadixToast.Viewport className="fr:m-0 fr:flex fr:list-none fr:justify-center fr:p-0 fr:outline-none" />
      </div>
    </RadixToast.Provider>
  );
}

/**
 * How far a toast sits off the window's foot so that it clears the composer
 * (and a thread's beside it), which holds the photo or the words it is
 * often about. What a toast draws above and never on is marked
 * `data-toast-clears`. `null` where nothing is: the foot itself.
 */
function useFootCleared(shown: number | null, pathname: string | null) {
  const [cleared, setCleared] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (shown === null) return;
    const marked = [
      ...document.querySelectorAll<HTMLElement>("[data-toast-clears]"),
    ];
    const measure = () => {
      const tops = marked
        .map((node) => node.getBoundingClientRect())
        .filter((box) => box.height > 0)
        .map((box) => window.innerHeight - box.top);
      setCleared(tops.length > 0 ? Math.max(...tops) : null);
    };
    measure();
    window.addEventListener("resize", measure);
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    for (const node of marked) observer?.observe(node);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [shown, pathname]);
  return cleared;
}
