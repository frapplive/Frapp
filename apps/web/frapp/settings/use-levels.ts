"use client";

import { useContext, useLayoutEffect, useMemo, useRef } from "react";
import type { SettingsPageView } from "@repo/hooks";
import { addressWith } from "@/lib/address/address";
import { useAddress } from "../shell/use-address";
import { OpenedFromContext } from "./level-back";

/** A page one of Settings' pages opens inside it, and which of its kind. */
export type SettingsLevel = { view: SettingsPageView; item?: string };

const addressing = (level?: SettingsLevel) => ({
  view: level?.view ?? null,
  item: level?.item ?? null,
});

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
  const openedFrom = useContext(OpenedFromContext);
  const here = useRef(false);
  // In the layout pass, so an effect of a page drawn with this one, which
  // runs before this one's would, can already move it.
  useLayoutEffect(() => {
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
      /**
       * Out of the one open, by its arrow or because it is done with: to the
       * page it was opened from (a role, from a line of Logs), else up to
       * `level`, or to the page itself.
       */
      back: (level?: SettingsLevel) => {
        if (!here.current) return;
        if (openedFrom) openedFrom.onBack();
        else closeTo(addressWith(now(), addressing(level)));
      },
    };
  }, [now, push, replace, closeTo, openedFrom]);
}
