"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useKeptMemory, useKeptView } from "@repo/hooks/kept-view";
import { PAGE_PATHS, PLACE_PATHS, shellPageFor } from "./pages";

/**
 * Going back finds things where they were (Paul, 2026-12-22, #8644).
 *
 * A page's view, month, filters and scroll are kept by the page
 * (`@repo/hooks/kept-view`, `PaneBody`'s `keep`). What it keeps in its
 * address (a folder, a tab, a sort, the record beside the list) is
 * remembered here, for two moves:
 *
 * - **A sidebar row** opens its place at the address it was left at
 *   (`usePlaceHref`). Pressed while the place is open, it goes to the place
 *   itself, as a phone's tab does, so there is always a way out of a folder.
 * - **Closing a form or a page that took the page's place** goes back to
 *   where it was opened from (`useReturnTo`), not to a fixed address.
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

/** A record drawn in the page's place, with a back arrow of its own. */
const COVER_PARAMS: readonly string[] = [
  events.full,
  events.meeting,
  events.minutes,
  events.part,
  documents.document,
];

/** Pages opened over the one you were on, or a form with a path of its own. */
const COVER_PATHS: readonly string[] = [
  PAGE_PATHS.settings,
  PAGE_PATHS.whatsNew,
  "/backwork/upload",
];

const holds = (params: URLSearchParams, names: readonly string[]) =>
  names.some((name) => params.has(name));

/** Whether `params` have a form open: a place is never left at one. */
export function isFormAddress(params: URLSearchParams): boolean {
  return holds(params, FORM_PARAMS);
}

/** Whether closing something opened from this address goes back to it. */
export function isReturnAddress(
  pathname: string,
  params: URLSearchParams,
): boolean {
  return (
    !isFormAddress(params) &&
    !holds(params, COVER_PARAMS) &&
    !COVER_PATHS.some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    )
  );
}

const placeKey = (path: string) => `place:${path}`;
const leftKey = (path: string) => `left:${path}`;
const RETURN_KEY = "return";

/** Remembers each address as the shell shows it. Reads the address, so it
 *  sits in a Suspense boundary. */
export function RememberAddress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { write } = useKeptMemory();
  useEffect(() => {
    const params = new URLSearchParams(search);
    const address = search ? `${pathname}?${search}` : pathname;
    if (isReturnAddress(pathname, params)) write(RETURN_KEY, address);
    // A member's card floats over the Directory's list, so the list is what
    // is gone back to.
    if (!isFormAddress(params) && !params.has(members.member)) {
      const page = shellPageFor(pathname);
      if (page?.path === pathname) write(placeKey(page.path), address);
    }
  }, [pathname, search, write]);
  return null;
}

/**
 * Where a sidebar row leads: the place as it was left, or, while it is open
 * (`here`), the place itself.
 */
export function usePlaceHref(path: string, here: boolean): string {
  const [left] = useKeptView<string | null>(placeKey(path), null);
  return here ? path : (left ?? path);
}

/** The same, read as a menu's row is pressed. */
export function usePlaceAddress(): (path: string) => string {
  const { read } = useKeptMemory();
  return useCallback(
    (path) =>
      shellPageFor(window.location.pathname)?.path === path
        ? path
        : (read<string>(placeKey(path)) ?? path),
    [read],
  );
}

/**
 * Where closing goes back to: the address this was opened from, or
 * `fallback` when it was opened by a link. `within` keeps it to one place,
 * for a page that only ever closes to its own list.
 */
export function useReturnTo(): (fallback: string, within?: string) => string {
  const { read } = useKeptMemory();
  return useCallback(
    (fallback, within) => {
      const from = read<string>(RETURN_KEY);
      if (from === undefined) return fallback;
      return within === undefined || from.split("?")[0] === within
        ? from
        : fallback;
    },
    [read],
  );
}

/**
 * Whether the page is back at the address it was last left at. Then it
 * opens as it was left, and what that address asks for (`?view=tasks`, a
 * day) was answered the first time: someone who opened a task from Month
 * comes back to Month. Any other address is a link, and its ask wins.
 */
export function useLeftHere(path: string): boolean {
  const search = useSearchParams().toString();
  const { read, write } = useKeptMemory();
  const key = leftKey(path);
  const [left] = useState(() => read<string>(key) === search);
  useEffect(() => {
    if (!isFormAddress(new URLSearchParams(search))) write(key, search);
  }, [key, search, write]);
  return left;
}

/**
 * Where the page over this one was opened from, for a back arrow that names
 * it ("Resources"), or `null` when a link opened it.
 */
export function useOpenedFrom(): {
  title: string;
  path: string;
  address: string;
} | null {
  const [address] = useKeptView<string | null>(RETURN_KEY, null);
  if (address === null) return null;
  const page = shellPageFor(address.split("?")[0]!);
  return page && { title: page.title, path: page.path, address };
}

/**
 * Back to Calendar from a task's own page: Calendar as it was left, or
 * `fallback` (its Tasks) when a link opened the task and Calendar never was.
 */
export function useCalendarHome(): (fallback: string) => string {
  const { read } = useKeptMemory();
  return useCallback(
    (fallback) =>
      read(leftKey(PLACE_PATHS.calendar)) === undefined
        ? fallback
        : PLACE_PATHS.calendar,
    [read],
  );
}
