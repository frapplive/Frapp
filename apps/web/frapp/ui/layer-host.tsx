"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { OnHouseProvider } from "./on-house";
import { OnPlateProvider } from "./on-plate";

/**
 * Where every floating layer mounts (a menu, a popover, a picker, a dialog, a
 * hover word, a toast).
 *
 * Radix portals to `document.body` by default, which is outside the Window:
 * outside the element that carries the chapter's palette, and outside the new
 * tree's font and text colour. A layer drawn there would show the house gold
 * for a chapter that picked its own colour. So the Window mounts one host
 * inside itself and every layer portals into it; the palette is set once and
 * no component re-applies it.
 *
 * The host is a zero-size element at the end of the Window. Layers position
 * themselves against the viewport, so where the host sits doesn't matter;
 * that it is inside the accent scope does.
 */
const LayerHostContext = createContext<HTMLElement | null>(null);

export function LayerHost({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  return (
    <LayerHostContext value={host}>
      {children}
      {/* A hover word never takes a press: the wrapper Radix positions it
          in would otherwise sit over the control under it and swallow one
          (the bell's word over Search, once the bell's panel has closed). */}
      <div
        ref={setHost}
        data-frapp-layers=""
        className="fr:contents fr:[&>[data-radix-popper-content-wrapper]:has([role=tooltip])]:pointer-events-none"
      />
    </LayerHostContext>
  );
}

/**
 * Which layer a float (a popover, a menu, a picker's list) takes.
 *
 * Every layer portals into the one host, so they stack by their z-index, and
 * a float's is below a dialog's scrim and the dialog (`layer` in
 * `@repo/theme/tokens`: float, then scrim, then dialog). That is right for a float opened from the page, which a dialog
 * opened after it covers. A float opened from inside a dialog (Remind's time,
 * a task dialog's date) would draw under the dialog's own scrim: dimmed,
 * blurred, and unreachable, since the scrim takes every press and wheel over
 * it (#7685). So a dialog says it holds its floats (`FloatsOverDialog`), and
 * a float opened inside one takes the dialog's layer. It mounts after the
 * dialog, later in the host, so at the same z-index it paints above it.
 *
 * The settings window needs no help: it mounts a `LayerHost` of its own
 * inside itself, so its floats sit inside its layer already.
 */
const OverDialogContext = createContext(false);

/**
 * Wraps a dialog's content: the floats opened inside it draw above it, and
 * its controls stand on it, not on a house or a plate
 * behind it (`on-house.ts`, `on-plate.ts`).
 */
export function FloatsOverDialog({ children }: { children: ReactNode }) {
  return (
    <OverDialogContext value={true}>
      <OnHouseProvider value={false}>
        <OnPlateProvider value={null}>{children}</OnPlateProvider>
      </OnHouseProvider>
    </OverDialogContext>
  );
}

/** A float's layer on a page. */
const FLOAT_LAYER_CLASS = "fr:z-float";
/** A float's layer when it is opened inside a dialog. */
const OVER_DIALOG_LAYER_CLASS = "fr:z-dialog";

/** The layer class a float takes where it is opened (see above). */
export const useFloatLayerClass = (): string =>
  useContext(OverDialogContext) ? OVER_DIALOG_LAYER_CLASS : FLOAT_LAYER_CLASS;

/**
 * The element a floating layer portals into. `null` before the Window has
 * mounted (and in a test that renders a layer with no Window), where Radix
 * falls back to the document's body.
 */
export function useLayerHost(): HTMLElement | undefined {
  return useContext(LayerHostContext) ?? undefined;
}
