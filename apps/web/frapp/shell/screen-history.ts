import type { OpensAt } from "@repo/ui/web/page-move";
import {
  addressWith,
  currentAddress,
  ownState,
  type AddressChanges,
} from "@/lib/address/address";
import { pageNameAt, partsOf, recordAt, type RecordKind } from "./opens-as";
import {
  backOf,
  landsAs,
  opened,
  paneKeyOf,
  screenIn,
  stepped,
  toPlace,
  underWindow,
  withAddressIn,
  withNames,
  without,
  type Screen,
} from "./screen";

/**
 * The screen on the browser's history entry, and every move that writes one
 * (`spec/ui/web-dashboard/README.md` § History rules).
 *
 * The address bar names what was opened last; the whole screen is in the
 * entry's state, so Back, Forward and a reload put back the page beside it
 * too. An address with no state of ours (a link from outside) lands as
 * `landsAs` says.
 *
 * Next folds `pushState` and `replaceState` into its router, for a state
 * without its own mark (`ownState`).
 */

/** The state key the screen is under. */
const SCREEN_KEY = "frappScreen";

/**
 * The state key of the entries under this one that this tab pushed, oldest
 * first. A close goes Back to the one it puts back, so Forward opens again
 * what was closed, and Back never does.
 */
const UNDER_KEY = "frappUnder";

/**
 * The state key of the page of Settings the one shown was opened from, which
 * its arrow is named for. On the entry, so it is there again however the
 * member comes back to it, and gone from a page picked from the list.
 */
const OPENER_KEY = "frappOpener";

/** `at` is the page it opened; `from` and `to`, the address and name under it. */
export type Opener = { at: string; from: string; to: string };

/** An entry, as far as a close looks for it: what is open, and over what. */
type Entry = [address: string, over: string | null];

/** How many entries back a close looks. */
const LONGEST = 30;

const entryOf = ({ address, over }: Screen): Entry => [
  address,
  over?.address ?? null,
];
const sameEntry = (one: Entry | undefined, other: Entry) =>
  one !== undefined && one[0] === other[0] && one[1] === other[1];

export const sameScreen = (one: Screen, other: Screen) =>
  JSON.stringify(one) === JSON.stringify(other);

/** The screen this entry was written with; an address Next moved to has none. */
function keptScreen(): Screen | undefined {
  const kept = window.history.state?.[SCREEN_KEY] as Screen | undefined;
  // Next copies an entry's state onto the next address it opens itself.
  return kept?.address === currentAddress() ? kept : undefined;
}

function under(): Entry[] {
  const entries = keptScreen() && window.history.state?.[UNDER_KEY];
  return Array.isArray(entries) ? (entries as Entry[]) : [];
}

/** The last entry `is` names, or -1. */
function lastUnder(entries: Entry[], is: (entry: Entry) => boolean): number {
  let at = entries.length - 1;
  while (at >= 0 && !is(entries[at]!)) at -= 1;
  return at;
}

const listeners = new Set<() => void>();
/** The screen last read, kept the same object for as long as it is the same. */
let last: Screen | null = null;

/** What the window shows now. */
export function readScreen(): Screen {
  const screen = keptScreen() ?? landsAs(currentAddress());
  if (!last || !sameScreen(last, screen)) last = screen;
  return last;
}

