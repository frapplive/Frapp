"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  type SheetCloseHow,
  SheetRecord,
  useSheetCloseHow,
} from "@repo/hooks/sheet-record";
import { useLeaveGuard } from "@repo/hooks/unsaved-guard";
import { CONTROL_WORDS, UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { Button, type ButtonProps } from "../button/button.web";
import { FloatsOverDialog, useLayerHost } from "../layer/layer.web";
import { webLook } from "../look/web";
import { PageMovesContext } from "../page-move/page-move.web";
import type { DialogLook } from "./dialog.look";

const uiClass = webLook<DialogLook>("dialog");

/** The dimmed, softly blurred window under a dialog. */
export const SCRIM_CLASS =
  "fr:fixed fr:inset-0 fr:z-scrim fr:bg-scrim fr:backdrop-blur-scrim fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none";

type DialogContextValue = {
  /** Closes the dialog, asking first when `changed` is true. */
  leave: (then?: () => void) => void;
  /** Reports whether a child form mounted inside this dialog has unsaved work. */
  setChildChanged: (changed: boolean) => void;
  /** Reports whether a child form mounted inside this dialog has a save in flight. */
  setChildBusy: (busy: boolean) => void;
};

const DialogContext = createContext<DialogContextValue | null>(null);

/**
 * Guarded leave for a control inside a `Dialog` (its Cancel button or a child
 * form): runs `then` (or closes the dialog) at once when nothing changed, or
 * opens "Discard your changes?" when work would be lost.
 */
export function useDialogLeave(): { leave: (then?: () => void) => void } {
  const ctx = useContext(DialogContext);
  const leave = useCallback(
    (then?: () => void) => {
      if (ctx) ctx.leave(then);
      else then?.();
    },
    [ctx],
  );
  return { leave };
}

/**
 * Reports a child form's dirty state to its enclosing `Dialog`, so Escape, a
 * click outside, and `DialogCancel` ask before throwing typed work away.
 */
export function useDialogChanged(changed: boolean): void {
  const ctx = useContext(DialogContext);
  const setChildChanged = ctx?.setChildChanged;
  useEffect(() => {
    if (!setChildChanged) return;
    setChildChanged(changed);
    return () => setChildChanged(false);
  }, [setChildChanged, changed]);
}

/**
 * Reports a child form's in-flight save to its enclosing `Dialog`, so Escape,
 * a click outside, and `DialogCancel` do nothing until the save finishes.
 */
export function useDialogBusy(busy: boolean): void {
  const ctx = useContext(DialogContext);
  const setChildBusy = ctx?.setChildBusy;
  useEffect(() => {
    if (!setChildBusy) return;
    setChildBusy(busy);
    return () => setChildBusy(false);
  }, [setChildBusy, busy]);
}

/**
 * A dialog's Cancel button: routes through the enclosing `Dialog`'s unsaved
 * guard, asking "Discard your changes?" when `changed` is true and closing at
 * once otherwise.
 */
export function DialogCancel({
  label = CONTROL_WORDS.cancel,
  variant = "quiet",
  size,
  disabled,
  track,
  onClick,
}: {
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  disabled?: boolean;
  track?: string;
  /** Optional custom close callback; defaults to the enclosing Dialog's `onOpenChange(false)`. */
  onClick?: () => void;
}) {
  const { leave } = useDialogLeave();
  return (
    <Button
      label={label}
      type="button"
      variant={variant}
      size={size}
      disabled={disabled}
      track={track ?? CONTROL_WORDS.cancel}
      onClick={() => leave(onClick)}
    />
  );
}

/**
 * A dialog: centred, for a short question (rename, confirm, discard, "Ask to
 * be excused"). It opens on the thing to do: a title, at most one muted line,
 * then the control or the buttons, compact and on the right. A solid
 * raised layer with the dialog shadow over a dimmed, softly blurred window.
 *
 * Anything that scrolls, holds a growing list or shows a whole record is a
 * pane, not a dialog. Focus is trapped inside while it is
 * open and returns to what opened it; Escape and a click on the dim close it.
 * A form dialog passes `changed` (or its child calls `useDialogChanged`), so
 * Escape, a click outside and `DialogCancel` ask "Discard your changes?"
 * before throwing typed work away. The browser's Back is an Escape too: the
 * page moves, and a question about what was on it doesn't stay over the next.
 */
const DIALOG_CLASS =
  "fr:fixed fr:top-1/2 fr:left-1/2 fr:z-dialog fr:max-h-full fr:max-w-window-room-across fr:-translate-x-1/2 fr:-translate-y-1/2 fr:overflow-y-auto fr:rounded-pane fr:border fr:border-lift-on-dim-edge fr:bg-lift-on-dim fr:px-6 fr:pt-5 fr:pb-4.5 fr:font-sans fr:text-body fr:text-text fr:shadow-lift-on-dim fr:outline-none fr:transition-opacity fr:duration-standard fr:starting:opacity-hidden fr:motion-reduce:transition-none";
const DIALOG_SIZE_CLASSES = {
  base: "fr:w-dialog",
  wide: "fr:w-dialog-wide",
  /** A form, and the page it makes drawn whole beside it. */
  preview: "fr:w-dialog-preview",
} as const;

type DialogFrameProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  lead?: ReactNode;
  mark?: ReactNode;
  line?: ReactNode;
  size?: keyof typeof DIALOG_SIZE_CLASSES;
  actions?: ReactNode;
  onCloseAutoFocus?: (event: Event) => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  onPointerDownOutside?: (event: Event) => void;
  track?: string;
  closeHowRef: React.RefObject<SheetCloseHow>;
  children?: ReactNode;
};

