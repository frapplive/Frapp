"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  parseShapeChoice,
  shapeOverrides,
  type ShapeChoice,
} from "@repo/theme/tokens";

/**
 * The preview's corners-and-spacing switch on web and the desktop app
 * (#6720): Paul tries each set of radii and margins on his own screens, then
 * picks one, and the pick is written into the tokens. Temporary: this file,
 * its menu rows and `shapeSets` go in the PR that settles the tokens.
 *
 * Every class in the new tree reads its radius and spacing from the
 * stylesheet's variables (`fr:rounded-pane` is
 * `border-radius: var(--fr-radius-pane)`), so one style element over the
 * root changes every screen, every menu and every dialog at once, with no
 * reload. The pick is this browser's own, kept in local storage.
 */

export const SHAPE_STORAGE_KEY = "frapp_shape_preview";

/** Told to every subscriber in this tab when the pick changes here. */
const CHANGED = "frapp-shape-preview";

/** `windowInset` → `window-inset`, as the generated stylesheet names it. */
const kebab = (key: string) =>
  key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/**
 * The variables a choice writes over the root, as one rule. Empty for
 * today's tokens, which are already the stylesheet's own values.
 */
export function shapeCss(choice: ShapeChoice): string {
  if (choice.set === "today" && choice.roundControls) return "";
  const { radius, size } = shapeOverrides(choice);
  const lines = [
    ...Object.entries(radius).map(
      ([key, value]) => `--fr-radius-${kebab(key)}: ${value}px;`,
    ),
    ...Object.entries(size).map(
      ([key, value]) => `--fr-spacing-${kebab(key)}: ${value}px;`,
    ),
  ];
  // Unlayered, and after the stylesheet, so it beats the theme layer's own
  // declarations of the same variables.
  return `:root { ${lines.join(" ")} }`;
}

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(SHAPE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** The pick as stored, and a way to change it. */
export function useShapeChoice(): [ShapeChoice, (next: ShapeChoice) => void] {
  // The raw string is the snapshot, so an unchanged pick is the same value
  // and nothing redraws; the server has no pick and draws today's.
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const choose = useCallback((next: ShapeChoice) => {
    try {
      window.localStorage.setItem(SHAPE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage refused (a private window): there is nowhere to keep the
      // pick, so the screens stay as they are.
    }
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return [parseShapeChoice(raw), choose];
}

/** Mounted once in the new tree's root: the picked set over the tokens. */
export function ShapePreview() {
  const [choice] = useShapeChoice();
  const css = shapeCss(choice);
  return css ? <style data-shape-preview="">{css}</style> : null;
}
