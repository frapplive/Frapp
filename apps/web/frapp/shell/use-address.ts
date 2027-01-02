"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { usePathname } from "@repo/ui/web/page-move";
import { addressWith, type AddressChanges } from "@/lib/address/address";
import {
  partsOf,
  recordAt,
  type OpenRecord,
  type PressName,
  type RecordKind,
} from "./opens-as";
import {
  paneKeyOf,
  rootOf,
  screenIn,
  underWindow,
  type Screen,
} from "./screen";
import {
  addressIn,
  closeAt,
  closeIn,
  finish,
  isFromOutside,
  isOpenIn,
  lastAt,
  leave,
  moveTo,
  nameOpener,
  openInPlaceOf,
  readScreen,
  placePageBy,
  wasCameBackTo,
} from "./screen-history";

/** The pane a page is drawn in, `null` outside the shell's panes. */
export const PaneKeyContext = createContext<string | null>(null);

/** What the window shows, for what reads the whole of it. `null` outside the shell. */
export const ScreenContext = createContext<Screen | null>(null);

/**
 * Moves the address of the page this is called in
 * (`spec/ui/web-dashboard/README.md` § History rules). The page reads it with
 * `usePathname` and `useSearchParams` from `@repo/ui/web/page-move`; an
 * address of another page is opened with that module's `Link`, `useRouter`
 * and `useOpen`.
 *
 * Once the page has gone, none of them does anything: what a late answer
 * would have moved is what the member opened since.
 */
export type PageAddressMoves = {
  /** The address now, as an event is handled. */
  now: () => string;
  /** Opens something: merges `changes` in and adds a step to Back. */
  push: (changes: AddressChanges) => void;
  /** Moves through something in place: a day, a sort, a dead id dropped. */
  replace: (changes: AddressChanges) => void;
  /**
   * Opens something in the place of all the page has open of its own, which
   * `names` are the parameters of, and of what is at the page's side: however
   * many steps those were, Back goes to the page with none of them.
   */
  instead: (changes: AddressChanges, names: readonly string[]) => void;
  /**
   * Closes something: the address without `names`, going Back to it when
   * this tab opened it from there, so Forward opens it again.
   */
  close: (names: readonly string[]) => void;
  /**
   * The same, to the address `href` of a level above (a folder's parent), or
   * to the last one it was at that `or` picks.
   */
  closeTo: (href: string, or?: (address: string) => boolean) => void;
  /** The last address it was at before that `is` picks, as `closeTo`'s `or`. */
  lastAt: (is: (address: string) => boolean) => string | undefined;
  /** Whether a link from outside opened it, and no press on another page. */
  fromOutside: () => boolean;
  /**
   * Takes a one-shot mark (`&message=`, `?setting=`) off once it has been
   * acted on. With `expected`, only while it still holds that value, so a
   * newer mark isn't lost.
   */
  consume: (name: string, expected?: string) => void;
  /**
   * Leaves the page as its arrow does: to where it was opened from. Does
   * nothing for a place, which was opened from nowhere.
   */
  leave: () => void;
  /**
   * The page is done with: its form is saved, or what it shows is deleted.
   * Leaves as `leave` does, unless something was opened over it since.
   * `opener`: a record of that kind it was opened from is done with too, and
   * `gone`: so are these wherever its arrow leads through one.
   */
  finish: (also?: { opener?: RecordKind; gone?: readonly string[] }) => void;
  /**
   * Puts the page where a press in it does: Take notes, in an event opened to
   * check, gives it the middle, and what it was beside moves to its side.
   */
  placeBy: (press: PressName) => void;
};

const without = (names: readonly string[]): AddressChanges =>
  Object.fromEntries(names.map((name) => [name, null]));

function movesOf(key: string | null): PageAddressMoves {
  const now = () => addressIn(key);
  const to = (changes: AddressChanges) => addressWith(now(), changes);
  const replace = (changes: AddressChanges) =>
    moveTo(to(changes), { key, mode: "replace" });
  return {
    now,
    push: (changes) => {
      if (isOpenIn(key)) moveTo(to(changes), { key, mode: "push" });
    },
    replace,
    instead: (changes, names) =>
      openInPlaceOf(key, to({ ...without(names), ...changes }), without(names)),
    close: (names) => closeIn(key, without(names)),
    closeTo: (href, or) => closeAt(key, addressWith(href, {}), or),
    lastAt: (is) => lastAt(key, is),
    fromOutside: () => isFromOutside(key),
    consume: (name, expected) => {
      const value = new URL(now(), window.location.href).searchParams.get(name);
      if (value === null) return;
      if (expected !== undefined && value !== expected) return;
      replace({ [name]: null });
    },
    leave: () => leave(key),
    finish: (also) => finish(key, also),
    placeBy: (press) => placePageBy(key, press),
  };
}