function DialogFrame({
  open,
  onOpenChange,
  title,
  lead,
  mark,
  line,
  size = "base",
  actions,
  onCloseAutoFocus,
  onEscapeKeyDown,
  onPointerDownOutside,
  track,
  closeHowRef,
  children,
}: DialogFrameProps) {
  const host = useLayerHost();
  // Opened by state, not by a Radix trigger, so Radix has nothing to give
  // the focus back to: remember what had it, and return it on close.
  const opener = useRef<HTMLElement | null>(null);
  // Nothing is drawn until it is first opened: a conversation holds about
  // twenty dialogs, and drawing them shut was a third of drawing it (#7607).
  // Once opened it stays, so closing is still Radix's to carry out.
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  if (!opened) return null;
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal container={host}>
        <RadixDialog.Overlay className={SCRIM_CLASS} />
        <RadixDialog.Content
          // The line is what a screen reader says after the title.
          {...(line ? null : { "aria-describedby": undefined })}
          onEscapeKeyDown={onEscapeKeyDown}
          onPointerDownOutside={onPointerDownOutside}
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
          className={`${DIALOG_CLASS} ${DIALOG_SIZE_CLASSES[size]}`}
        >
          <SheetRecord name={track ?? title} closeHowRef={closeHowRef} />
          <FloatsOverDialog>
            {lead ? <div className="fr:mb-3 fr:flex">{lead}</div> : null}
            <div className="fr:flex fr:items-center fr:gap-1">
              <RadixDialog.Title className={uiClass("title")}>
                {title}
              </RadixDialog.Title>
              {mark}
            </div>
            {line ? (
              <RadixDialog.Description className={uiClass("line")}>
                {line}
              </RadixDialog.Description>
            ) : null}
            {children ? (
              <div className={uiClass("field")}>{children}</div>
            ) : null}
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

/**
 * The "Discard your changes?" ask, shared by `Dialog` and `useUnsavedGuard`.
 * Built on `DialogFrame` directly so it never recurses or cycles with
 * `unsaved-guard`.
 */
export function DiscardDialog({
  open,
  line,
  onKeep,
  onDiscard,
}: {
  open: boolean;
  line?: string;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  const { closeHowRef, markClose } = useSheetCloseHow();
  return (
    <DialogFrame
      open={open}
      onOpenChange={(next) => {
        if (!next) onKeep();
      }}
      title={UNSAVED_CHANGES_WORDS.title}
      line={line}
      closeHowRef={closeHowRef}
      onEscapeKeyDown={() => markClose("back")}
      onPointerDownOutside={() => markClose("outside")}
      actions={
        <>
          <Button
            label={UNSAVED_CHANGES_WORDS.keep}
            size="small"
            onClick={onKeep}
          />
          <Button
            label={UNSAVED_CHANGES_WORDS.discard}
            size="small"
            variant="quietDanger"
            onClick={onDiscard}
          />
        </>
      }
    />
  );
}

export function Dialog({
  open,
  onOpenChange,
  title,
  lead,
  mark,
  line,
  size = "base",
  changed,
  busy,
  unsavedLine,
  actions,
  onCloseAutoFocus,
  track,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question, or the thing being done: "Discard your changes?". */
  title: string;
  /** The picture of who it is about, over the title: a council's invite. */
  lead?: ReactNode;
  /** A fact about it as a small symbol after the title (`AboutMark`). */
  mark?: ReactNode;
  /** One muted line under it that says something new. */
  line?: ReactNode;
  size?: keyof typeof DIALOG_SIZE_CLASSES;
  /**
   * Set on a form dialog: whether closing would throw typed work away. When
   * true, Escape, a click outside and `DialogCancel` ask "Discard your
   * changes?" before closing.
   */
  changed?: boolean;
  /**
   * Set while a save is in flight: Escape, a click outside and `DialogCancel`
   * do nothing (no ask, no close) until it finishes.
   */
  busy?: boolean;
  /** What changed, under the "Discard your changes?" title. */
  unsavedLine?: string;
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
  /** The one control it asks for, when it asks for one. */
  children?: ReactNode;
}) {
  const { closeHowRef, markClose } = useSheetCloseHow();
  const [childChanged, setChildChanged] = useState(false);
  const [childBusy, setChildBusy] = useState(false);
  const isChanged = changed === true || childChanged;
  const isBusy = busy === true || childBusy;
  const { leaving, attempt, keep, discard } = useLeaveGuard({
    changed: isChanged,
  });

  // Drop any pending discard ask whenever the dialog closes (e.g. a save
  // finishes while the ask is open), so a mounted-while-closed dialog never
  // reopens onto a stale ask.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) {
      keep();
    }
    wasOpen.current = open;
  }, [open, keep]);

  const closeBy = useCallback(
    (way: SheetCloseHow, then?: () => void) => {
      if (isBusy) return;
      attempt(() => {
        markClose(way);
        if (then) then();
        else onOpenChange(false);
      });
    },
    [attempt, isBusy, markClose, onOpenChange],
  );

  const onBack = useContext(PageMovesContext)?.onBack;
  // A second Back while it asks whether to discard what was typed is no answer.
  const wentBack = useEffectEvent(() => {
    if (!leaving) closeBy("back");
  });
  useEffect(
    () => (open ? onBack?.(() => wentBack()) : undefined),
    [open, onBack],
  );

  const contextValue = useMemo<DialogContextValue>(
    () => ({
      leave: (then) => closeBy("cancel", then),
      setChildChanged,
      setChildBusy,
    }),
    [closeBy],
  );

  return (
    <>
      <DialogFrame
        open={open}
        onOpenChange={onOpenChange}
        title={title}
        lead={lead}
        mark={mark}
        line={line}
        size={size}
        onCloseAutoFocus={onCloseAutoFocus}
        track={track}
        closeHowRef={closeHowRef}
        onEscapeKeyDown={(event) => {
          if (isBusy) {
            event.preventDefault();
            return;
          }
          if (isChanged) {
            event.preventDefault();
            closeBy("back");
          } else {
            markClose("back");
          }
        }}
        onPointerDownOutside={(event) => {
          if (isBusy) {
            event.preventDefault();
            return;
          }
          if (isChanged) {
            event.preventDefault();
            closeBy("outside");
          } else {
            markClose("outside");
          }
        }}
        actions={
          actions ? (
            <DialogContext.Provider value={contextValue}>
              {actions}
            </DialogContext.Provider>
          ) : undefined
        }
      >
        {children ? (
          <DialogContext.Provider value={contextValue}>
            {children}
          </DialogContext.Provider>
        ) : undefined}
      </DialogFrame>
      <DiscardDialog
        open={open && leaving}
        line={unsavedLine}
        onKeep={keep}
        onDiscard={discard}
      />
    </>
  );
}
