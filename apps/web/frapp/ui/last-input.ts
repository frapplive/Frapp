"use client";

import { useEffect } from "react";

const MODIFIERS: ReadonlySet<string> = new Set([
  "Alt",
  "Control",
  "Meta",
  "Shift",
]);

/**
 * Whether a mouse or a finger was the last thing used. The browser can't say:
 * it calls a control that was handed the focus by script (a menu closing, a
 * dialog opening) the keyboard's, whatever closed or opened it.
 */
export function lastInputWasPointer(): boolean {
  return document.documentElement.dataset.lastInput === "pointer";
}

/**
 * Marks the page's root while a mouse or a finger was the last thing used, so
 * the focus ring draws only for the keyboard (`focus-visible` in
 * `@repo/theme/frapp.css`). Mounted once, over every page of the new tree.
 */
export function LastInput(): null {
  useEffect(() => {
    const { dataset } = document.documentElement;
    const pointer = () => {
      dataset.lastInput = "pointer";
    };
    const key = (event: KeyboardEvent) => {
      // A shortcut, or a key held for a click, doesn't move by the keyboard.
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (MODIFIERS.has(event.key)) return;
      delete dataset.lastInput;
    };
    // Ahead of the control's own handlers, which may move the focus.
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", key, true);
      delete dataset.lastInput;
    };
  }, []);
  return null;
}
