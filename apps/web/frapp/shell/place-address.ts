"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useKeptMemory, useKeptView } from "@repo/hooks/kept-view";
import { PAGE_PATHS, PLACE_PATHS, shellPageFor } from "./pages";

/**
 * Going back finds things where they were (Paul, 2026-12-22, #8644).
 *
 * A page's view, month, filters and scroll are kept by the page
 * (`@repo/hooks/kept-view`, `PaneBody`'s `keep`). What it keeps in its
 * address (a folder, a tab, a sort, the record beside the list) is
 * remembered here, for three moves:
 *
 * - **A sidebar row** opens its place at the address it was left at
 *   (`usePlaceLink`). Pressed while the place is open, it goes to the place
 *   itself, as a phone's tab does, so there is always a way out of a folder.
 * - **Closing a form, Settings or What's new** goes back to the page it was
 *   opened over (`useReturnTo`), not to a fixed address.
 * - **A record's own back arrow** (a file, minutes) goes back to where the
 *   record was opened from (`useOpenedFrom`), however the member got back to
 *   the record itself.
 *
 * Each of these, and the browser's Back, is coming back: the page opens as
 * it was left. Anything else is a link, and what its address asks for wins
 * (`useCameBack`).
 */

const { events, documents, members } = WEB_ADDRESS_PARAMS;

/** A form or a mark acted on once: no address with one is gone back to. */
const FORM_PARAMS: readonly string[] = [
  ...Object.values(ONE_SHOT_ADDRESS_PARAMS),
  events.edit,
  events.duplicate,
  events.suggestion,
  events.who,
  events.attend,
  documents.panel,
  documents.access,
];

/**
 * A record drawn in the page's place, with a back arrow of its own. A place
 * is not left at one: its row opens the list the record was read from.
 */
const COVER_PARAMS: readonly string[] = [
  events.full,
  events.part,
  events.meeting,
  events.minutes,
  documents.document,
];

/** Pages opened over the one you were on, or a form with a path of its own. */
const WINDOW_PATHS: readonly string[] = [
  PAGE_PATHS.settings,
  PAGE_PATHS.whatsNew,
  "/backwork/upload",
];

/** Whether the address is a form or a window, which nothing goes back to. */
export function isPassing(pathname: string, params: URLSearchParams): boolean {
  return (
    FORM_PARAMS.some((name) => params.has(name)) ||
    WINDOW_PATHS.some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    )
  );
}

/** The parameter of the record drawn in the page's place, or `null`. */
export function coverAt(params: URLSearchParams): string | null {
  return COVER_PARAMS.find((name) => params.has(name)) ?? null;
}

const paramsOf = (address: string) =>
  new URLSearchParams(address.split("?")[1] ?? "");
const addressOf = (pathname: string, search: string) =>
  search ? `${pathname}?${search}` : pathname;

const placeKey = (path: string) => `place:${path}`;
const openerKey = (cover: string, params: URLSearchParams) =>
  `opener:${cover}=${params.get(cover)}`;
/** The last address that is no form and no window: where those close to. */
const RETURN_KEY = "return";
/** The address being come back to, while it is the one open. */
const BACK_KEY = "back";

/**
 * Where a record was opened from, and the parameter of the record it was
 * reached through: the next file from a file, minutes from a file that is
 * minutes. The way back is still the first one's.
 */
type Opener = { address: string; through: string | null };

/** Remembers each address as the shell shows it. Reads the address, so it
 *  sits in a Suspense boundary. */
