import type { OpensAt } from "@repo/ui/web/page-move";
import {
  addressWith,
  currentAddress,
  ownState,
  type AddressChanges,
} from "@/lib/address/address";
import {
  isLevel,
  pageNameAt,
  partsOf,
  placeBy,
  recordAt,
  type PressName,
  type RecordKind,
} from "./opens-as";
import {
  backOf,
  landsAs,
  opened,
  paneKeyOf,
  panesOf,
  readdressed,
  screenIn,
  screenUnder,
  stepped,
  swapped,
  toPlace,
  underWindow,
  withAddressIn,
  withNames,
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

/**
 * The state key of the pages under what is open that moved in their own place
 * since it was opened: a day picked beside an event, a form that was saved
 * with a task open over it. The entries under this one were written before,
 * and each shows them where they are once Back reaches it (`catchUp`).
 */
const MOVED_KEY = "frappMoved";

/** The state key of how many entries this tab pushed before this one. */
const DEPTH_KEY = "frappDepth";

/**
 * The page that was at `was` is `to` in its own place. An address alone is
 * where the page is at every step that shows it, under a place too: what it
 * had open there is finished with (`finishOwn`).
 */
type Moved = { was: string; to: Screen | string };

const isFinished = ({ to }: Moved): boolean => typeof to === "string";

/** What `screen` shows once a page in it has moved. */
const withMove = (screen: Screen, { was, to }: Moved): Screen =>
  typeof to === "string"
    ? readdressed(screen, was, to)
    : swapped(screen, was, to);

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

/** What the entries under this one show, with a page under it moved. */
function entriesWith(entries: Entry[], move: Moved): Entry[] {
  const plain = (address: string, over: Screen | null): Screen => ({
    address,
    size: "middle",
    over,
  });
  const next = [...entries];
  for (let at = next.length - 1; at >= 0; at -= 1) {
    const [address, over] = next[at]!;
    next[at] = entryOf(
      withMove(plain(address, over === null ? null : plain(over, null)), move),
    );
    // Under a place, another visit begins.
    if (over === null && !isFinished(move)) break;
  }
  return next;
}

/** The moves of `moved`, and then `last`. */
const movedOn = (moved: Moved[], last: Moved): Moved[] => [
  ...moved.map(({ was, to }) => ({
    was,
    to: typeof to === "string" ? to : withMove(to, last),
  })),
  // An entry still has where the page was first, not each place on the way.
  ...(moved.some(({ was, to }) =>
    typeof to === "string"
      ? was === last.was && to === last.to
      : to.address === last.was,
  )
    ? []
    : [last]),
];

/** How deep this entry is, and what moved under it. */
function readEntry(): { depth: number; moved: Moved[] } {
  const state = keptScreen() && window.history.state;
  return { depth: state?.[DEPTH_KEY] ?? 0, moved: state?.[MOVED_KEY] ?? [] };
}

/** This entry, kept to know which one a Back has left. */
let current: ReturnType<typeof readEntry> = { depth: 0, moved: [] };

/** The last entry `is` names, or -1. */
function lastUnder(entries: Entry[], is: (entry: Entry) => boolean): number {
  let at = entries.length - 1;
  while (at >= 0 && !is(entries[at]!)) at -= 1;
  return at;
}

const listeners = new Set<(opened: boolean) => void>();
/** The screen last read, kept the same object for as long as it is the same. */
let last: Screen | null = null;

/** What the window shows now. */
export function readScreen(): Screen {
  const screen = keptScreen() ?? landsAs(currentAddress());
  if (!last || !sameScreen(last, screen)) last = screen;
  return last;
}

/**
 * Whether the move being made opens something the member pressed, or goes on
 * to another place. Any other is the app's own: a form that is saved leaves,
 * or is replaced by what it made.
 */
let opens = false;

/**
 * Calls `onChange` after every move, by us, by Back or by Forward, with
 * whether something was opened.
 */
export function followScreen(onChange: (opened: boolean) => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

function changed(opened = opens): void {
  // On its way to where that opens, it hasn't opened yet.
  if (!arriving) opens = false;
  const here = largeHere();
  large.forEach(({ onGone }, id) => id !== here && onGone());
  listeners.forEach((listener) => listener(opened));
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
  const from = pageIn(key)?.from;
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
 * Whether this very step was there before, and Back, Forward or a close went
 * to it. A row in the sidebar comes back to its page by a new one.
 */
let stoodHere = false;
export const wasStoodAt = (): boolean => stoodHere;

/**
 * What to do on the entry a `history.go` is on its way to. Until it lands the
 * address is still the one being left, so a second press of a way out (a
 * double click, Escape held down) would count again from there: it does
 * nothing.
 */
let arriving: (() => void) | null = null;

/** Whether the shell is there to see a step land (`followHistory`). */
let following = false;

/**
 * Whether a step is on its way, where `move` runs once it has landed: what
 * the member opens meanwhile, or a save that answers, is a move from there.
 * On a page outside the shell nothing would run it, so it isn't kept waiting.
 */
function afterLanding(move: () => void): boolean {
  const then = arriving;
  if (!then || !following) return false;
  arriving = () => {
    then();
    move();
  };
  return true;
}

/**
 * The state key of the step put up for what is opened large over a page (a
 * photo, a proof), which no address names. The entry under it shows the same
 * page, so Back takes away only what is large. It is always the last one:
 * what is opened from there takes its place.
 */
const LARGE_KEY = "frappLarge";

/** What is large now: the pane it was opened in, and how to close it. */
const large = new Map<string, { pane: string | null; onGone: () => void }>();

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

/**
 * Whether what is large was opened from a page that `shows` still has: a move
 * the app makes under it (a form beside that page is saved) leaves it up.
 */
function staysLarge(shows: Screen): boolean {
  const up = leavingLarge ? undefined : large.get(largeHere() ?? "");
  return (
    up !== undefined && (up.pane === null || screenIn(shows, up.pane) !== null)
  );
}

/** `PageMoves.openLarge`, from the pane `key`. */
export function openLarge(
  key: string | null,
  id: string,
  onGone: () => void,
): () => void {
  large.set(id, { pane: key, onGone });
  if (largeHere() !== id) {
    window.history.pushState(
      {
        ...ownState(),
        [SCREEN_KEY]: readScreen(),
        [UNDER_KEY]: under(),
        [LARGE_KEY]: id,
        [MOVED_KEY]: [],
        [DEPTH_KEY]: current.depth + 1,
      },
      "",
      currentAddress(),
    );
    current = readEntry();
  }
  return () => {
    large.delete(id);
  };
}

/** `PageMoves.closeLarge`. */
export function closeLarge(id: string): void {
  if (largeHere() === id) offLarge();
}

/** What is over the page, and is done with once the member goes Back. */
const overPage = new Set<() => void>();

/** `PageMoves.onBack`. */
export function onBack(then: () => void): () => void {
  overPage.add(then);
  return () => {
    overPage.delete(then);
  };
}

/** Follows Back and Forward. Returns how to stop. */
export function followHistory(): () => void {
  following = true;
  current = readEntry();
  offEmptyLarge();
  const onPop = () => {
    const then = arriving;
    const ours = then !== null || leavingLarge;
    leavingLarge = false;
    const left = current;
    current = readEntry();
    const back = left.depth > current.depth;
    if (back) catchUp(left.moved);
    arriving = then;
    if (!ours) overPage.forEach((close) => close());
    if (offEmptyLarge()) return;
    arriving = null;
    cameBack = true;
    stoodHere = true;
    if (then) then();
    // All that was here is done with, and the entry under it shows the same.
    else if (back && sameEntry(under().at(-1), entryOf(readScreen()))) {
      goBack(1, readScreen());
      return;
    }
    changed();
  };
  window.addEventListener("popstate", onPop);
  return () => {
    following = false;
    arriving = null;
    stoodHere = false;
    window.removeEventListener("popstate", onPop);
  };
}

/** Next moved the address itself: to a page that isn't the shell's. */
export const screenMayHaveMoved = (): void => changed(true);

function write(
  mode: "push" | "replace",
  to: Screen,
  entries: Entry[],
  moved: Moved[] = mode === "push" ? [] : current.moved,
): void {
  arriving = null;
  if (mode === "push") stoodHere = false;
  const own = ownState();
  if (mode === "push") delete own[OPENER_KEY];
  window.history[mode === "push" ? "pushState" : "replaceState"](
    {
      ...own,
      [SCREEN_KEY]: to,
      [UNDER_KEY]: entries.slice(-LONGEST),
      [MOVED_KEY]: moved,
      [DEPTH_KEY]: current.depth + (mode === "push" ? 1 : 0),
    },
    "",
    to.address,
  );
  current = readEntry();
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
  if (sameEntry(under().at(-1), entryOf(to))) {
    goBack(1, to);
    return;
  }
  const other = paneKeyOf(to) !== paneKeyOf(readScreen());
  write("replace", to, under());
  // Another page is opened, however this one was come to.
  if (other) cameBack = false;
}

/**
 * Puts `to` in the place of the page `was`, which is open or under what is.
 * What is over it stays, and every way back to it finds it there.
 */
function settle(was: Screen, to: Screen): void {
  const now = named();
  const moved: Moved = { was: was.address, to };
  const shows = swapped(now, was.address, to);
  // What is large has a step over the page's own, which Back comes to next.
  const lifted = staysLarge(shows);
  if (!lifted && offLarge(() => settle(was, to))) return;
  if (!lifted && was.address === now.address) {
    replace(to);
  } else if (!lifted && sameEntry(under().at(-1), entryOf(shows))) {
    goBack(1, shows);
  } else {
    write(
      "replace",
      shows,
      entriesWith(under(), moved),
      movedOn(current.moved, moved),
    );
    if (paneKeyOf(to) !== paneKeyOf(was)) cameBack = false;
  }
}

/** Back from an entry under which `moved` had, this one shows that too. */
function catchUp(moved: Moved[]): void {
  if (moved.length === 0) return;
  const to = moved.reduce(withMove, readScreen());
  // Under a place, another visit begins.
  const goesOn = (moves: Moved[]) =>
    to.over ? moves : moves.filter(isFinished);
  write(
    "replace",
    to,
    moved.reduce(entriesWith, under()),
    goesOn(moved).reduce(movedOn, goesOn(current.moved)),
  );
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
 * The last entry under this one that shows `screen`'s page over what it is
 * over, wherever that page was then, or -1.
 */
function lastOfVisit(screen: Screen, entries = under()): number {
  const key = paneKeyOf(screen);
  return lastUnder(
    entries,
    ([address, over]) =>
      over === (screen.over?.address ?? null) &&
      paneKeyOf({ ...screen, address }) === key,
  );
}

/**
 * Closes to `to`: Back to the entry that shows it, when this tab opened what
 * is over it. When that page has moved since (a folder opened at the side),
 * Back to where it was and then on to where it is. From a link there is no
 * entry to go back to, and it takes this one's place.
 */
function closeTo(to: Screen): void {
  if (arriving) return;
  if (staysLarge(to)) {
    settle(readScreen(), to);
    cameBack = true;
    changed();
    return;
  }
  if (offLarge(() => closeTo(to))) return;
  const entries = under();
  let shows = lastUnder(entries, (entry) => sameEntry(entry, entryOf(to)));
  // Two that came to show the same are one step.
  while (sameEntry(entries[shows - 1], entryOf(to))) shows -= 1;
  if (shows !== -1) {
    goBack(entries.length - shows, to);
    return;
  }
  const was = lastOfVisit(to, entries);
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
 * that shows `base`, and on from there. A page that came under what was open
 * already (Tasks, with an event at the side) has no entry of its own, so the
 * first that has it under something becomes one. Of a page a link came over
 * there is none to go back to, and `to` takes this one's place.
 */
function openInstead(base: Screen, to: Screen): void {
  const entries = under();
  const at = lastUnder(entries, (entry) => sameEntry(entry, entryOf(base)));
  const shown = at !== -1;
  let step = shown ? at : entries.length;
  while (!shown && entries[step - 1]?.[1] === base.address) step -= 1;
  if (shown ? at === entries.length - 1 : step === 0) {
    replace(to);
    return;
  }
  const open = () => {
    if (!shown) write("replace", base, under());
    push(to);
  };
  if (step === entries.length) {
    open();
    return;
  }
  arriving = open;
  window.history.go(step - entries.length);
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
  const again = () => openInPlaceOf(key, href, closed);
  if (afterLanding(again) || offLarge(again)) return;
  const now = named();
  const pane = pageIn(key, now);
  if (!pane) return;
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
  opens = true;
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
export function resize(to: Pick<Screen, "size" | "alone" | "shrinksTo">): void {
  write("replace", { ...readScreen(), ...to }, under());
  changed();
}

/** The page in the pane `key`, opened at the side, stands where `press` puts it. */
export function placePageBy(key: string | null, press: PressName): void {
  const now = readScreen();
  if (pageIn(key) === now && now.size === "side") {
    resize({ size: placeBy(press) });
  }
}

/** Opens a place whole, whatever is open, as it was left. */
export function showPlace(address: string): void {
  const again = () => showPlace(address);
  if (afterLanding(again) || offLarge(again)) return;
  const move = toPlace(readScreen(), addressWith(address, {}));
  if (!move) return;
  opens = true;
  push(move.to);
  cameBack = true;
  changed();
}

/**
 * Opens `href` from the pane `key` (`opened`), or puts it in the place of
 * what that pane shows (`stepped`), in its own place where something was
 * opened over it since. `key` is `null` for a press in no pane. Opening is a
 * press of the member's, and can come from a toast whose page has gone.
 */
export function moveTo(
  href: string,
  {
    mode,
    at,
    ...from
  }: { key: string | null; mode: "push" | "replace"; at?: OpensAt },
): void {
  // The page to move is the one that is open as it is asked.
  const key =
    mode === "replace" ? (from.key ?? paneKeyOf(readScreen())) : from.key;
  const again = () => moveTo(href, { key, mode, at });
  if (afterLanding(again) || (mode === "push" && offLarge(again))) return;
  const now = named();
  const address = addressWith(href, {});
  if (mode === "replace") {
    const was = pageUnder(key, now);
    const to = was && stepped(was, address, at);
    if (!to || sameScreen(was, to)) return;
    settle(was, to);
  } else {
    const move = opened(now, key, address, { at, single });
    if (!move) return;
    opens = true;
    if (move.insteadOver) openInstead(move.insteadOver, move.to);
    else push(move.to);
  }
  changed();
}

const samePage = (one: string | null, other: Screen | null) =>
  one === null || other === null
    ? one === other
    : partsOf(one).pathname === partsOf(other.address).pathname;

/**
 * The page in the pane `key`, or what was opened last for a press in no pane:
 * the only page there is outside the shell. `null` once the page has gone.
 *
 * Every move of a page is made on what this finds, so one that has gone moves
 * nothing: a save or a delete that lands after the member went on, or a
 * second press of an arrow that is still drawn.
 */
function pageIn(key: string | null, now = readScreen()): Screen | null {
  return key === null ? now : screenIn(now, key);
}

/**
 * The same, or the page an arrow goes back to that isn't drawn: a form whose
 * save lands with something else open in its pane, a record deleted under it.
 * It gives its place to what comes after it, and nothing open moves.
 */
const pageUnder = (key: string | null, now = readScreen()): Screen | null =>
  key === null ? now : screenUnder(now, key);

/**
 * Whether the page in the pane `key` is still at `address`, under what is
 * open, with something else drawn in its place.
 */
export function isCovered(key: string, address: string): boolean {
  const now = readScreen();
  return (
    screenUnder(now, key)?.address === address &&
    !panesOf(now, single).some((pane) => pane.key === key)
  );
}

/** Whether the page in the pane `key` is still open, or under what is. */
export const isOpenIn = (key: string | null): boolean => pageIn(key) !== null;

/** The address of the page in the pane `key`, or of what was opened last. */
export const addressIn = (key: string | null): string =>
  (pageIn(key) ?? readScreen()).address;

/**
 * Takes what `changes` empties off the address of the pane `key`, going Back
 * when that is what is under it. Off a record's own address that closes it.
 */
export function closeIn(key: string | null, changes: AddressChanges): void {
  const page = pageIn(key);
  if (page) closeAt(key, addressWith(page.address, changes));
}

/**
 * Whether an entry is this visit to the page `pane`. A record opened over
 * another page was another visit to it.
 */
const isVisitTo =
  (pane: Screen) =>
  ([address, over]: Entry): boolean =>
    paneKeyOf({ ...pane, address }) === paneKeyOf(pane) &&
    samePage(over, pane.over);

/** The last address the page in the pane `key` was at before that `is` picks. */
export function lastAt(
  key: string | null,
  is: (address: string) => boolean,
): string | undefined {
  const pane = pageIn(key);
  if (!pane) return undefined;
  const entries = under();
  const visit = isVisitTo(pane);
  const at = lastUnder(entries, (entry) => visit(entry) && is(entry[0]));
  return entries[at]?.[0];
}

/** Whether a link opened the page in the pane `key`, and no press on another. */
export function isFromOutside(key: string | null): boolean {
  const pane = pageIn(key);
  return pane !== null && under().every(isVisitTo(pane));
}

/**
 * Whether `pane` was opened at the very part it shows (who was there, from a
 * meeting's minutes), by a press on another page: the record itself wasn't
 * open there. A level of a place or of Settings leads up whoever opened it.
 */
function openedAtPart(pane: Screen): boolean {
  const record = recordAt(pane.address);
  return (
    pane.over !== null &&
    record !== null &&
    record.at !== "window" &&
    !isLevel(record.kind) &&
    under().length > 0 &&
    lastOfVisit(pane) === -1
  );
}

/**
 * Closes the page in the pane `key` to `address`, one it was opened over, or
 * to the last one it was at that `or` picks. Opened at a part of itself, it
 * is left whole, for what that was pressed on, as Back leaves it.
 */
export function closeAt(
  key: string | null,
  href: string,
  or: (address: string) => boolean = () => false,
): void {
  const now = readScreen();
  const pane = pageIn(key, now);
  const address = lastAt(key, or) ?? href;
  if (!pane || address === pane.address) return;
  if (pane.over && paneKeyOf({ ...pane, address }) !== paneKeyOf(pane)) {
    leave(key);
    return;
  }
  if (pane === now && openedAtPart(pane)) {
    leave(key);
    return;
  }
  const to = withAddressIn(now, paneKeyOf(pane), address);
  if (pane === now || under().some((entry) => sameEntry(entry, entryOf(to)))) {
    closeTo(to);
  } else {
    // No entry has it there with what is open over it since, which stays.
    settle(pane, { ...pane, address });
    changed();
  }
}

/**
 * Leaves the page in the pane `key` the way its arrow does: to what it took
 * the pane from, or to the page it is over. `to: "page"` is its X, straight
 * to that page.
 */
export function leave(key: string | null, to: "back" | "page" = "back"): void {
  const pane = pageIn(key);
  const back = pane && (to === "back" ? backOf(pane) : pane.over);
  if (back) closeTo(back);
}

/** Closes what stands at the side of the page in the pane `key`. */
export function clearSide(key: string): void {
  const { over } = readScreen();
  if (over && paneKeyOf(over) === key) closeTo(over);
}

/**
 * The page in the pane `key` is finished with: a form saved, a record
 * deleted. What was opened over it meanwhile stays, over what the page's own
 * arrow went back to. `opener`: and so is the record of that kind it was
 * opened from: what was deleted, or what the save made again under another id.
 * `gone`: and so are the records of these ids, however many of them in a row
 * the arrow would go back through.
 */
export function finish(
  key: string | null,
  { opener, gone = [] }: { opener?: RecordKind; gone?: readonly string[] } = {},
): void {
  const now = readScreen();
  const open = key ?? paneKeyOf(now);
  if (afterLanding(() => finish(open, { opener, gone }))) return;
  const pane = pageUnder(key, now);
  const from = pane && backOf(pane);
  if (!from) return;
  const openerDone = opener && recordAt(from.address)?.kind === opener;
  let to = (openerDone ? backOf(from) : null) ?? from;
  for (
    let back = backOf(to);
    back && gone.includes(recordAt(to.address)?.id ?? "");
    back = backOf(to)
  ) {
    to = back;
  }
  if (pane === now) closeTo(to);
  else {
    // A window is over everything, so what it is over shows instead.
    settle(pane, underWindow(to));
    cameBack = true;
    changed();
  }
}

/**
 * What a page had open of its own is finished with, once the member has gone
 * on from it: a form in a conversation, posted from another one since. Every
 * step back to an address `is` picks is without what `closed` takes off it,
 * whatever was opened on the way. It is left alone where it is open again.
 */
export function finishOwn(
  is: (address: string) => boolean,
  closed: AddressChanges,
): void {
  if (afterLanding(() => finishOwn(is, closed))) return;
  const now = readScreen();
  for (let at: Screen | null = now; at; at = at.over) {
    if (is(at.address)) return;
  }
  const done = [...new Set(under().flat())]
    .filter((address) => address !== null && is(address))
    .map((was) => ({ was: was!, to: addressWith(was!, closed) }));
  if (done.length === 0) return;
  write(
    "replace",
    done.reduce(withMove, now),
    done.reduce(entriesWith, under()),
    done.reduce(movedOn, current.moved),
  );
}
