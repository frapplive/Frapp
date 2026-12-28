"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  isSettingsPath,
  settingsAddress,
  type SettingsArea,
  type SettingsPage,
} from "@repo/hooks";
import {
  backToAddress,
  goWithinPage,
  pushAddressHref,
} from "@/lib/address/address";
import { useWholeWindowForm } from "@repo/ui/web/window-form";
import { scrollWithin } from "@repo/ui/web/scroll-within";

/** The list's own address in each group, where no page is picked. */
const LISTS: Readonly<Record<SettingsArea, string>> = {
  personal: "/settings",
  chapter: "/settings/chapter",
};

/** Whether an address is the list itself, with no page picked from it. */
export function isSettingsList(address: string): boolean {
  const { pathname } = new URL(address, window.location.href);
  const at = settingsAddress(pathname);
  return at !== undefined && at.slug === undefined;
}

/**
 * Settings in a window too narrow for its list and a page side by side
 * (#8859): one of the two at a time, picked by the address. The list's
 * address, or a search, shows the list; a page's address shows the page. A
 * wider window shows both.
 */
export function useOneColumn({
  area,
  picked,
  searching,
  page,
  ready,
}: {
  area: SettingsArea;
  /** Whether the address names a page. */
  picked: boolean;
  searching: boolean;
  /** The page the address opens, in a wider window with none named too. */
  page: SettingsPage | undefined;
  /** Whether the list has every page it will have. */
  ready: boolean;
}) {
  const oneColumn = useWholeWindowForm() === "rail";
  const showsPage = !oneColumn || (picked && !searching);
  const showsList = !oneColumn || !showsPage;

  // The list marks the page last opened from it, so it is found again.
  const [lastPage, setLastPage] = useState<SettingsPage>();
  if (showsPage && page && page.id !== lastPage?.id) setLastPage(page);

  // Going back finds the list where it was left; the chapter's door, which
  // nothing was opened from, starts at the Chapter group.
  const list = useRef<HTMLDivElement>(null);
  const top = useRef<number>(undefined);
  useLayoutEffect(() => {
    const node = list.current;
    if (!oneColumn || !showsList || !node) return;
    if (top.current !== undefined) node.scrollTop = top.current;
    else if (area === "chapter") {
      scrollWithin(node.querySelector("#settings-chapter"), {
        block: "start",
        container: node,
      });
    }
    // Only as the list comes in or fills, not as the group changes under it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oneColumn, showsList, ready]);

  // What leaves takes the focus with it, so what comes in is given it: the
  // page's arrow, or the row the page was opened by.
  const arrow = useRef<HTMLButtonElement>(null);
  const before = useRef({ oneColumn, showsPage });
  useEffect(() => {
    const was = before.current;
    before.current = { oneColumn, showsPage };
    if (!oneColumn || !was.oneColumn || was.showsPage === showsPage) return;
    if (showsPage) return arrow.current?.focus();
    const row = list.current?.querySelector<HTMLElement>("[aria-current=page]");
    row?.focus({ preventScroll: true });
    scrollWithin(row, { container: list.current });
  }, [oneColumn, showsPage]);

  return {
    oneColumn,
    showsPage,
    showsList,
    lastPage,
    list,
    arrow,
    keepListPlace: () => {
      if (oneColumn && !searching) top.current = list.current?.scrollTop;
    },
    /**
     * Opens an address in place, and says whether it is one of Settings'.
     * Over the list alone it is marked as opened from it, so the arrow can
     * go Back there and Forward opens the page again.
     */
    openInPlace: (href: string): boolean => {
      const { pathname } = new URL(href, window.location.href);
      if (
        !oneColumn ||
        !isSettingsList(window.location.href) ||
        !isSettingsPath(pathname)
      ) {
        return goWithinPage(href, "push", isSettingsPath);
      }
      pushAddressHref(href);
      return true;
    },
    /** The arrow: Back to the list, or the list in the page's place. */
    backToList: () => {
      if (!backToAddress(isSettingsList)) {
        goWithinPage(LISTS[area], "replace", isSettingsPath);
      }
    },
  };
}
