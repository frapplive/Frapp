"use client";

import * as RadixToast from "@radix-ui/react-toast";
import { useEffect, useLayoutEffect, useState } from "react";
import { usePathname } from "../page-move/page-move.web";
import { useFailureOver } from "@repo/hooks/use-failure-over";
import { useSecondMove } from "@repo/hooks/use-second-move";
import { timing } from "@repo/theme/tokens";
import { CONTROL_WORDS, toastSpokenLine } from "@repo/validation";
import { IconButton } from "../icon-button/icon-button.web";
import { LinkButton } from "../link-button/link-button.web";
import { Symbol } from "../symbol/symbol.web";
import { webLook } from "../look/web";
import { isTextEntry } from "../text-entry/text-entry.web";
import { dismissToast, runLastUndo, useShownToast } from "./toast-store";
import type { ToastLook } from "./toast.look";

export * from "./toast-store";

const uiClass = webLook<ToastLook>("toast");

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
 * Mounted once, by the Window. A toast stands above the composer where there
 * is one (`useFootCleared`), and waits while it is hovered or focused.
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
export function Toaster() {
  const shown = useShownToast();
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
  const closes = stays || shown?.long === true;
  return (
    <RadixToast.Provider duration={timing.toast} swipeDirection="down">
      {shown ? (
        <RadixToast.Root
          key={shown.id}
          duration={
            stays ? Infinity : shown.long ? timing.toastLong : undefined
          }
          onOpenChange={(open) => {
            if (!open) dismissToast(shown.id);
          }}
          // A press here takes no focus from the box it is about: one that
          // saves as it is left would send again on Close, and twice on Try
          // again.
          onMouseDown={(event) => event.preventDefault()}
          className={uiClass(
            "box",
            { closes: closes ? "yes" : undefined },
            "fr:pointer-events-auto fr:font-sans fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none",
          )}
        >
          {error ? (
            <span className={uiClass("symbol")}>
              <Symbol name="problem" size="small" />
            </span>
          ) : null}
          <RadixToast.Description
            className={uiClass("line")}
            // Radix reads out the toast's own text, then each action's
            // `altText`. With an action, the line is said in the action's
            // spoken line instead, so it is heard once, in the phone's words.
            data-radix-toast-announce-exclude={shown.action ? "" : undefined}
          >
            {shown.line}
          </RadixToast.Description>
          {shown.action ? (
            // A long line breaks; what can be done about it never does.
            <span className="fr:flex fr:shrink-0">
              <RadixToast.Action
                asChild
                altText={toastSpokenLine(
                  shown.spoken ?? shown.line,
                  shown.action.label,
                )}
                onClick={shown.action.onAction}
              >
                <LinkButton
                  label={shown.action.label}
                  track={shown.action.track}
                />
              </RadixToast.Action>
            </span>
          ) : null}
          {closes ? (
            <RadixToast.Close asChild>
              <IconButton
                symbol="close"
                label={CONTROL_WORDS.dismiss}
                size="small"
                track={
                  error ? `${shown.track ?? shown.line}: close` : undefined
                }
              />
            </RadixToast.Close>
          ) : null}
        </RadixToast.Root>
      ) : null}
      {/* Fixed, so the viewport's own wrapper is no box in the window's row. */}
      <div
        className={`fr:pointer-events-none fr:fixed fr:inset-x-0 fr:z-toast fr:flex fr:justify-center ${
          cleared === null ? "fr:bottom-6" : "fr:pb-3"
        }`}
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
