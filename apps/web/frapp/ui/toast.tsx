"use client";

import * as RadixToast from "@radix-ui/react-toast";
import { useSyncExternalStore } from "react";
import { timing } from "@repo/theme/tokens";
import { CONTROL_WORDS } from "@repo/validation";
import { cn } from "./cn";
import { FOCUS_CLASS } from "./focus";
import { IconButton } from "./icon-button";
import { S } from "./symbol";

/**
 * A toast: one solid floating line at the bottom of the window, for
 * something that has just left the screen ("Deleted", "Moved to Minutes"),
 * with at most one action, usually Undo.
 *
 * It is never the only sign of a success the screen itself could show
 * (P4.7), never an error that needs reading (that is the error card, in
 * place), and never a stack: a new one replaces the one showing. It leaves
 * on its own after five seconds and waits while it is hovered or focused;
 * a `lasting` one stays until its X is pressed.
 */
export type ToastMessage = {
  /** What happened, in a few words. No full stop needed for one word. */
  line: string;
  /** The one action it offers, and what pressing it does. */
  action?: { label: string; onAction: () => void };
  /**
   * Stays until it is closed with its X, rather than leaving after five
   * seconds: for an outcome nobody could piece together later ("Couldn't
   * confirm the event was created"), which, missed, gets the thing made
   * twice.
   */
  lasting?: boolean;
};

type Shown = ToastMessage & { id: number };

let current: Shown | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function publish(next: Shown | null) {
  current = next;
  for (const listener of listeners) listener();
}

/** Shows a toast from anywhere in the new tree. */
export function toast(message: ToastMessage): void {
  publish({ ...message, id: nextId++ });
}

/** Takes the showing toast down (a test, or the thing it was about is back). */
export function dismissToast(): void {
  publish(null);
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
  return (
    <RadixToast.Provider duration={timing.toast} swipeDirection="down">
      {shown ? (
        <RadixToast.Root
          key={shown.id}
          duration={shown.lasting ? Infinity : undefined}
          onOpenChange={(open) => {
            if (!open && current?.id === shown.id) publish(null);
          }}
          className="fr:pointer-events-auto fr:flex fr:max-w-toast fr:items-center fr:gap-4 fr:rounded-group fr:border fr:border-line-strong fr:bg-float fr:py-2.5 fr:pr-3 fr:pl-4 fr:font-sans fr:text-label fr:font-medium fr:text-text fr:shadow-float fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none"
        >
          <RadixToast.Description className="fr:min-w-0 fr:flex-1">
            {shown.line}
          </RadixToast.Description>
          {shown.action ? (
            <RadixToast.Action
              altText={shown.action.label}
              onClick={shown.action.onAction}
              className={cn(
                "fr:shrink-0 fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:px-1 fr:font-semibold fr:text-accent-text fr:hover:underline",
                FOCUS_CLASS,
              )}
            >
              {shown.action.label}
            </RadixToast.Action>
          ) : null}
          {shown.lasting ? (
            <RadixToast.Close asChild>
              <IconButton label={CONTROL_WORDS.close} size="small">
                <S.close aria-hidden="true" />
              </IconButton>
            </RadixToast.Close>
          ) : null}
        </RadixToast.Root>
      ) : null}
      {/* Fixed, so the viewport's own wrapper is no box in the window's row. */}
      <div className="fr:pointer-events-none fr:fixed fr:inset-x-0 fr:bottom-6 fr:z-toast fr:flex fr:justify-center">
        <RadixToast.Viewport className="fr:m-0 fr:flex fr:list-none fr:justify-center fr:p-0 fr:outline-none" />
      </div>
    </RadixToast.Provider>
  );
}
