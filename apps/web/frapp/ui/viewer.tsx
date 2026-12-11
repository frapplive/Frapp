"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import {
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { SCRIM_CLASS } from "./dialog";
import { FloatsOverDialog, useLayerHost } from "./layer-host";

/**
 * A viewer: something opened large over the whole window (a photo, and
 * later an album's or a task's), on the dim of a dialog (R15Messages, "A
 * photo opened large"). Not a dialog, which asks a short question, and not
 * a pane, which sits beside: it holds one thing to look at, its top bar and
 * what steps between its siblings, which the screen composes inside it.
 *
 * - The viewer itself takes the focus on opening, not its first control,
 *   whose hover word would open and take the first Escape. Keys pressed
 *   anywhere inside reach `onKeyDown` (a photo's arrows).
 * - Escape, the close (`RadixDialog.Close` inside, or `onClose`) and a press
 *   on the dim that starts and ends there close it. A press that starts
 *   inside and is let go over the dim (a drag) doesn't.
 * - On closing, the focus goes to what `returnFocus` answers, given what
 *   had it when the viewer opened, or back to that.
 * - It is portaled, but React still bubbles its events up the tree it is
 *   drawn from: a message row's right-click menu would open over it, and
 *   the row's keys would fire. So its key, press and right-click events
 *   stop at its edge, and a right-click inside gets the browser's own menu
 *   (Save image as, Copy image).
 */
export function Viewer({
  open,
  onClose,
  label,
  onKeyDown,
  returnFocus,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Its name for a screen reader: what is open. */
  label: string;
  onKeyDown?: (event: KeyboardEvent) => void;
  /** Where the focus goes on closing; null for what opened it. */
  returnFocus?: (opener: HTMLElement | null) => HTMLElement | null;
  children: ReactNode;
}) {
  const host = useLayerHost();
  const opener = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const pressOnScrim = useRef(false);
  const stop = (event: SyntheticEvent) => event.stopPropagation();
  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <RadixDialog.Portal container={host}>
        <RadixDialog.Overlay
          className={SCRIM_CLASS}
          onPointerDown={(event) => {
            pressOnScrim.current = event.target === event.currentTarget;
          }}
          onClick={(event) => {
            if (pressOnScrim.current && event.target === event.currentTarget) {
              onClose();
            }
            pressOnScrim.current = false;
          }}
        />
        <RadixDialog.Content
          ref={content}
          aria-describedby={undefined}
          // The dim closes it on a whole press, above, not as one begins.
          onPointerDownOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            const active = document.activeElement;
            opener.current = active instanceof HTMLElement ? active : null;
            event.preventDefault();
            content.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (returnFocus?.(opener.current) ?? opener.current)?.focus();
          }}
          onKeyDown={(event) => {
            onKeyDown?.(event);
            stop(event);
          }}
          onPointerDown={stop}
          onContextMenu={stop}
          className="fr:fixed fr:inset-window-inset fr:z-dialog fr:flex fr:flex-col fr:rounded-pane fr:border fr:border-line-strong fr:bg-pane fr:font-sans fr:text-text fr:shadow-dialog fr:outline-none fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none"
        >
          <RadixDialog.Title className="fr:sr-only">{label}</RadixDialog.Title>
          <FloatsOverDialog>{children}</FloatsOverDialog>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/** The viewer's own close, for a control drawn inside it. */
export const ViewerClose = RadixDialog.Close;