export function RememberAddress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { read, write } = useKeptMemory();

  useEffect(() => {
    // Back and Forward, and every close that goes Back.
    const onPop = () => {
      const { pathname: path, search: query } = window.location;
      write(BACK_KEY, addressOf(path, new URLSearchParams(query).toString()));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [write]);

  // Before the paint, so a record's back arrow is never drawn naming one
  // place and then another.
  useLayoutEffect(() => {
    const params = new URLSearchParams(search);
    const address = addressOf(pathname, search);
    const cameBack = read(BACK_KEY) === address;
    if (!cameBack) write(BACK_KEY, null);
    if (isPassing(pathname, params)) return;

    const cover = coverAt(params);
    if (cover === null) {
      // A member's card floats over the Directory's list, so the list is
      // what is gone back to.
      params.delete(members.member);
      if (shellPageFor(pathname)?.path === pathname)
        write(placeKey(pathname), addressOf(pathname, params.toString()));
    } else if (!cameBack) {
      const key = openerKey(cover, params);
      const before = read<string>(RETURN_KEY);
      const beforeParams = paramsOf(before ?? "");
      const through = coverAt(beforeParams);
      if (through === null) {
        write(key, before === undefined ? null : { address: before, through });
      } else if (openerKey(through, beforeParams) !== key) {
        const first = read<Opener | null>(openerKey(through, beforeParams));
        write(key, first ? { ...first, through } : null);
      }
    }
    write(RETURN_KEY, address);
  }, [pathname, search, read, write]);
  return null;
}

/** Marks an address as being come back to, and answers it, for the push. */
function useComingBack(): (address: string) => string {
  const { write } = useKeptMemory();
  return useCallback(
    (address) => {
      write(BACK_KEY, address);
      return address;
    },
    [write],
  );
}

/**
 * Whether the page was come back to, and so opens as it was left: what its
 * address asks for (`?view=tasks`, a day) was answered the first time, so
 * someone who opened a task from Month comes back to Month. Otherwise a link
 * opened it, and its ask wins.
 */
export function useCameBack(): boolean {
  const address = addressOf(usePathname(), useSearchParams().toString());
  const { read } = useKeptMemory();
  const [cameBack] = useState(() => read(BACK_KEY) === address);
  return cameBack;
}

/**
 * Where a sidebar row leads: the place as it was left, or, while it is open
 * (`here`), the place itself.
 */
export function usePlaceLink(
  path: string,
  here: boolean,
): { href: string; onClick: () => void } {
  const [left] = useKeptView<string | null>(placeKey(path), null);
  const comingBack = useComingBack();
  const href = here ? path : (left ?? path);
  return { href, onClick: () => void comingBack(href) };
}

/** The same, for a menu's row, read as it is pressed. */
export function useGoToPlace(): (path: string) => string {
  const { read } = useKeptMemory();
  const comingBack = useComingBack();
  return useCallback(
    (path) =>
      comingBack(
        shellPageFor(window.location.pathname)?.path === path
          ? path
          : (read<string>(placeKey(path)) ?? path),
      ),
    [read, comingBack],
  );
}

/** The page a form or a window was opened over, or `null` from a link. */
export function useOpenedOver(): string | null {
  return useKeptView<string | null>(RETURN_KEY, null)[0];
}

/**
 * Closes a form or a window: the page it was opened over, or `fallback` when
 * a link opened it. Called as it closes.
 */
export function useReturnTo(): (fallback: string) => string {
  const { read } = useKeptMemory();
  const comingBack = useComingBack();
  return useCallback(
    (fallback) => {
      const over = read<string>(RETURN_KEY);
      return over === undefined ? fallback : comingBack(over);
    },
    [read, comingBack],
  );
}

/**
 * Where the record in the page's place was opened from, for a back arrow
 * that names it ("Resources"), or `null` when a link opened it.
 */
export function useOpenedFrom(): {
  title: string;
  path: string;
  address: string;
  through: string | null;
  /** Goes there: called for the push. */
  goBack: () => string;
} | null {
  const params = new URLSearchParams(useSearchParams().toString());
  const cover = coverAt(params);
  const [opener] = useKeptView<Opener | null>(
    cover === null ? null : openerKey(cover, params),
    null,
  );
  const comingBack = useComingBack();
  if (!opener) return null;
  const page = shellPageFor(opener.address.split("?")[0]!);
  return (
    page && {
      title: page.title,
      path: page.path,
      address: opener.address,
      through: opener.through,
      goBack: () => comingBack(opener.address),
    }
  );
}

/**
 * Back to Calendar from a task's own page: Calendar as it was left, or
 * `fallback` (its Tasks) when a link opened the task and Calendar never was.
 */
export function useCalendarHome(): (fallback: string) => string {
  const { read } = useKeptMemory();
  return useCallback(
    (fallback) =>
      read(placeKey(PLACE_PATHS.calendar)) === undefined
        ? fallback
        : PLACE_PATHS.calendar,
    [read],
  );
}
