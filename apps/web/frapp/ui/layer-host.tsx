"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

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
 * The element a floating layer portals into. `null` before the Window has
 * mounted (and in a test that renders a layer with no Window), where Radix
 * falls back to the document's body.
 */
export function useLayerHost(): HTMLElement | undefined {
  return useContext(LayerHostContext) ?? undefined;
}
