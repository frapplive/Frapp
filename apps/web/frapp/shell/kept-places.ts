"use client";

import { useCallback, useContext, useLayoutEffect } from "react";
import { useKeptMemory, useKeptView } from "@repo/hooks/kept-view";
import { PageMovesContext, useRouter } from "@repo/ui/web/page-move";
import { ONE_SHOT_ADDRESS_PARAMS } from "@repo/validation";
import { addressWith } from "@/lib/address/address";
import { partsOf } from "./opens-as";
import { SHELL_PAGES } from "./pages";
import { usePlaceAddress, usePlacePathname } from "./use-address";

/**
 * Each place is found as it was left (Paul, 2026-12-22, #8644): its row
 * opens it at the address it last had, a folder or a tab with it. Pressed
 * while the place is open, it goes to the place itself, as a phone's tab
 * does, so there is always a way out of a folder.
 *
 * A record opened over a place is no part of it, so leaving for another
 * place closes it. A page's view, filters and scroll are the page's own to
 * keep (`@repo/hooks/kept-view`, `PaneBody`'s `keep`).
 */

const placeKey = (path: string) => `place:${path}`;

/** What is acted on once, which coming back never does again. */
const MARKS = Object.fromEntries(
  Object.values(ONE_SHOT_ADDRESS_PARAMS).map((name) => [name, null]),
);

/** Keeps the address of the place the window is at. */
export function useRememberPlace(): void {
  const address = usePlaceAddress();
  const { write } = useKeptMemory();
  useLayoutEffect(() => {
    const { pathname } = partsOf(address);
    if (SHELL_PAGES.some((page) => page.path === pathname)) {
      write(placeKey(pathname), addressWith(address, MARKS));
    }
  }, [address, write]);
}

/** Shows a place whole, with nothing to go back to. `false`: only Next can. */
export function useShowPlace(): (address: string) => boolean {
  const moves = useContext(PageMovesContext);
  return useCallback(
    (address) => moves?.go(address, "push", "place") ?? false,
    [moves],
  );
}

/**
 * Where a sidebar row leads: the place as it was left, or, while it is open
 * (`here`), the place itself.
 */
export function usePlaceLink(
  path: string,
  here: boolean,
): {
  href: string;
  onNavigate: (event: { preventDefault: () => void }) => void;
} {
  const [left] = useKeptView<string | null>(placeKey(path), null);
  const show = useShowPlace();
  const href = here ? path : (left ?? path);
  return {
    href,
    onNavigate: (event) => {
      if (show(href)) event.preventDefault();
    },
  };
}

/** The same, for a menu's row. */
export function useGoToPlace(): (path: string) => void {
  const at = usePlacePathname();
  const { read } = useKeptMemory();
  const show = useShowPlace();
  const router = useRouter();
  return useCallback(
    (path) => {
      const address =
        at === path ? path : (read<string>(placeKey(path)) ?? path);
      if (!show(address)) router.push(address);
    },
    [at, read, show, router],
  );
}
