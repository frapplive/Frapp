import type { OpensAt } from "@repo/ui/web/page-move";
import {
  isLevel,
  isUnderPlace,
  opensInPlaceOf,
  partsOf,
  recordAt,
  type OpenRecord,
} from "./opens-as";

/**
 * What the window shows: one page, or a record over the page it was pressed
 * on (`spec/ui/web-dashboard/README.md` § What opens where). It is a value:
 * everything here says what the next one is, and `screen-history.ts` keeps it
 * on the browser's entry.
 *
 * The browser's address names only what was opened last. The page under it is
 * `over`, whole, with its own `over`, so closing puts back what was there.
 */
export type Screen = {
  /** The address of what was opened last. */
  address: string;
  /**
   * Where it stands: at the side of the page it is over, in the middle with
   * that page at its side, with the whole window, or in a window over it.
   */
  size: "side" | "middle" | "full" | "window";
  /** The page it was opened over. `null` for a place, over nothing. */
  over: Screen | null;
  /** In the middle alone: the page at its side was closed. */
  alone?: boolean;
  /**
   * It was found by a search the page it is over has open, which stands at its
   * side in place of that page.
   */
  result?: boolean;
  /**
   * What its arrow goes back to, when that isn't the page it is over: the
   * record it took the pane from, or Settings, from a place too. For a page
   * under its place's own (Tasks), wherever it was opened from.
   */
  from?: Screen;
  /**
   * `from` is the page it is over with something at its side, which are both
   * there again on the way back. The arrow is named for the page, and a place,
   * over nothing, has that page in `from`.
   */
  beside?: boolean;
  /** What it was called when something opened over it, for that one's arrow. */
  title?: string;
};

/** A place, over nothing. */
const placeAt = (address: string): Screen => ({
  address,
  size: "middle",
  over: null,
});

const pathOf = (address: string) => partsOf(address).pathname;

/**
 * The pane a screen's page is drawn in. It stays the same while the page
 * does, whichever of the two panes it is in, so moving from one to the other
 * keeps what is typed and where it was scrolled.
 */
export const paneKeyOf = (screen: Screen): string =>
  keyAt(screen, screen.address);

/** The pane `screen`'s page would be in at another address. */
function keyAt(screen: Screen, address: string): string {
  const record = recordAt(address);
  // A place draws its own levels, a folder or an album, over nothing.
  return record && (screen.over || !isLevel(record.kind))
    ? record.key
    : pathOf(address);
}

/** How an address opens from outside: a link, the address bar, a new tab. */
export function landsAs(address: string): Screen {
  const record = recordAt(address);
  if (!record || isLevel(record.kind)) return placeAt(address);
  const over = landsAs(record.home);
  const opener = over.over && recordAt(over.address);
  if (opener && opensInPlaceOf(opener.kind, record.kind)) {
    return { ...over, address, from: over };
  }
  switch (record.at) {
    case "side":
      return { address, size: "side", over };
    case "window":
      return { address, size: "window", over };
    default:
      // A link opens the thing itself, in its own place: nothing at its side.
      return { address, size: "middle", over, alone: true };
  }
}

/** The page at the bottom, whose sidebar row is lit. */
export function rootOf(screen: Screen): Screen {
  return screen.over ? rootOf(screen.over) : screen;
}

/** What stands under a window; the screen itself with none open. */
export function underWindow(screen: Screen): Screen {
  return screen.size === "window" && screen.over
    ? underWindow(screen.over)
    : screen;
}

/** The screen whose page is in the pane `key`, from the top down. */
export function screenIn(screen: Screen, key: string): Screen | null {
  if (paneKeyOf(screen) === key) return screen;
  return screen.over ? screenIn(screen.over, key) : null;
}

/**
 * `screen` with the page in the pane `key` taken out from under what is over
 * it. A part of a page over that same page is then the page, at that part.
 */
export function without(screen: Screen, key: string): Screen {
  const { over } = screen;
  if (!over) return screen;
  if (paneKeyOf(over) !== key || !over.over) {
    return { ...screen, over: without(over, key) };
  }
  return paneKeyOf(over.over) === paneKeyOf(screen)
    ? { ...over.over, address: screen.address }
    : { ...screen, over: over.over };
}

