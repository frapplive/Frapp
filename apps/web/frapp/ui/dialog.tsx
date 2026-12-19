"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { useRef, type ReactNode } from "react";
import { type SheetCloseHow, SheetRecord } from "@repo/hooks/sheet-record";
import { cn } from "./cn";
import { FloatsOverDialog, useLayerHost } from "./layer-host";

/** The dimmed, softly blurred window under a dialog. */
export const SCRIM_CLASS =
  "fr:fixed fr:inset-0 fr:z-scrim fr:bg-scrim fr:backdrop-blur-scrim fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none";

/**
 * A dialog: centred, for a short question (rename, confirm, discard, "Ask to
 * be excused"). It opens on the thing to do: a title, at most one muted line,
 * then the control or the buttons, compact and on the right (P1.5). A solid
 * raised layer with the dialog shadow over a dimmed, softly blurred window.
 *
 * Anything that scrolls, holds a growing list or shows a whole record is a
 * pane, not a dialog (rulebook § 2). Focus is trapped inside while it is
 * open and returns to what opened it; Escape and a click on the dim close it.
 * A form that would lose work on closing guards its own close with
 * `useUnsavedGuard`.
 */
const DIALOG_SIZE_CLASSES = {
  base: "fr:w-dialog",
  wide: "fr:w-dialog-wide",
} as const;

export function Dialog({
  open,
  onOpenChange,
  title,
  line,
  size = "base",
  actions,
  onCloseAutoFocus,
  track,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question, or the thing being done: "Discard your changes?". */
  title: string;
  /** One muted line under it that says something new. */
  line?: ReactNode;
  size?: keyof typeof DIALOG_SIZE_CLASSES;
  /** The buttons, in reading order: the way out first, the commit last. */
  actions?: ReactNode;
  /**
   * Runs as the focus is about to go back to what opened it. Prevent the
   * event to keep the focus where closing put it: a pick that hands on to
   * a field (Forward's, to the composer), as a menu's does.
   */
  onCloseAutoFocus?: (event: Event) => void;
  /**
   * The name it is recorded under when it opens and closes (#8313), when
   * its title or label is built at runtime. Fixed wording needs none.
   */
  track?: string;
  className?: string;
  /** The one control it asks for, when it asks for one. */
  children?: ReactNode;
}) {
  const host = useLayerHost();
  // Opened by state, not by a Radix trigger, so Radix has nothing to give
  // the focus back to: remember what had it, and return it on close.
  const opener = useRef<HTMLElement | null>(null);
  const closeHowRef = useRef<SheetCloseHow>("app");
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal container={host}>
        <RadixDialog.Overlay className={SCRIM_CLASS} />
        <RadixDialog.Content
          aria-describedby={undefined}
          onEscapeKeyDown={() => {
            closeHowRef.current = "back";
          }}
          onPointerDownOutside={() => {
            closeHowRef.current = "outside";
          }}
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            opener.current = active instanceof HTMLElement ? active : null;
          }}
          onCloseAutoFocus={(event) => {
            onCloseAutoFocus?.(event);
            if (event.defaultPrevented) return;
            event.preventDefault();
            opener.current?.focus();
          }}
          className={cn(
            "fr:fixed fr:top-1/2 fr:left-1/2 fr:z-dialog fr:max-h-full fr:max-w-full fr:-translate-x-1/2 fr:-translate-y-1/2 fr:overflow-y-auto fr:rounded-pane fr:border fr:border-lift-on-dim-edge fr:bg-lift-on-dim fr:px-6 fr:pt-5 fr:pb-4.5 fr:font-sans fr:text-body fr:text-text fr:shadow-lift-on-dim fr:outline-none fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none",
            DIALOG_SIZE_CLASSES[size],
            className,
          )}
        >
          <SheetRecord name={track ?? title} closeHowRef={closeHowRef} />
          <FloatsOverDialog>
            <RadixDialog.Title className="fr:m-0 fr:text-heading">
              {title}
            </RadixDialog.Title>
            {line ? (
              <p className="fr:mx-0 fr:mt-1.5 fr:mb-0 fr:text-label fr:text-text-muted">
                {line}
              </p>
            ) : null}
            {children ? <div className="fr:mt-3.5">{children}</div> : null}
            {actions ? (
              <div className="fr:mt-4.5 fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
                {actions}
              </div>
            ) : null}
          </FloatsOverDialog>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
