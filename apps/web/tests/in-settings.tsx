import type { ComponentType, ReactNode } from "react";
import { settingsAddress, type SettingsPageView } from "@repo/hooks";
import { vi } from "vitest";
import { inShell } from "./in-shell";

// The shell around the panes asks the API what was seen; no page here does.
vi.mock("@/frapp/shell/reads-notices", () => ({ ReadsNotices: () => null }));

/** Which page inside the page the address opens (`?view=`, `&item=`). */
export type SettingsSpecLevel = { view?: SettingsPageView; item?: string };

/**
 * Draws one of Settings' pages at its address, over Chat, each page inside it
 * a step of that address as in the window (`settings/use-levels.ts`): what a
 * row opens is drawn, and the browser's Back goes up one.
 */
export function inSettings(
  at: string,
  draw: (level: SettingsSpecLevel) => ReactNode,
  wrapper?: ComponentType<{ children: ReactNode }>,
) {
  return inShell({
    at,
    wrapper,
    draw: ({ address }) => {
      const [pathname = "", search] = address.split("?");
      const level = settingsAddress(pathname, search);
      if (!level) return <p>The page under Settings</p>;
      const { view, item } = level;
      return draw({ view, item });
    },
  });
}