/** `screen` and what it is over, each with what it is called written on it. */
export function withNames(
  screen: Screen,
  nameOf: (screen: Screen) => string | undefined,
): Screen {
  const title = nameOf(screen) ?? screen.title;
  const over = screen.over && withNames(screen.over, nameOf);
  return { ...screen, over, ...(title ? { title } : {}) };
}

/** One pane on screen, and the screen whose page it draws. */
export type ShownPane = {
  key: string;
  screen: Screen;
  spot: "middle" | "side" | "hidden";
};

/**
 * The panes of a screen, the page first and what is over it last. The page
 * stays drawn while it has no room, so it is there again as it was. `single`:
 * there is room for one (a narrow window, or Frapp Intelligence at the side).
 */
export function panesOf(screen: Screen, single: boolean): ShownPane[] {
  const shown = underWindow(screen);
  const pane = (of: Screen, spot: ShownPane["spot"]): ShownPane => ({
    key: paneKeyOf(of),
    screen: of,
    spot,
  });
  if (!shown.over) return [pane(shown, "middle")];
  if (single || shown.size === "full" || shown.alone) {
    return [pane(shown.over, "hidden"), pane(shown, "middle")];
  }
  return shown.size === "side"
    ? [pane(shown.over, "middle"), pane(shown, "side")]
    : [pane(shown.over, "side"), pane(shown, "middle")];
}

/**
 * `screen` with the page in the pane `key` at another address. One that two
 * panes of the chain are then both at is the lower of them, with what was
 * opened over it: a meeting's people, back at the meeting its minutes are
 * open beside.
 */
export function withAddressIn(
  screen: Screen,
  key: string,
  address: string,
): Screen {
  if (paneKeyOf(screen) === key) {
    const beneath = screen.over?.over;
    return beneath?.address === address && paneKeyOf(beneath) === key
      ? screen.over!
      : { ...screen, address };
  }
  return screen.over
    ? { ...screen, over: withAddressIn(screen.over, key, address) }
    : screen;
}

/**
 * How many pages deep an arrow leads back. Past it the place at the bottom
 * is kept, so the way back always ends at a place.
 */
const DEEPEST = 8;

function trimmed(screen: Screen, left = DEEPEST): Screen {
  if (!screen.over && !screen.from) return screen;
  const { from, ...rest } = screen;
  const over =
    screen.over && trimmed(left > 0 ? screen.over : rootOf(screen), left - 1);
  return {
    ...rest,
    over,
    ...(from && left > 0 ? { from: trimmed(from, left - 1) } : {}),
  };
}

const sizeFor = (
  record: OpenRecord,
  at: OpensAt | undefined,
): Pick<Screen, "size" | "alone" | "result"> => {
  const where = at ?? record.at ?? "middle";
  const plain = { alone: undefined, result: undefined };
  switch (where) {
    case "alone":
      return { ...plain, size: "middle", alone: true };
    case "result":
      return { ...plain, size: "middle", result: true };
    default:
      return { ...plain, size: where };
  }
};

/** What a press shows, and how it joins the browser's history. */
export type Move = {
  to: Screen;
  /**
   * It takes the place of everything opened over this, so Back goes here.
   * Left out, it is one more step.
   */
  insteadOver?: Screen;
};

/** A place, whole: a sidebar row, and any link to a place. */
export function toPlace(now: Screen, address: string): Move | null {
  return now.over === null && now.address === address
    ? null
    : { to: placeAt(address) };
}

/**
 * What pressing a link to `address` in the pane `key` shows; `null` for
 * nothing new. `key` is `null` in the sidebar, Find and the bell, which are in
 * no pane. `at` is the press's own word on where it goes, and `single` whether
 * there is room for one pane only.
 *
 * The pane the press was in stays on screen. Another record of the page at
 * the side, or of the page a record is beside, takes the place of the one
 * open, so Back still goes to that page. One that takes the middle from that
 * page is a step on: Back shows the two again. Another part of the page at the
 * side (who was there, from a meeting's minutes) opens over both, so that page
 * is still what the one in the middle goes back to.
 */