/** Calls `onChange` after every move, by us, by Back or by Forward. */
export function followScreen(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function changed(): void {
  const here = largeHere();
  large.forEach((onGone, id) => id !== here && onGone());
  listeners.forEach((listener) => listener());
}

/** What each page on screen is called, by its pane. */
const names = new Map<string, string>();
/** What a page's own pane is called (pinned messages), while it covers it. */
const covers = new Map<string, string>();
const nameListeners = new Set<() => void>();

/** Calls `onChange` when a page on screen is called something else. */
export function followNames(onChange: () => void): () => void {
  nameListeners.add(onChange);
  return () => {
    nameListeners.delete(onChange);
  };
}

function renamed(of: Map<string, string>, key: string, name?: string): void {
  if (of.get(key) === name) return;
  if (name === undefined) of.delete(key);
  else of.set(key, name);
  nameListeners.forEach((listener) => listener());
}

/** The page in the pane `key` says what it is called. */
export const nameScreen = (key: string, name: string): void =>
  renamed(names, key, name);

/**
 * A pane of that page's own covers it, and is what an arrow back to the page
 * shows first. Returns how to say it is gone.
 */
export function coverScreen(key: string, name: string): () => void {
  renamed(covers, key, name);
  return () => renamed(covers, key);
}

/** The pane is gone: what its page was called last is on the entries it left. */
export function forgetName(key: string): void {
  names.delete(key);
}

/**
 * The page in the pane `key` says what the page it took the pane from is
 * called: a link opens the form that changes a record, and the record itself
 * isn't drawn. Returns how to take it back.
 */
export function nameOpener(key: string | null, name: string) {
  const { from } = shownIn(key);
  const opener = from && paneKeyOf(from);
  if (!opener || screenIn(readScreen(), opener)) return;
  nameScreen(opener, name);
  return () => forgetName(opener);
}

/**
 * What the page in `screen`'s pane says it is called. While a part of that
 * page is open over it (who was there, over its meeting's minutes), the pane
 * draws the part, and the page under keeps the name it had.
 */
function drawnName(screen: Screen): string | undefined {
  const key = paneKeyOf(screen);
  const drawn = screenIn(readScreen(), key);
  return drawn && drawn.address !== screen.address
    ? undefined
    : (covers.get(key) ?? names.get(key));
}

/** What an arrow back to `screen` says. */
export function nameOf(screen: Screen): string {
  return drawnName(screen) ?? screen.title ?? pageNameAt(screen.address) ?? "";
}

const named = () => withNames(readScreen(), drawnName);

/**
 * Whether the page shown was come back to: by Back or Forward, by a close, or
 * by its row in the sidebar. It opens as it was left then, and what its
 * address first asked for (a day, a view) was answered already.
 */
let cameBack = false;
export const wasCameBackTo = (): boolean => cameBack;

/**
 * What to do on the entry a `history.go` is on its way to. Until it lands the
 * address is still the one being left, so a second press of a way out (a
 * double click, Escape held down) would count again from there: it does
 * nothing.
 */
let arriving: (() => void) | null = null;

/**
 * The state key of the step put up for what is opened large over a page (a
 * photo, a proof), which no address names. The entry under it shows the same
 * page, so Back takes away only what is large. It is always the last one:
 * what is opened from there takes its place.
 */
const LARGE_KEY = "frappLarge";

/** What is large now, and how to close it. */
const large = new Map<string, () => void>();

/** What this entry is the step of. */
const largeHere = (): string | undefined =>
  keptScreen() && window.history.state?.[LARGE_KEY];

/** Whether its step is being left: a second Back would leave the page too. */
let leavingLarge = false;

/** Goes Back off the step this entry is, and on to `then` from there. */
function offLarge(then: (() => void) | null = arriving): boolean {
  if (!largeHere()) return false;
  arriving = then;
  if (!leavingLarge) {
    leavingLarge = true;
    window.history.back();
  }
  return true;
}

/** Nothing is large at this step: Forward came to it, or a reload. */
const offEmptyLarge = (): boolean =>
  !large.has(largeHere() ?? "") && offLarge();

/** `PageMoves.openLarge`. */
export function openLarge(id: string, onGone: () => void): () => void {
  large.set(id, onGone);
  if (largeHere() !== id) {
    window.history.pushState(
      {
        ...ownState(),
        [SCREEN_KEY]: readScreen(),
        [UNDER_KEY]: under(),
        [LARGE_KEY]: id,
      },
      "",
      currentAddress(),
    );
  }
  return () => {
    large.delete(id);
  };
}

/** `PageMoves.closeLarge`. */
export function closeLarge(id: string): void {
  if (largeHere() === id) offLarge();
}

/** Follows Back and Forward. Returns how to stop. */
export function followHistory(): () => void {
  offEmptyLarge();
  const onPop = () => {
    leavingLarge = false;
    if (offEmptyLarge()) return;
    const then = arriving;
    arriving = null;
    cameBack = true;
    then?.();
    changed();
  };
  window.addEventListener("popstate", onPop);
  return () => {
    arriving = null;
    window.removeEventListener("popstate", onPop);
  };
}

/** Next moved the address itself: to a page that isn't the shell's. */
export const screenMayHaveMoved = changed;

function write(mode: "push" | "replace", to: Screen, entries: Entry[]): void {
  arriving = null;
  const own = ownState();
  if (mode === "push") delete own[OPENER_KEY];
  window.history[mode === "push" ? "pushState" : "replaceState"](
    {
      ...own,
      [SCREEN_KEY]: to,
      [UNDER_KEY]: entries.slice(-LONGEST),
    },
    "",
    to.address,
  );
}

function push(to: Screen): void {
  write("push", to, [...under(), entryOf(readScreen())]);
  cameBack = false;
}

/**
 * Writes `to` over this entry. When the one under it shows the same, it goes
 * Back to that instead, so no press of Back lands on what is already there.
 */
function replace(to: Screen): void {
  if (sameEntry(under().at(-1), entryOf(to))) goBack(1, to);
  else write("replace", to, under());
}

/** Goes `steps` back, to an entry that then shows `to` at the size it says. */
function goBack(steps: number, to: Screen): void {
  arriving = () => {
    const here = readScreen();
    if (sameEntry(entryOf(here), entryOf(to)) && !sameScreen(here, to)) {
      write("replace", to, under());
    }
  };
  window.history.go(-steps);
}

/**
 * Closes to `to`: Back to the entry that shows it, when this tab opened what
 * is over it. When that page has moved since (a folder opened at the side),
 * Back to where it was and then on to where it is. From a link there is no
 * entry to go back to, and it takes this one's place.
 */
function closeTo(to: Screen): void {
  if (arriving) return;
  if (offLarge(() => closeTo(to))) return;
  const entries = under();
  const shows = lastUnder(entries, (entry) => sameEntry(entry, entryOf(to)));
  if (shows !== -1) {
    goBack(entries.length - shows, to);
    return;
  }
  const key = paneKeyOf(to);
  const was = lastUnder(
    entries,
    ([address, over]) =>
      over === (to.over?.address ?? null) &&
      paneKeyOf({ ...to, address }) === key,
  );
  if (was === -1) {
    write("replace", to, entries);
    cameBack = true;
    changed();
    return;
  }
  arriving = () => {
    push(to);
    cameBack = true;
  };
  window.history.go(was - entries.length);
}

/**
 * Opens `to` in the place of everything opened over `base`: Back to the entry
 * that shows `base`, and on from there. From a link there is no such entry,
 * and it takes this one's place.
 */
function openInstead(base: Screen, to: Screen): void {
  if (arriving) return;
  const entries = under();
  const at = lastUnder(entries, (entry) => sameEntry(entry, entryOf(base)));
  if (at === -1 || at === entries.length - 1) {
    replace(to);
    return;
  }
  arriving = () => push(to);
  window.history.go(at - entries.length);
}

/** What the page shown, just opened from another of its window's, came from. */
export function keepOpener(opener: Opener): void {
  window.history.replaceState(
    { ...ownState(), [OPENER_KEY]: opener },
    "",
    currentAddress(),
  );
}

export const openerHere = (): Opener | undefined =>
  keptScreen() && window.history.state?.[OPENER_KEY];

/**
 * Opens `href`, the page in the pane `key` with something else of its own open
 * (a conversation's search for its pinned messages), in the place of all it
 * had open, which is what `closed` takes off its address. A thing that stood
 * at the page's side goes too. Back is then the page with none of them, as the
 * new one's arrow is. From a link there may be no such entry, and it takes the
 * place of the first of them.
 */
export function openInPlaceOf(
  key: string | null,
  href: string,
  closed: AddressChanges,
): void {
  if (arriving) return;
  if (offLarge(() => openInPlaceOf(key, href, closed))) return;
  const now = named();
  const pane = (key === null ? null : screenIn(now, key)) ?? now;
  const front = underWindow(now);
  const clears = pane !== front && front.size === "side";
  const shows = (address: string): Screen =>
    clears
      ? { ...pane, address }
      : withAddressIn(now, paneKeyOf(pane), address);
  const to = shows(addressWith(href, {}));
  const base = entryOf(shows(addressWith(pane.address, closed)));
  // Which of an entry's two addresses is the page's.
  const at = clears || pane === now ? 0 : 1;
  const isBase = (entry: Entry) => sameEntry(entry, base);
  const isOpen = (entry: Entry | undefined) => {
    const address = entry?.[at];
    if (!entry || !address || isBase(entry)) return false;
    const bare: Entry = [...entry];
    bare[at] = addressWith(address, closed);
    return isBase(bare);
  };
  const entries = under();
  const own = clears
    ? lastUnder(entries, (entry) => isBase(entry) || isOpen(entry))
    : -1;
  // The first of the entries `to` takes the place of.
  let first = own === -1 ? entries.length : own + 1;
  while (isOpen(entries[first - 1])) first -= 1;
  const steps = entries.length - first;
  if (steps === 0) {
    replace(to);
    cameBack = false;
    changed();
    return;
  }
  const based = first > 0 && isBase(entries[first - 1]!);
  arriving = () => {
    if (based) push(to);
    else replace(to);
    cameBack = false;
  };
  window.history.go(-(based ? steps + 1 : steps));
}

/** Whether the window has room for one pane only, as the shell measures it. */
let single = false;
export function setSingle(next: boolean): void {
  single = next;
}

/** An old address goes on to the one it is now, as a link to that lands. */
export function arriveAt(address: string): void {
  write("replace", landsAs(addressWith(address, {})), under());
  changed();
}

/** Shows this screen another way: a pane made larger, or the two swapped. */
export function resize(to: Pick<Screen, "size" | "alone">): void {
  write("replace", { ...readScreen(), ...to }, under());
  changed();
}

/** The page in the pane `key`, opened at the side, takes the middle. */
export function takeMiddle(key: string | null): void {
  const now = readScreen();
  if (shownIn(key) === now && now.size === "side") resize({ size: "middle" });
}

/** Opens a place whole, whatever is open, as it was left. */
export function showPlace(address: string): void {
  if (offLarge(() => showPlace(address))) return;
  const move = toPlace(readScreen(), addressWith(address, {}));
  if (!move) return;
  push(move.to);
  cameBack = true;
  changed();
}

/**
 * Opens `href` from the pane `key` (`opened`), or puts it in the place of
 * what that pane shows (`stepped`). `key` is `null` for a press in no pane.
 */
export function moveTo(
  href: string,
  how: { key: string | null; mode: "push" | "replace"; at?: OpensAt },
): void {
  const { key, mode, at } = how;
  if (mode === "push" && offLarge(() => moveTo(href, how))) return;
  const now = named();
  const address = addressWith(href, {});
  if (mode === "replace") {
    const to = stepped(now, key, address, at);
    if (sameScreen(now, to)) return;
    replace(to);
  } else {
    const move = opened(now, key, address, { at, single });
    if (!move) return;
    if (move.insteadOver) openInstead(move.insteadOver, move.to);
    else push(move.to);
  }
  changed();
}

const samePage = (one: string | null, other: Screen | null) =>
  one === null || other === null
    ? one === other
    : partsOf(one).pathname === partsOf(other.address).pathname;

/** The screen whose page is in the pane `key`, or the one opened last. */
function shownIn(key: string | null): Screen {
  const now = readScreen();
  return (key === null ? null : screenIn(now, key)) ?? now;
}

/**
 * The address of the page in the pane `key`, or of what was opened last: the
 * only page there is outside the shell.
 */
export const addressIn = (key: string | null): string => shownIn(key).address;

/**
 * Takes what `changes` empties off the address of the pane `key`, going Back
 * when that is what is under it. Off a record's own address that closes it.
 */
export function closeIn(key: string | null, changes: AddressChanges): void {
  closeAt(key, addressWith(addressIn(key), changes));
}

/**
 * The last address the page in the pane `key` was at before that `is` picks.
 * A record opened over another page was another visit to it.
 */
export function lastAt(
  key: string | null,
  is: (address: string) => boolean,
): string | undefined {
  const pane = shownIn(key);
  const entries = under();
  const at = lastUnder(
    entries,
    ([address, over]) =>
      paneKeyOf({ ...pane, address }) === paneKeyOf(pane) &&
      samePage(over, pane.over) &&
      is(address),
  );
  return entries[at]?.[0];
}

/** The address of the last place the window was at before this page. */
export function placeBefore(): string | undefined {
  const entries = under();
  const here = readScreen().address;
  const at = lastUnder(
    entries,
    ([address, over]) => over === null && address !== here,
  );
  return entries[at]?.[0];
}

/**
 * Closes the page in the pane `key` to `address`, one it was opened over, or
 * to the last one it was at that `or` picks.
 */
export function closeAt(
  key: string | null,
  href: string,
  or: (address: string) => boolean = () => false,
): void {
  const pane = shownIn(key);
  const address = lastAt(key, or) ?? href;
  if (address === pane.address) return;
  if (pane.over && paneKeyOf({ ...pane, address }) !== paneKeyOf(pane)) {
    leave(key);
  } else {
    closeTo(withAddressIn(readScreen(), paneKeyOf(pane), address));
  }
}

/**
 * Leaves the page in the pane `key` the way its arrow does: to what it took
 * the pane from, or to the page it is over. `to: "page"` is its X, straight
 * to that page.
 */
export function leave(key: string | null, to: "back" | "page" = "back"): void {
  const pane = shownIn(key);
  const back = to === "back" ? backOf(pane) : pane.over;
  if (back) closeTo(back);
}

/**
 * The page in the pane `key` is finished with: a form saved, a record
 * deleted. What was opened over it meanwhile stays. `opener`: and so is the
 * record of that kind it was opened from: what was deleted, or what the save
 * made again under another id.
 */
export function finish(
  key: string | null,
  { opener }: { opener?: RecordKind } = {},
): void {
  const now = readScreen();
  // Already left, for a page that may have taken its pane: that one stays.
  if (key !== null && !screenIn(now, key)) return;
  const pane = shownIn(key);
  const from = backOf(pane);
  if (pane !== now) {
    write("replace", without(now, paneKeyOf(pane)), under());
    changed();
  } else if (from) {
    const done = opener && recordAt(from.address)?.kind === opener;
    closeTo((done ? backOf(from) : null) ?? from);
  }
}