export function useAddress(): PageAddressMoves {
  const key = useContext(PaneKeyContext);
  return useMemo(() => movesOf(key), [key]);
}

/**
 * The record open over the page, which a list holds lit as the row it came
 * from. `null` with none open.
 */
export function useOpenRecord(): OpenRecord | null {
  const screen = useContext(ScreenContext);
  const shown = screen && underWindow(screen);
  const address = shown?.over ? shown.address : null;
  return useMemo(
    () => (address === null ? null : recordAt(address)),
    [address],
  );
}

/**
 * The address of the page this one was opened over as it opened, `null` for
 * a place. A link from outside is over its own place.
 */
export function useOpenedOver(): string | null {
  const screen = useContext(ScreenContext);
  const key = useContext(PaneKeyContext);
  const [over] = useState(() => {
    const here = screen && key !== null ? screenIn(screen, key) : null;
    return here && !here.alone ? (here.over?.address ?? null) : null;
  });
  return over;
}

/**
 * Whether what is open over a page was found by the search the page has open
 * (`OpensAt`), which then stands at its side.
 */
export function useShowsResult(): boolean {
  const screen = useContext(ScreenContext);
  return screen !== null && underWindow(screen).result === true;
}

/**
 * Says what the record a form changes is called, once it is read, for the
 * form's arrow back to it.
 */
export function useNamesOpener(name: string | undefined): void {
  const key = useContext(PaneKeyContext);
  useLayoutEffect(
    () => (name === undefined ? undefined : nameOpener(key, name)),
    [key, name],
  );
}

/** The record a form changes, where that is what is open. */
const CHANGED_BY: Partial<Record<RecordKind, RecordKind>> = {
  "edit-event": "event",
  "edit-task": "task",
  "edit-posting": "posting",
  "edit-minutes": "minutes",
  "edit-council-event": "council-event",
  "edit-suggestion": "suggestion",
};

/**
 * The id of the record open over the page when it is one of `kinds`, or the
 * form that changes it: the row a list holds lit. `null` for any other.
 */
export function useOpenId(...kinds: readonly RecordKind[]): string | null {
  const open = useOpenRecord();
  return open && kinds.includes(shownIn(open)) ? open.id : null;
}

const shownIn = ({ kind }: OpenRecord): RecordKind => CHANGED_BY[kind] ?? kind;

/**
 * The records `ids` are gone, deleted from wherever (a series takes every
 * meeting of it): the page of one that is open, or the form that changes it,
 * closes, and anything else that is open stays.
 */
export function finishRecord(
  kind: RecordKind,
  ...ids: readonly string[]
): void {
  for (let screen: Screen | null = readScreen(); screen; screen = screen.over) {
    const open = recordAt(screen.address);
    if (!open?.id || !ids.includes(open.id) || shownIn(open) !== kind) continue;
    // A form was opened from the record, which is done with too.
    finish(paneKeyOf(screen), { gone: ids });
    return;
  }
}

/** Shows `href` in place of the record that is open. */
export function showInstead(href: string): void {
  moveTo(href, { key: null, mode: "replace" });
}

/**
 * Whether the record at `address` is what is open now: asked once something
 * is done to a row of a list, as another may have been opened since.
 */
export const isOpenNow = (address: string): boolean =>
  paneKeyOf(readScreen()) === recordAt(address)?.key;

/**
 * Called at a press that opens something once it is answered. What it returns
 * says then whether the member is still where they pressed it: over what they
 * opened since, or on a page they went on to, it opens nothing.
 */
export function sameOpen(): () => boolean {
  const open = () => paneKeyOf(readScreen());
  const then = open();
  return () => open() === then;
}

/**
 * The address of the place the window is at, whatever is open over it: the
 * one whose row is lit. Outside the shell, the page's own.
 */
export function usePlaceAddress(): string {
  const screen = useContext(ScreenContext);
  const pathname = usePathname() ?? "/";
  return screen ? rootOf(screen).address : pathname;
}

export const usePlacePathname = (): string =>
  partsOf(usePlaceAddress()).pathname;

/**
 * Whether the page was come back to, and so opens as it was left: what its
 * address asks for (`?view=tasks`, a day) was answered the first time, so
 * someone who opened a task from Month comes back to Month. Otherwise a link
 * opened it, and its ask wins.
 */
export function useCameBack(): boolean {
  const [cameBack] = useState(wasCameBackTo);
  return cameBack;
}
