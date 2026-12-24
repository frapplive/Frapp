"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useKeptMemory, useKeptView } from "@repo/hooks/kept-view";
import { backToPage } from "@/lib/address/address";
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
 * - **Closing a form, Settings, What's new or Suggestions** goes back to the
 *   page it was opened over (`useReturnTo`), not to a fixed address.
 * - **A record's back arrow or X** (a file, minutes, an event, a member)
 *   goes back to where the record was opened from (`useOpenedFrom`), however
 *   the member got back to the record itself. One open beside its place's
 *   list (`useRecordBack`) closes over that list, unless another page opened
 *   it and the list hasn't been used since: an event opened from a chat
 *   closes to the chat, and leaves the Calendar as it was before.
 *
 * Each of these, and the browser's Back, is coming back: the page opens as
 * it was left. Anything else is a link, and what its address asks for wins
 * (`useCameBack`).
 */

const {
  events,
  documents,
  members,
  photos,
  rush,
  councilRecruitment,
  councilEvents,
} = WEB_ADDRESS_PARAMS;

/** A form or a mark acted on once: no address with one is gone back to. */
const FORM_PARAMS: readonly string[] = [
  ...Object.values(ONE_SHOT_ADDRESS_PARAMS),
  events.edit,
  events.duplicate,
  events.suggestion,
  events.who,
  events.attend,
  councilEvents.edit,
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
  rush.vote,
  councilRecruitment.form,
  councilEvents.event,
];

/** A record open beside its place's list, or over it. */
const BESIDE_PARAMS: readonly string[] = [
  events.event,
  events.council,
  events.task,
  events.posting,
  members.member,
  photos.album,
  rush.prospect,
  councilRecruitment.candidate,
  councilRecruitment.chapter,
  councilEvents.chapter,
];

/**
 * How Calendar is being looked at, which a link to a task or a posting sets
 * (it opens Tasks beside it). A visit from another page puts it back.
 */
const CALENDAR_VIEWS: readonly string[] = ["calendar:view", "calendar:tasks"];

