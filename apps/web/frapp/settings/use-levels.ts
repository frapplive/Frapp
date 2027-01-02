"use client";

import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import type { SettingsPageView } from "@repo/hooks";
import { addressWith } from "@/lib/address/address";
import { useAddress } from "../shell/use-address";

/** A page one of Settings' pages opens inside it, and which of its kind. */
export type SettingsLevel = { view: SettingsPageView; item?: string };

const addressing = (level?: SettingsLevel) => ({
  view: level?.view ?? null,
  item: level?.item ?? null,
});

/** An arrow: what it is named for, and where it goes. */
type WayBack = { to: string; onBack: () => void };

/**
 * The page of the window that the level shown was opened from, where that is
 * another page than the one it is in: a role, from a line of Logs.
 */
export const OpenedFromContext = createContext<WayBack | null>(null);

/** A level's arrow: back to where it was opened from, else up to `own`. */
export const useWayBack = (own: WayBack): WayBack =>
  useContext(OpenedFromContext) ?? own;

/** Opens one from a row. */
export type OpenLevel = (view: SettingsPageView, item?: string) => void;

/**
 * The levels inside a Settings page (`?view=`, `&item=`). Each is a step of
 * the address, so the browser's Back goes up one as the page's own arrow
 * does, and a link lands on it. A save that ends after the member has gone
 * elsewhere moves nothing.
 */
export function useLevels() {
  const { now, push, replace, closeTo } = useAddress();
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return useMemo(() => {
    const open: OpenLevel = (view, item) => {
      if (here.current) push(addressing({ view, item }));
    };
    const become: OpenLevel = (view, item) => {
      if (here.current) replace(addressing({ view, item }));
    };
    return {
      open,
      /** In place of the one open: what its form made. */
      become,
      /** Up to `level`, or to the page itself. */
      back: (level?: SettingsLevel) => {
        if (here.current) closeTo(addressWith(now(), addressing(level)));
      },
    };
  }, [now, push, replace, closeTo]);
}
