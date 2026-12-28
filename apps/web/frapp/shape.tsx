"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useUpdateUserSettings, useUserSettings } from "@repo/hooks";
import {
  DEFAULT_SHAPE,
  parseShape,
  shapeOverrides,
  type ShapeSetName,
} from "@repo/theme/tokens";
import { SHAPE_WORDS } from "@repo/validation";
import { errorToast } from "@repo/ui/web/toast";
import { failureLine } from "@repo/hooks/error-copy";

/**
 * A member's density on web and the desktop app (#7947; corners and spacing
 * until then, #6720). Corners are everyone's; a set changes spacing only.
 * The pick lives on their account (`GET` and `PATCH /v1/settings`,
 * `shape`), so it follows them to every device.
 *
 * Every class in the new tree reads its spacing from the stylesheet's
 * variables (`fr:p-pane-pad` reads `var(--fr-spacing-pane-pad)`), so one
 * style element over the
 * root changes every screen, every menu and every dialog at once, with no
 * reload.
 *
 * This browser also keeps a copy in local storage. It is only a cache: the
 * preview gate can open the page before the settings read has answered, and
 * without the copy a member on a tighter set would see Soft first on every
 * load. (What the server does paint first, the app's empty frame, has its
 * own copy: `shell/keep-frame.tsx`.) The account's answer always wins, and
 * rewrites the copy.
 */

export const SHAPE_STORAGE_KEY = "frapp_shape";

/** Told to every subscriber in this tab when the copy changes here. */
const CHANGED = "frapp-shape";

/** `windowInset` → `window-inset`, as the generated stylesheet names it. */
const kebab = (key: string) =>
  key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/**
 * The variables a set writes over the root, as one rule. Empty for Soft,
 * whose values are already the stylesheet's own. `over` is the element it
 * writes them on.
 */
export function shapeCss(set: ShapeSetName, over = ":root"): string {
  if (set === DEFAULT_SHAPE) return "";
  const { size } = shapeOverrides(set);
  const lines = Object.entries(size).map(
    ([key, value]) => `--fr-spacing-${kebab(key)}: ${value}px;`,
  );
  // Unlayered, and after the stylesheet, so it beats the theme layer's own
  // declarations of the same variables.
  return `${over} { ${lines.join(" ")} }`;
}

function readCopy(): string | null {
  try {
    return window.localStorage.getItem(SHAPE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeCopy(set: ShapeSetName): void {
  try {
    window.localStorage.setItem(SHAPE_STORAGE_KEY, set);
  } catch {
    // Storage refused (a private window): the next load draws Soft until
    // the settings read answers.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/**
 * The member's set, and a way to change it. The account's value once the
 * settings read has answered; this browser's copy until then.
 *
 * A pick is optimistic (`useUpdateUserSettings` draws it at once and takes
 * it back if the save fails), and a failed save says so.
 */
export function useShape({
  account = true,
}: {
  /**
   * False where nobody may be signed in (the public pages, #7422): the
   * settings read is skipped and this browser's copy is the set.
   */
  account?: boolean;
} = {}): [ShapeSetName, (next: ShapeSetName) => void] {
  const saved = useUserSettings({ enabled: account }).data?.shape;
  const { mutateAsync } = useUpdateUserSettings();
  // The server has no copy and draws Soft.
  const copy = useSyncExternalStore(subscribe, readCopy, () => null);
  const set = parseShape(saved ?? copy);

  // Only when the account's value changes here, never because the copy
  // did. Another tab's write arrives as a `storage` event, and a tab that
  // answered it by writing its own (older) settings read back would have
  // the two tabs overwriting each other without end.
  useEffect(() => {
    if (saved && saved !== readCopy()) writeCopy(saved);
  }, [saved]);

  const choose = useCallback(
    (next: ShapeSetName) => {
      mutateAsync({ shape: next }).catch((error: unknown) =>
        errorToast({
          line: failureLine(error, SHAPE_WORDS.notSaved),
          track: "shape: not saved",
        }),
      );
    },
    [mutateAsync],
  );
  return [set, choose];
}

/** Mounted once in the new tree's root: the member's set over the tokens. */
export function ShapeStyle({ account = true }: { account?: boolean }) {
  const [set] = useShape({ account });
  const css = shapeCss(set);
  return css ? <style data-shape="">{css}</style> : null;
}