/** Pages opened over the one you were on, or a form with a path of its own. */
const WINDOW_PATHS: readonly string[] = [
  PAGE_PATHS.settings,
  PAGE_PATHS.whatsNew,
  PAGE_PATHS.suggestions,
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

const addressOf = (pathname: string, search: string) =>
  search ? `${pathname}?${search}` : pathname;
const partsOf = (address: string): [string, URLSearchParams] => {
  const [pathname, search] = address.split("?");
  return [pathname!, new URLSearchParams(search)];
};

/** The place a page belongs to. Your Profile is the Directory at you. */
const placeOf = (pathname: string) =>
  pathname === PAGE_PATHS.profile
    ? PLACE_PATHS.directory
    : (shellPageFor(pathname)?.path ?? pathname);

/**
 * The record an address opens: where its opener is kept, and the parameter
 * of one drawn in the page's place. An event or a task is the same record
 * beside the list and on its own page (`&full=1`).
 */
type OpenRecord = { key: string; cover: string | null };

function recordAt(
  pathname: string,
  params: URLSearchParams,
): OpenRecord | null {
  const cover = COVER_PARAMS.find(
    (name) => name !== events.full && params.has(name),
  );
  const name = cover ?? BESIDE_PARAMS.find((beside) => params.has(beside));
  if (name) {
    return { key: `opener:${name}=${params.get(name)}`, cover: cover ?? null };
  }
  return pathname === PAGE_PATHS.profile
    ? { key: `opener:${pathname}`, cover: null }
    : null;
}

const placeKey = (path: string) => `place:${path}`;
/** The last address that is no form and no window: where those close to. */
const RETURN_KEY = "return";
/** The address being come back to, while it is the one open. */
const BACK_KEY = "back";
/** How Calendar was being looked at when another page opened a record of it. */
const VISIT_KEY = "visit";

type Visit = [name: string, value: unknown][];

/**
 * Where a record was opened from, and the parameter of the record it was
 * reached through: the next file from a file, minutes from a file that is
 * minutes. The way back is still the first one's. `null` for one that closes
 * to its own list.
 */
type Opener = { address: string; through: string | null };

type Read = <T>(name: string) => T | undefined;

/**
 * Whether closing what is open at `address`, and then what that closes to,
 * comes to the record kept at `key`.
 */
function leadsBackTo(key: string, address: string, read: Read): boolean {
  const passed = new Set<string>();
  let at: string | undefined = address;
  while (at !== undefined) {
    const record = recordAt(...partsOf(at));
    if (!record || passed.has(record.key)) return false;
    if (record.key === key) return true;
    passed.add(record.key);
    at = read<Opener | null>(record.key)?.address;
  }
  return false;
}

/**
 * Where `record` was opened from, coming from `before`; `undefined` to leave
 * what it has, as `before` is the record itself or was opened from it: an
 * event, your Profile and the event again still close to the chat the event
 * was first opened from, not to each other.
 */
function openerFor(
  record: OpenRecord,
  place: string,
  before: string | undefined,
  read: Read,
): Opener | null | undefined {
  if (before === undefined) return null;
  if (leadsBackTo(record.key, before, read)) return undefined;
  const [path, params] = partsOf(before);
  const last = recordAt(path, params);
  const first = last ? read<Opener | null>(last.key) : null;

  if (record.cover !== null) {
    if (!last || last.cover === null) return { address: before, through: null };
    return first ? { ...first, through: last.cover } : null;
  }
  if (placeOf(path) !== place) return { address: before, through: null };
  // Another record of the same place: opened from inside it, or from the
  // list, which has let go of the page that opened the first
  // (`useSettleHere`).
  if (!first) return null;
  return placeOf(partsOf(first.address)[0]) === place
    ? null
    : { address: first.address, through: null };
}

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
  // place and then another. And before the page's own effects, which keep
  // the view a link asked for.
  useLayoutEffect(() => {
    const params = new URLSearchParams(search);
    const address = addressOf(pathname, search);
    const cameBack = read(BACK_KEY) === address;
    if (!cameBack) write(BACK_KEY, null);
    if (isPassing(pathname, params)) return;

    const place = placeOf(pathname);
    const visit = read<Visit | null>(VISIT_KEY);
    if (visit && place !== PLACE_PATHS.calendar) {
      for (const [name, value] of visit) write(name, value);
      write(VISIT_KEY, null);
    }

    const record = recordAt(pathname, params);
    if (record && !cameBack) {
      const opener = openerFor(record, place, read(RETURN_KEY), read);
      if (opener !== undefined) write(record.key, opener);
      if (
        opener &&
        record.cover === null &&
        place === PLACE_PATHS.calendar &&
        !read(VISIT_KEY)
      ) {
        const visited: Visit = CALENDAR_VIEWS.map((name) => [name, read(name)]);
        write(VISIT_KEY, visited);
      }
    }

    // A record another page opened is no part of how its place was left. Its
    // list alone, or a record of its own, is: the visit is over.
    const visiting = record?.cover === null && read(record.key);
    if (!visiting && !record?.cover) write(VISIT_KEY, null);
    if (coverAt(params) === null && !visiting) {
      // A member's card floats over the Directory's list, so the list is
      // what is gone back to.
      params.delete(members.member);
      if (shellPageFor(pathname)?.path === pathname)
        write(placeKey(pathname), addressOf(pathname, params.toString()));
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
 * The same, for a place gone back to by its row. A record left open there was
 * opened from its list, so it closes to the list, whatever page has opened
 * the same record since.
 */
function useReopening(): (address: string) => string {
  const { write } = useKeptMemory();
  const comingBack = useComingBack();
  return useCallback(
    (address) => {
      const record = recordAt(...partsOf(address));
      if (record) write(record.key, null);
      return comingBack(address);
    },
    [write, comingBack],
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
  const reopening = useReopening();
  const href = here ? path : (left ?? path);
  return { href, onClick: () => void reopening(href) };
}

/** The same, for a menu's row, read as it is pressed. */
export function useGoToPlace(): (path: string) => string {
  const { read } = useKeptMemory();
  const reopening = useReopening();
  return useCallback(
    (path) =>
      reopening(
        shellPageFor(window.location.pathname)?.path === path
          ? path
          : (read<string>(placeKey(path)) ?? path),
      ),
    [read, reopening],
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
 * Where the open record was opened from, for a back arrow that names it
 * ("Resources"), or `null` when a link opened it or it closes to its own
 * list.
 */
export function useOpenedFrom(): {
  title: string;
  path: string;
  address: string;
  through: string | null;
  /**
   * Goes Back there, past the record's own page and its panel (#9011), or
   * there in place of the record. Either way the browser's Back doesn't open
   * what was closed again.
   */
  goBack: () => void;
} | null {
  const router = useRouter();
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams().toString());
  const [opener] = useKeptView<Opener | null>(
    recordAt(pathname, params)?.key ?? null,
    null,
  );
  const comingBack = useComingBack();
  if (!opener) return null;
  const page = shellPageFor(partsOf(opener.address)[0]);
  return (
    page && {
      title: page.title,
      path: page.path,
      address: opener.address,
      through: opener.through,
      goBack: () => {
        const address = comingBack(opener.address);
        if (!backToPage(address)) router.replace(address);
      },
    }
  );
}

/**
 * The way back from a record open beside its place's list, or over it: the
 * page that opened it, or `list`, the way back to its own list.
 */
export function useRecordBack(list: { to: string; onBack: () => void }): {
  to: string;
  onBack: () => void;
} {
  const from = useOpenedFrom();
  return from ? { to: from.title, onBack: from.goBack } : list;
}

/**
 * The list beside an open record has been used (a row pressed, the month
 * turned), so the member is in this place now: the record closes to the
 * list, and the place is left as it is.
 */
export function useSettleHere(): () => void {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { read, write } = useKeptMemory();
  return useCallback(() => {
    const params = new URLSearchParams(search);
    const record = recordAt(pathname, params);
    if (!record || !read(record.key)) return;
    write(record.key, null);
    write(VISIT_KEY, null);
    params.delete(members.member);
    if (placeOf(pathname) === pathname)
      write(placeKey(pathname), addressOf(pathname, params.toString()));
  }, [pathname, search, read, write]);
}

/**
 * For an address that only leads on to another (a file that is minutes):
 * what opens next was opened from wherever this was.
 */
export function useLeadOn(): (address: string) => string {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { read, write } = useKeptMemory();
  return useCallback(
    (address) => {
      const record = recordAt(pathname, new URLSearchParams(search));
      const opener = record && read<Opener | null>(record.key);
      write(RETURN_KEY, opener?.address);
      return address;
    },
    [pathname, search, read, write],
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
