"use client";

import * as RadixToast from "@radix-ui/react-toast";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import {
  createToastStore,
  type ErrorToasts,
  useSecondMoveDismiss,
  type ToastMessage,
} from "@repo/hooks/toast-store";
import { timing } from "@repo/theme/tokens";
import {
  CONTROL_WORDS,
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
 * A toast: one solid floating line at the bottom of the window, for
 * something that has just left the screen ("Deleted", "Moved to Minutes"),
 * with at most one action, usually Undo.
 *
 * It is never the only sign of a success the screen itself could show
 * (P4.7) and never a stack: a new one replaces the one showing. It leaves
 * on its own after five seconds and waits while it is hovered or focused;
 * a `lasting` one stays until its Dismiss is pressed.
 *
 * An action that failed is an error toast (`tone: "error"`, #8544), as the
 * phone's: the problem symbol in the bad colour, what failed and why, Try
 * again where that can work, and an X. It stays until answered, until its
 * caller takes it down (`toastStore`, `useFailureToast`), or until the second move to
 * another page; an ordinary toast only covers it for its five seconds. It
 * stands at the top, under the page's header.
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
const store = createToastStore();

/** This app's toasts, for the shared pieces that say a failure. */
export const toastStore: ErrorToasts = {
  ...store,
  // As any newer toast: Ctrl+Z reaches no Undo this one replaced.
  show(message) {
    lastUndo = null;
    return store.show(message);
  },
};

/** How long Ctrl+Z still reaches the newest Undo. */
export const UNDO_KEY_MS = timing.undoKey;

/** The newest Undo offered, while Ctrl+Z may still run it. */
let lastUndo: { id: number; at: number; run: () => void } | null = null;

/**
 * Shows a toast from anywhere in the new tree. Returns its id, for taking
 * down that one toast once what it says has cleared (`dismissToast`).
 */
export function toast(message: ToastMessage): number {
  const action = message.action;
  // A newer toast says something else happened since: Ctrl+Z no longer
  // reaches back past it to an Undo no longer on screen.
  lastUndo = null;
  if (action?.label !== TOAST_UNDO_WORD) return store.show(message);
  // Pressed or keyed, an Undo runs once.
  const once = () => {
    if (lastUndo?.id === id) lastUndo = null;
    action.onAction();
  };
  const id = store.show({ ...message, action: { ...action, onAction: once } });
  lastUndo = { id, at: Date.now(), run: once };
  return id;
}

/**
 * Takes the showing toast down (a test, or the thing it was about is back).
 * With an id, only that toast: one that has since been replaced stays.
 */
export function dismissToast(id?: number): void {
  store.dismiss(id);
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
  store.dismiss(undo.id);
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

const nothing = () => null;

/** Mounted once, by the Window. */
export function Toaster() {
  const shown = useSyncExternalStore(store.subscribe, store.current, nothing);
  const error = shown?.tone === "error";
  useSecondMoveDismiss(
    shown && error && !shown.lasting ? shown.id : null,
    usePathname(),
    store.dismiss,
  );
  useEffect(() => {
    window.addEventListener("keydown", onUndoKey);
    return () => window.removeEventListener("keydown", onUndoKey);
  }, []);
  const waits = error || shown?.lasting === true;
  // Where the member was before the toast took the focus (the message box,
  // mid-sentence): answering it puts them back, unless the action moved on.
  const before = useRef<Element | null>(null);
  const answer = (id: number, press: "action" | "dismiss") => {
    const back = before.current;
    before.current = null;
    store.press(id, press);
    setTimeout(() => {
      const nowhere = document.activeElement === document.body;
      if (nowhere && back instanceof HTMLElement && back.isConnected) {
        back.focus();
      }
    });
  };
  return (
    <RadixToast.Provider
      // One of its own per toast: Radix holds a toast's clock while it is
      // hovered or focused, and one answered then would leave the next one's
      // held for good.
      key={shown?.id ?? "none"}
      duration={timing.toast}
      swipeDirection={error ? "up" : "down"}
    >
      {shown ? (
        <RadixToast.Root
          key={shown.id}
          duration={waits ? Infinity : undefined}
          onOpenChange={(open) => {
            if (!open) store.dismiss(shown.id);
          }}
          onPointerDownCapture={(event) => {
            const at = document.activeElement;
            if (!event.currentTarget.contains(at)) before.current = at;
          }}
          onFocusCapture={(event) => {
            const from = event.relatedTarget;
            if (from && !event.currentTarget.contains(from)) {
              before.current = from;
            }
          }}
          className="fr:pointer-events-auto fr:flex fr:max-w-toast fr:items-center fr:gap-4 fr:rounded-group fr:border fr:border-lift-on-page-edge fr:bg-lift-on-page fr:py-2.5 fr:pr-3 fr:pl-4 fr:font-sans fr:text-label fr:font-medium fr:text-text fr:shadow-lift-on-page fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none"
        >
          {error ? (
            <S.problem
              aria-hidden="true"
              className="fr:-mr-2 fr:size-icon fr:shrink-0 fr:text-bad"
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
              onClick={() => {
                const { onAction } = shown.action!;
                answer(shown.id, "action");
                onAction();
              }}
              className={cn(
                "fr:shrink-0 fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:px-1 fr:font-semibold fr:text-accent-text fr:hover:underline",
                FOCUS_CLASS,
              )}
            >
              {shown.action.label}
            </RadixToast.Action>
          ) : null}
          {waits ? (
            <RadixToast.Close asChild>
              <IconButton
                label={CONTROL_WORDS.dismiss}
                size="small"
                onClick={() => answer(shown.id, "dismiss")}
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
          // One that stays would cover the message box it is about, so it
          // stands under the page's header, as the phone's drop from the top.
          error ? "fr:top-pane-header fr:mt-5" : "fr:bottom-6",
        )}
      >
        <RadixToast.Viewport className="fr:m-0 fr:flex fr:list-none fr:justify-center fr:p-0 fr:outline-none" />
      </div>
    </RadixToast.Provider>
  );
}
