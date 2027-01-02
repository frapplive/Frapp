"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import {
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { gesture } from "@repo/theme/tokens";
import { FloatsOverDialog, useLayerHost } from "../layer/layer.web";
import { PageMovesContext } from "../page-move/page-move.web";

/**
 * What a press may land on and still not close a viewer: the thing it holds
 * (a photo, a video, words to copy: `data-viewer-hold`), every control and
 * the surface a group of them sits on (`data-viewer-chrome`), and a menu it
 * opened, whose clicks React bubbles here from its portal. Anywhere else is
 * the dark around them, and a press there closes it (#8280).
 */
const HOLDS_A_PRESS =
  'button, a, input, textarea, select, label, img, video, [data-viewer-hold], [data-viewer-chrome], [role="menu"]';

const isOff = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(HOLDS_A_PRESS) === null;

/**
 * Keeps a step of the browser's Back for as long as `open`. Returns what to
 * call once it has closed and everything that waited for that has run: a
 * press that goes on somewhere else from there has used the step up.
 */
function useStepOfBack(open: boolean, onBack: () => void): () => void {
  const { openLarge, closeLarge } = useContext(PageMovesContext) ?? {};
  const id = useId();
  const up = useRef(false);
  const gone = useEffectEvent(onBack);
  useEffect(() => {
    if (!open || !openLarge) return;
    up.current = true;
    const stop = openLarge(id, () => gone());
    return () => {
      up.current = false;
      stop();
    };
  }, [open, openLarge, id]);
  return () => {
    if (!up.current) closeLarge?.(id);
  };
}

/**
 * A viewer: something opened large over the whole window (a photo, a QR
 * code), bare on the ground, with nothing framing it (#8280, Paul 2026-12-19,
 * after a box inside the window left the close far from the photo). Not a
 * dialog, which asks a short question, and not a pane, which sits beside: it
 * holds one thing to look at, its top bar and what steps between its siblings,
 * which the screen composes inside it.
 *
 * - The viewer itself takes the focus on opening, not its first control,
 *   whose hover word would open and take the first Escape. Keys pressed
 *   anywhere inside reach `onKeyDown` (a photo's arrows).
 * - Escape, the close (`RadixDialog.Close` inside, or `onClose`) and a press
 *   anywhere that isn't the thing shown or a control close it: the empty
 *   bar, the dark beside the photo. A press that starts on the photo and is
 *   let go off it (a drag) doesn't, nor one that moved on the way (a
 *   swipe). `onEscapeKeyDown` may hold an Escape for something of its own
 *   first (a zoomed photo fits before it closes).
 * - So does the browser's Back, which leaves the page under it alone
 *   (`PageMoves.openLarge`).
 * - On closing, the focus goes to what `returnFocus` answers, given what
 *   had it when the viewer opened, or back to that. `onClosed` runs right
 *   after, for what must start from there (a row that moves the focus on).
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
  onEscapeKeyDown,
  returnFocus,
  onClosed,
  addressed = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** Its name for a screen reader: what is open. */
  label: string;
  onKeyDown?: (event: KeyboardEvent) => void;
  /** Before an Escape closes it: `preventDefault` keeps it open. */
  onEscapeKeyDown?: (event: globalThis.KeyboardEvent) => void;
  /** Where the focus goes on closing; null for what opened it. */
  returnFocus?: (opener: HTMLElement | null) => HTMLElement | null;
  /** Once it has closed and given the focus back. */
  onClosed?: () => void;
  /** The address names what is open, so it is a step of Back already. */
  addressed?: boolean;
  children: ReactNode;
}) {
  const host = useLayerHost();
  const opener = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const pressOff = useRef<{ x: number; y: number } | null>(null);
  const stop = (event: SyntheticEvent) => event.stopPropagation();
  const leaveStep = useStepOfBack(open && !addressed, onClose);
  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <RadixDialog.Portal container={host}>
        <RadixDialog.Content
          ref={content}
          aria-describedby={undefined}
          onEscapeKeyDown={onEscapeKeyDown}
          // It fills the window: what is outside it is a toast or a float
          // of its own, and a press there is not a press on the dark.
          onPointerDownOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            const active = document.activeElement;
            opener.current = active instanceof HTMLElement ? active : null;
            event.preventDefault();
            content.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = returnFocus?.(opener.current) ?? opener.current;
            if (target) target.focus();
            onClosed?.();
            leaveStep();
          }}
          onKeyDown={(event) => {
            onKeyDown?.(event);
            stop(event);
          }}
          onPointerDown={(event) => {
            pressOff.current = isOff(event.target)
              ? { x: event.clientX, y: event.clientY }
              : null;
            stop(event);
          }}
          onClick={(event) => {
            const from = pressOff.current;
            pressOff.current = null;
            if (
              from &&
              isOff(event.target) &&
              Math.hypot(event.clientX - from.x, event.clientY - from.y) <=
                gesture.drag
            ) {
              onClose();
            }
          }}
          onContextMenu={stop}
          className="fr:fixed fr:inset-0 fr:z-dialog fr:flex fr:flex-col fr:bg-ground fr:font-sans fr:text-text fr:outline-none fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none"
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