export function opened(
  now: Screen,
  key: string | null,
  address: string,
  { at, single = false }: { at?: OpensAt; single?: boolean } = {},
): Move | null {
  const shown = underWindow(now);
  const pressedIn = key === null ? null : screenIn(now, key);
  const record = recordAt(address);
  /** Whether `address` is the page `screen` has open, or a part of it. */
  const same = (screen: Screen) =>
    at && record && isLevel(record.kind)
      ? recordAt(screen.address)?.key === record.key
      : keyAt(screen, address) === paneKeyOf(screen);
  const moved = (screen: Screen): Move | null =>
    screen.address === address
      ? null
      : { to: withAddressIn(now, paneKeyOf(screen), address) };

  if (pressedIn && same(pressedIn)) return moved(pressedIn);
  /** Pressed in Settings, which closes, and the arrow goes back to it. */
  const fromWindow = now !== shown && pressedIn === now;
  if (!record || (record.at === null && !at)) {
    if (!fromWindow && !isUnderPlace(address)) return toPlace(now, address);
    const root = rootOf(now);
    // Open under what is over it: it shows alone, and goes back as it did.
    if (!fromWindow && isUnderPlace(root.address)) {
      return now === root && now.address === address
        ? null
        : { to: { ...root, address } };
    }
    // From the page above it, the way back is that page's name before its own.
    if (now === root && same(now)) return toPlace(now, address);
    const beside =
      now === shown && (pressedIn ? pressedIn !== now : now.size === "side");
    return {
      to: trimmed({
        ...placeAt(address),
        from: now,
        ...(beside ? { beside } : {}),
      }),
    };
  }

  // On screen already. Out of sight, it comes back with what hid it closed.
  const seen = panesOf(now, single);
  const there = [now, shown, shown.over].find((each) => each && same(each));
  if (there && fromWindow) {
    return { to: trimmed({ ...there, address, from: now }) };
  }
  const sized = sizeFor(record, at);
  const over = (to: Screen, rest: Partial<Screen> = {}): Screen =>
    trimmed({ address, ...sized, over: to, ...rest });
  if (there) {
    const spot = seen.find((pane) => pane.screen === there)?.spot;
    if (spot === "hidden") return { to: { ...there, address } };
    return pressedIn === shown &&
      spot === "side" &&
      there.over &&
      there.address !== address &&
      sized.size === "side"
      ? { to: over(shown) }
      : moved(there);
  }

  if (record.at === "window") return { to: over(now) };
  // From Settings: over the page under it.
  if (fromWindow) return { to: over(shown, { from: now }) };
  if (pressedIn && pressedIn === shown.over) {
    if (shown.size !== "side") {
      // The page at the side stays there, and this opens in the middle too.
      const { size, alone, from, beside } = shown;
      return beside
        ? {
            to: over(pressedIn, { size, alone, from, beside }),
            insteadOver: from,
          }
        : { to: over(pressedIn, { size, alone }), insteadOver: pressedIn };
    }
    return sized.size === "side"
      ? { to: over(pressedIn), insteadOver: pressedIn }
      : { to: over(pressedIn, { from: shown, beside: true }) };
  }
  if (pressedIn === shown) {
    const opener = shown.over ? recordAt(shown.address) : null;
    return opener && !at && opensInPlaceOf(opener.kind, record.kind)
      ? { to: trimmed({ ...shown, address, from: shown, beside: undefined }) }
      : { to: over(shown) };
  }
  // From the sidebar: the page in the middle stays.
  return {
    to: over(shown.over && shown.size === "side" ? shown.over : shown),
  };
}

/**
 * What `address` in place of the page in the pane `key` shows: an event just
 * made for its form, minutes that turned out to be a draft, the next meeting
 * of a series. What was under it stays under it, and is what shows when it
 * turns out to be that page itself.
 */
export function stepped(
  now: Screen,
  key: string | null,
  address: string,
  at?: OpensAt,
): Screen {
  const moving = (key === null ? null : screenIn(now, key)) ?? now;
  const record = recordAt(address);
  if (keyAt(moving, address) === paneKeyOf(moving) || moving !== now) {
    return withAddressIn(now, paneKeyOf(moving), address);
  }
  if (!record) return placeAt(address);
  const under = [now.from, now.over].find(
    (each) => each && keyAt(each, address) === paneKeyOf(each),
  );
  if (under) return { ...under, address };
  // The next of the same sort: a new message that is a conversation once sent.
  const next = recordAt(now.address)?.kind === record.kind;
  if (record.at === null && !at && !(now.over && next)) return placeAt(address);
  const size = sizeFor(record, at);
  if (!moving.over) return { address, ...size, over: moving };
  // It stays the size the last one was made.
  const keeps = !at && (now.size === "full" || next);
  return { ...now, address, ...(keeps ? {} : size) };
}
