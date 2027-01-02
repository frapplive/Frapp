"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useElementWidth } from "./element-width";
import {
  lineCut,
  metaLineCrowded,
  rowOverflows,
  searchSqueezed,
  titleCrowded,
  widthNow,
  wordsCut,
} from "./header-fit";
import { size, space } from "@repo/theme/tokens";
import { useMainActionTaken } from "@repo/hooks/main-action";
import {
  backLabel,
  closeLabel,
  CONTROL_WORDS,
  filterButtonLabel,
  moreControlsLabel,
  moreLabel,
  newThingLabel,
  resizeLabel,
} from "@repo/validation";
import { Button, type ButtonProps } from "@repo/ui/web/button";
import { cn } from "./cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { SearchField } from "@repo/ui/web/field";
import { FOCUS_CLASS, REACH_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, MoreTray, type MenuEntry } from "@repo/ui/web/menu";
import {
  PaneHeaderFoldContext,
  usePaneHeaderNarrow,
  type PaneHeaderFold,
} from "@repo/ui/web/pane-fold";
import { usePaneWidth } from "./pane";
import { useEscapeOut, usePaneFrame } from "./pane-frame";
import { Popover } from "@repo/ui/web/popover";
import { LinkButton } from "@repo/ui/web/link-button";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * A pane's header, and the one place a page's actions live: never a row of
 * controls under it. In reading order:
 *
 * back or title · the view switch · search · Filter · the panes it opens
 * beside it · the one main action · expand · More · close.
 *
 * (The issue lists More before the main action; every board draws the main
 * action first, then "..." and the X together at the edge: R2Month, R3Task,
 * R9bLeave. The boards win.)
 *
 * Every slot is optional, and what a member can't use isn't drawn. The title
 * keeps its room: as the pane narrows towards the width chat leaves it
 * (576), search folds to its symbol, Filter to its symbol, and a switch of
 * three or more views to one picker; a wider one is drawn that way too while
 * its views cut the title, squeeze the search or push the row past its edge. Narrower still, as a pane beside a
 * side pane in a narrow window (#7670), a switch of two views folds to the
 * picker too, the main action drops to its glyph, and the controls sit
 * closer. The quiet line beside the title gives way before the title does,
 * and tight it is left out, beside the title or under it; the title
 * truncates last, never below a few letters.
 *
 * A quiet line with links (`metaLinks`) is worth more than a wide search,
 * so while it doesn't fit those folds come early, one at a time
 * (`LINE_FOLDS`).
 *
 * At any width, a page's name is never cut while something beside it can
 * still fold, one thing at a time (`TITLE_FOLDS`): the views become one
 * picker, the main action its glyph, then the side panes' symbols, the
 * views, Filter and last the search move behind one "..." with the page's
 * own "..." last among them (#6763), as Slack's and Discord's phone web keep
 * a conversation's name and put the rest behind one overflow button. Only
 * what crowds folds: a lone control beside a title that fits stays put. The
 * main action and Close stay in the row, a control that is on (a kept draft,
 * a Filter with filters on) is never folded, and a slot that draws nothing
 * is never folded into an empty "...".
 *
 * A pane at the side is always narrow, and its expand and X must always
 * show, so its controls sit as close as a tight header's and the page's name
 * comes first: while anything is cut, the quiet words beside the name go,
 * then the panes' symbols and the views move behind the "...", then the main
 * action drops to its glyph, and last Filter and the search move there too.
 * Its words stay while there is room.
 *
 * The header draws the search field itself, so a folded search can never
 * hide a query that is still filtering the page: while there is text the
 * field stays open, and its X clears the text as it closes.
 *
 * A page under another shows where it came from: `back` draws the crumb in
 * place of the big title, and the page's own name is its content's first
 * line, drawn by the page (R3Task). One that keeps its own title, as a
 * conversation opened from Messages' list does, passes `arrow` instead, drawn
 * before it. The way back to where the page was opened
 * from, its expand and its X are the shell's (`PaneFrame`): a page passes
 * `back` only for a level of its own, and `onClose` only in a pane it opened
 * beside itself. The shell's arrow is the crumb for a page that draws its own
 * name (`titleHidden`), and stands before the title of any other (R4File). In
 * a pane that fills, its words go last, once the row still runs past the edge
 * or a button's words are cut.
 *
 * A conversation's header says a little more about it (R6Chat, R6DMs):
 * `meta` is a quiet line beside the title ("47 members"), and `lead` a face
 * before it, which stacks the two as a person's name and what they are
 * ("Stewardship committee · Online"). `stacked` puts `meta` under the
 * title instead: a thread, and the conversation it is in (R6Thread).
 *
 * A view inside a page keeps the page's name before its own, as a two-step
 * path at the title's size: `path` draws "Recruitment › Sign-up form", whose
 * first step is the way back (R11History; Paul, 2026-11-30). It is the way
 * back only for who came by the page before it or by a link: opened from
 * anywhere else, the shell's arrow is, and the path isn't drawn.
 */
/** The header's padding until it is tight: `pl-pane-pad` and `pr-4`. */
const WIDE_PADDING = size.panePad + space[4];
/** Folds below this: the pane beside chat, and a little above it. */
const FOLD_WIDTH = size.paneNarrow + size.row * 2;
/**
 * Folds again below this, in a pane that fills: one that shares a narrow
 * window with a side pane (about 360 at 1,040, #7670). A `list` pane is
 * always narrower and is drawn for its width, and a `side` one folds by what
 * is cut (`useTray`), so neither folds tight.
 */
const TIGHT_WIDTH = size.paneNarrow - size.row * 2;

/**
 * Below this a page's own row of controls gives way too, as the header
 * does: a phone's window (Directory's search, sort and Filter, #8088).
 */
export const PANE_TIGHT_WIDTH = TIGHT_WIDTH;

/**
 * The title's floor (#6763): it takes the room the controls leave and never
 * goes below about six letters, so no control can squeeze it to nothing. The
 * controls fold first (`useFold`), then go behind one "...".
 */
const TITLE_FLOOR_CLASS = "fr:min-w-pane-title-floor fr:flex-1";
/**
 * Beside a search the title's item is as wide as its own words and its meta
 * line's, so the search narrows for them. With links in that line it stays so,
 * giving way itself, once the search has folded.
 */
const FIRM_TITLE_CLASS = "fr:min-w-pane-title-floor fr:shrink-0 fr:grow";
const LINKED_TITLE_CLASS = "fr:min-w-pane-title-floor fr:flex-auto";

/** The slots that can go behind the "...". `find` is the search's symbol. */
const TRAY_SLOTS = ["panes", "views", "filter", "find"] as const;
type TraySlot = (typeof TRAY_SLOTS)[number];
/** What gives the page's name its room in a pane that fills, in order. */
const TITLE_FOLDS = [
  "line",
  "narrow",
  "picker",
  "action",
  ...TRAY_SLOTS,
] as const;
/** What a header at the side folds, in order, for its name and its X. */
const SIDE_FOLDS = ["panes", "views", "action", "filter", "find"] as const;
/**
 * What gives a meta line with links its room before the header is tight, in
 * order: its links go into More, the search folds to its symbol, the main
 * action drops to its glyph, and a line still cut is left out.
 */
const LINE_FOLDS = ["links", "search", "action", "line"] as const;
/** `narrow`: wide by its width, it is drawn as a narrow one is. */
type Folded = (typeof TITLE_FOLDS)[number] | (typeof LINE_FOLDS)[number];

/**
 * Whether a slot can go behind the "...": it draws something (a slot whose
 * element renders nothing must not leave an empty row), and nothing in it is
 * on, which would be hidden there.
 */
function foldable(holder: HTMLElement | null): boolean {
  return Boolean(
    holder &&
    holder.childElementCount > 0 &&
    !holder.querySelector('[data-tone="on"]'),
  );
}

/**
 * The header's fold for its title (#6763): a slot at a time, each only while
 * the controls crowd the title (or its meta line, when that has links),
 * measured after the row is drawn and before it is painted. Each step keeps
 * the width it was taken at, and gives way once the header is wider than
 * that, to be measured again.
 */
function useTray({
  header,
  foldsSlots,
  side,
  wide,
  tight,
  crumb,
  quiet,
  dots,
  width,
  shape,
}: {
  header: RefObject<HTMLElement | null>;
  /** In a pane that fills: any other is drawn for its width. */
  foldsSlots: boolean;
  /** In a pane at the side, which folds while anything of its name is cut. */
  side: boolean;
  /** Wide by its width: it is drawn narrow before any slot goes. */
  wide: boolean;
  /** Tight by its width: its views are a picker and its action a glyph. */
  tight: boolean;
  /** The title is where the arrow goes, which its symbol says without words. */
  crumb: boolean;
  /** A quiet line with no links stands beside the title. */
  quiet: boolean;
  /** The page has a "..." of its own, which takes a fold for no more room. */
  dots: boolean;
  width: number | null;
  /** Which slots are given: a change measures the row afresh. */
  shape: string;
}) {
  type Step = { what: Folded; at: number };
  const [steps, setSteps] = useState<readonly Step[]>([]);
  const title = useRef<HTMLElement | null>(null);
  const line = useRef<HTMLElement | null>(null);
  const action = useRef<HTMLDivElement>(null);
  const holders = useRef<Record<TraySlot, HTMLElement | null>>({
    panes: null,
    views: null,
    filter: null,
    find: null,
  });
  const setTitle = useCallback((node: HTMLElement | null) => {
    title.current = node;
  }, []);
  /**
   * The quiet words beside the name: a meta line with links, and at the side
   * any, or where the arrow goes.
   */
  const setLine = useCallback((node: HTMLElement | null) => {
    line.current = node;
  }, []);
  const setPanes = useCallback((node: HTMLElement | null) => {
    holders.current.panes = node;
  }, []);
  const setViews = useCallback((node: HTMLElement | null) => {
    holders.current.views = node;
  }, []);
  const setFilter = useCallback((node: HTMLElement | null) => {
    holders.current.filter = node;
  }, []);
  const setFind = useCallback((node: HTMLElement | null) => {
    holders.current.find = node;
  }, []);
  const measuredShape = useRef(shape);
  // After every draw, not only at another width: a control can take more room
  // at the same one (a picker that names a longer view). It ends, as each
  // pass folds one more thing, or gives one back at a width it wasn't taken at.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    // Not `width`, which comes a moment later: as a record opens beside the
    // page, a fold would be kept for the room from before it, and never given
    // back.
    const at = widthNow(header.current);
    // It is drawn again once it is back in sight, and measured then.
    if (at === 0) return;
    const reshaped = measuredShape.current !== shape;
    measuredShape.current = shape;
    const next = ((): readonly Step[] => {
      // Drawn afresh with nothing folded, then measured on the next pass. With
      // nothing folded there is nothing to give back, so a slot that came late
      // is measured now: no later pass would.
      if (reshaped && steps.length > 0) return [];
      const last = steps.at(-1);
      // Wider than where the last step was taken: give it back, and the
      // row is measured again on the next pass.
      if (last && at > last.at) return steps.slice(0, -1);
      const done = new Set<Folded>(steps.map((step) => step.what));
      const canGo = (slot: TraySlot) =>
        !done.has(slot) && foldable(holders.current[slot]);
      // A lone symbol behind a "..." as wide as it makes no room.
      const hasDots = dots || TRAY_SLOTS.some((slot) => done.has(slot));
      const makesRoom = (slot: Folded): boolean => {
        switch (slot) {
          case "line":
            return quiet && !tight;
          case "narrow":
            return wide;
          case "picker":
          case "action":
            return !tight;
          case "panes":
          case "views":
            return canGo(slot);
          case "filter":
            return canGo(slot) && (hasDots || canGo("find"));
          case "find":
            return canGo(slot) && hasDots;
          default:
            return false;
        }
      };
      if (side) {
        const cut =
          title.current !== null &&
          (titleCrowded(title.current) || wordsCut(action.current));
        // The words where the arrow goes hold a floor, so the controls are cut
        // before they are.
        if (
          !done.has("line") &&
          line.current &&
          (lineCut(line.current) || (crumb && cut))
        ) {
          return [...steps, { what: "line", at }];
        }
        if (!cut) return steps;
        const what = SIDE_FOLDS.find(
          (slot) => !done.has(slot) && makesRoom(slot),
        );
        return what ? [...steps, { what, at }] : steps;
      }
      if (!tight && width !== null && line.current) {
        const what = metaLineCrowded(line.current)
          ? LINE_FOLDS.find((slot) => !done.has(slot))
          : undefined;
        if (what) return [...steps, { what, at }];
      }
      if (!foldsSlots) return steps;
      // Drawn narrow it is a symbol, and the views one picker.
      if (
        wide &&
        width !== null &&
        !done.has("narrow") &&
        !done.has("search") &&
        title.current &&
        searchSqueezed(title.current)
      ) {
        return [...steps, { what: "narrow", at }];
      }
      // Where the arrow goes isn't the page's name: short of room, only what
      // runs past the edge, or cuts an action's words, folds for it.
      if (!title.current) return steps;
      const noRoom = rowOverflows(title.current) || wordsCut(action.current);
      const crowded =
        noRoom || ((!crumb || tight) && titleCrowded(title.current));
      if (!crowded) return steps;
      const what = TITLE_FOLDS.find(
        (slot) => !done.has(slot) && makesRoom(slot),
      );
      if (what) return [...steps, { what, at }];
      return crumb && !done.has("line") && noRoom
        ? [...steps, { what: "line", at }]
        : steps;
    })();
    if (next !== steps && (next.length > 0 || steps.length > 0)) {
      setSteps(next);
    }
  });
  /** Where the arrow goes, in place of a name the page draws itself. */
  const setWords = useCallback(
    (node: HTMLElement | null) => {
      setTitle(node);
      setLine(node);
    },
    [setTitle, setLine],
  );
  const folded = new Set(steps.map((step) => step.what));
  return {
    folded,
    action,
    trayed: TRAY_SLOTS.some((slot) => folded.has(slot)),
    setTitle,
    setLine,
    setWords,
    setPanes,
    setViews,
    setFilter,
    setFind,
  };
}

function useFold<T extends HTMLElement>() {
  // Its room inside the wide header's own padding, whichever is drawn: tight
  // takes less, and folding by what that leaves flips it back and forth.
  const { ref, width: outer } = useElementWidth<T>("border");
  const width = outer === null ? null : outer - WIDE_PADDING;
  const paneWidth = usePaneWidth();
  const fills = paneWidth === "fill";
  const fold: PaneHeaderFold =
    width === null || width >= FOLD_WIDTH
      ? "wide"
      : width >= TIGHT_WIDTH || !fills
        ? "narrow"
        : "tight";
  return {
    ref,
    fold,
    width,
    side: paneWidth === "side",
    fills,
  };
}

/** A way out of a page, which its guard may ask about first. */
type Leaving = (go: () => void, way: "back" | "close") => void;

const goAtOnce: Leaving = (go) => go();

type PaneHeaderProps = {
  /** The page's name: the header's `h1`, and what Close and More are named for. */
  title: string;
  /** What an arrow back to the page says, when that isn't its title. */
  name?: string;
  /**
   * Asks before the page is left by a way out of the shell's, where leaving
   * loses something (`useUnsavedGuard`). Left out, it leaves at once.
   */
  onLeave?: Leaving;
  /**
   * The title drawn as its own mark, in place of its words: Frapp
   * Intelligence's (`IntelligenceMark`), or a name that opens whose it is.
   * `title` still names Close and More.
   */
  titleMark?: ReactNode;
  /** A quiet line about the page beside its title: "47 members". */
  meta?: string;
  /**
   * Links after `meta`, for counts that open what they count: Recruitment's
   * "62 open", then "2 joined" and "23 closed" (R14Board). Drawn beside the
   * title only, not under it. The search narrows for them first; with no
   * room left, and tight, where the quiet line is left out, they move into
   * More, so they never leave the header (#7817).
   */
  metaLinks?: readonly {
    label: string;
    track?: string;
    onSelect: () => void;
  }[];
  /** A face before the title: a person's, in a direct conversation. */
  lead?: ReactNode;
  /** For a page under another: where back goes. Replaces the big title. */
  back?: { to: string; onBack: () => void };
  /**
   * The same for one that keeps its title: an arrow before it. It takes the
   * place of the shell's.
   */
  arrow?: { to: string; onBack: () => void };
  /**
   * For a view inside a page: the page's name before the title, as the
   * first step of a path that goes back to it (R11History). Left out while
   * the shell's own arrow leads to where the page was opened from.
   */
  path?: { from: string; onBack: () => void };
  /** What the page is showing, beside its name: a `ViewWord` or `ShownWord`. */
  word?: ReactNode;
  /** The page's `ViewSwitch`. */
  views?: ReactNode;
  /** The page's search: what is typed, and what the field says it searches. */
  search?: {
    value: string;
    onChange: (value: string) => void;
    /** "Search 47 actives". */
    placeholder?: string;
  };
  /** The page's `FilterButton`. */
  filter?: ReactNode;
  /**
   * Symbols that open a pane beside this one, each pressed while its pane
   * is open: a conversation's Members (R6Chat).
   */
  panes?: ReactNode;
  /** The page's rare actions, behind "...". */
  more?: readonly MenuEntry[];
  /**
   * `more` is your own settings: a gear named this, not "..." (your
   * Profile, Paul 2026-12-14).
   */
  moreIsSettings?: { label: string };
  /** What its "..." is called, where the title is too long to say again. */
  moreSays?: string;
  /**
   * The one main action: a `NewButton`, or a main `Button` that names the
   * thing. An empty page draws its own instead (`EmptyPlace`).
   */
  action?: ReactNode;
  /** For a pane a page opened beside its own: a thread, a form in chat. */
  onClose?: () => void;
  /** The 56 header over a file or a thread, with a row-sized title. */
  compact?: boolean;
  /** `meta` under the title rather than beside it. */
  stacked?: boolean;
  /**
   * The title is for screen readers only, because the page draws it large
   * under the header: a member's page, whose header holds only "..." and
   * Close (R8Member).
   */
  titleHidden?: boolean;
  className?: string;
};

/**
 * What a page shows of its header at the side of something opened over it:
 * the name the arrow goes back to. Its search stays only while it is
 * narrowing what is under it.
 */
const besideIt = ({
  title,
  titleMark,
  name = title,
  search,
}: PaneHeaderProps): PaneHeaderProps => ({
  title: name,
  titleMark,
  search: search?.value ? search : undefined,
  compact: true,
});

export function PaneHeader(given: PaneHeaderProps) {
  const frame = usePaneFrame();
  const {
    title,
    name = title,
    onLeave = goAtOnce,
    titleMark,
    meta,
    metaLinks = [],
    lead,
    back: ownBack,
    arrow: ownArrow,
    path: ownPath,
    word,
    views,
    search,
    filter,
    panes,
    more,
    moreIsSettings,
    moreSays,
    action: pageAction,
    onClose: ownClose,
    compact: wantsCompact = false,
    stacked = false,
    titleHidden = false,
    className,
  } = frame?.aside ? besideIt(given) : given;
  const compact = wantsCompact || frame?.spot === "side";
  const framed = frame?.back;
  const out =
    framed && !ownBack && !ownArrow
      ? { to: framed.to, onBack: () => onLeave(framed.onBack, "back") }
      : undefined;
  // A page that draws its own name has the arrow say where it goes. Any other
  // keeps its name, and the arrow before it says so on hover.
  const back = ownBack ?? (titleHidden ? out : undefined);
  const arrow = ownArrow ?? (titleHidden ? undefined : out);
  const path = arrow ? undefined : ownPath;
  const framedClose = frame?.onClose;
  const onClose =
    ownClose ?? (framedClose ? () => onLeave(framedClose, "close") : undefined);
  const resize = frame?.resize;
  // Leaves as the browser's Back does, which the X may not.
  const escape =
    ownClose ?? (framedClose ? () => onLeave(framedClose, "back") : undefined);
  useEscapeOut(
    frame?.top ? ((back ?? arrow ?? path)?.onBack ?? escape ?? null) : null,
  );
  const onNamed = frame?.onNamed;
  useLayoutEffect(() => onNamed?.(name) ?? undefined, [onNamed, name]);
  const { ref, fold: byWidth, width, side, fills } = useFold<HTMLElement>();
  const tight = byWidth === "tight";
  // An empty page's own button is the one main action while it shows. Beside
  // views the header's keeps its room, so they don't slide as the page finds
  // out it is empty. Tight, the title needs that room more.
  const taken = useMainActionTaken();
  const action = taken && (tight || !views) ? undefined : pageAction;
  const drawnTitle = titleMark ?? <EmojiText text={title} />;
  // What crowds the title, or its meta line's links, goes behind one "...".
  const hasLinks = Boolean(meta && metaLinks.length > 0 && !stacked && !lead);
  const {
    folded: trayFolded,
    action: actionSlot,
    trayed,
    setTitle,
    setLine,
    setWords,
    setPanes,
    setViews,
    setFilter,
    setFind,
  } = useTray({
    header: ref,
    foldsSlots: fills,
    side,
    wide: byWidth === "wide",
    tight,
    crumb: Boolean(back),
    quiet: Boolean(meta && !back && !path && !stacked && !lead && !hasLinks),
    dots: Boolean(more?.length) || hasLinks,
    width,
    // The page's action too: it often comes with the page's data.
    shape: [
      byWidth,
      ...[views, panes, more, search, filter, action].map((slot) =>
        slot ? 1 : 0,
      ),
      // How wide the title is, and the line after it.
      title,
      meta,
      ...metaLinks.map((link) => link.label),
    ].join("|"),
  });
  const fold = trayFolded.has("narrow") ? "narrow" : byWidth;
  const narrow = fold !== "wide";
  /** With no room for more than its name, or than the arrow. */
  const bare = (side || Boolean(back)) && trayFolded.has("line");
  const noMeta = tight || trayed || trayFolded.has("line");
  // With no room beside the title, a meta line's links are rows in More,
  // after the page's own rare actions, so "N closed" is still one step away
  // (#7817).
  const linksInMore = hasLinks && (noMeta || trayFolded.has("links"));
  const linksInLine = hasLinks && !linksInMore;
  const moreEntries: readonly MenuEntry[] | undefined = linksInMore
    ? [
        ...(more?.length ? [...more, "separator" as const] : []),
        ...metaLinks.map((link) => ({
          label: link.label,
          track: link.track ?? "Header meta link",
          icon: "goTo" as const,
          onSelect: link.onSelect,
        })),
      ]
    : more;
  const [searching, setSearching] = useState(false);
  const searchSymbol = useRef<HTMLButtonElement | null>(null);
  const dotsSymbol = useRef<HTMLButtonElement | null>(null);
  // Closing the folded search unmounts the control that had the focus; this
  // sends it back to the symbol that opened the field, or the "..." it is in.
  const returnFocus = useRef(false);
  const folded = (narrow || trayFolded.has("search")) && Boolean(search);
  const metaTitleClass =
    search && !folded
      ? FIRM_TITLE_CLASS
      : hasLinks && !tight
        ? LINKED_TITLE_CLASS
        : TITLE_FLOOR_CLASS;
  // Open while it is being typed in, and for as long as it holds a query.
  const searchOpen = folded && (searching || Boolean(search?.value));
  const closeSearch = () => {
    search?.onChange("");
    setSearching(false);
    returnFocus.current = true;
  };

  const viewSlot = (
    <PaneHeaderFoldContext value={trayFolded.has("picker") ? "tight" : fold}>
      {views}
    </PaneHeaderFoldContext>
  );
  const findSlot = (
    <IconButton
      symbol="search"
      ref={trayFolded.has("find") ? undefined : searchSymbol}
      label={CONTROL_WORDS.search}
      onClick={() => setSearching(true)}
    />
  );
  const moreMenu = moreEntries ? (
    <MoreMenu
      label={moreIsSettings?.label ?? moreSays ?? moreLabel(title)}
      entries={moreEntries}
      symbol={moreIsSettings ? "settings" : "more"}
    />
  ) : null;

  useEffect(() => {
    if (searchOpen || !returnFocus.current) return;
    returnFocus.current = false;
    (searchSymbol.current ?? dotsSymbol.current)?.focus();
  }, [searchOpen]);

  return (
    <PaneHeaderFoldContext value={fold}>
      <header
        ref={ref}
        className={cn(
          "fr:flex fr:shrink-0 fr:items-center",
          // Tight, the controls sit closer and nearer the right edge, and the
          // title starts nearer the left, so the title keeps its letters
          // with a More for the meta line's links beside it (#7817).
          tight
            ? "fr:gap-1 fr:pr-2"
            : side
              ? "fr:gap-1.5 fr:pr-2"
              : "fr:gap-2.5 fr:pr-4",
          compact ? "fr:h-pane-header-compact" : "fr:h-pane-header",
          // The title starts on the pane's edge, where its body starts
          // (#6769): a side pane's own, or `panePad`. Folded tight it starts
          // 16 in, nearer than its body, so the title keeps its letters
          // (#7670): the one place the two part.
          side ? "fr:pl-side-pane-pad" : tight ? "fr:pl-4" : "fr:pl-pane-pad",
          className,
        )}
      >
        {search && searchOpen ? (
          <>
            <div className="fr:min-w-0 fr:flex-1">
              <SearchField
                size="base"
                // Opened by its symbol, it takes the focus; narrowed with a
                // query already in it, it leaves the focus where it was.
                autoFocus={searching}
                value={search.value}
                onChange={search.onChange}
                placeholder={search.placeholder}
                onLeave={closeSearch}
              />
            </div>
            <IconButton
              symbol="close"
              label={CONTROL_WORDS.close}
              onClick={closeSearch}
            />
          </>
        ) : (
          <>
            {arrow ? <PaneBack {...arrow} /> : null}
            {back ? (
              <>
                <PaneBack {...back} />
                <h1 className="fr:sr-only">{title}</h1>
                {bare ? (
                  <div ref={setTitle} className="fr:flex-1" />
                ) : (
                  <button
                    ref={side ? setWords : setTitle}
                    type="button"
                    onClick={back.onBack}
                    tabIndex={-1}
                    aria-hidden="true"
                    className={cn(
                      TITLE_FLOOR_CLASS,
                      "fr:cursor-pointer fr:truncate fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-label fr:font-semibold fr:text-text-muted fr:hover:text-text",
                      FOCUS_CLASS,
                    )}
                  >
                    {back.to}
                  </button>
                )}
              </>
            ) : path && (bare || (tight && !compact)) ? (
              // No room for two names at the title's size: the arrow goes back.
              <>
                <PaneBack to={path.from} onBack={path.onBack} />
                <h1
                  ref={setTitle}
                  className={cn(
                    TITLE_FLOOR_CLASS,
                    "fr:m-0 fr:truncate fr:text-title",
                  )}
                >
                  <EmojiText text={title} />
                </h1>
                {word}
              </>
            ) : path ? (
              <div
                ref={setTitle}
                className={cn(
                  TITLE_FLOOR_CLASS,
                  "fr:flex fr:items-center fr:gap-2",
                )}
              >
                <button
                  type="button"
                  onClick={path.onBack}
                  aria-label={backLabel(path.from)}
                  className={cn(
                    // The words truncate inside it, not the button, so its
                    // reach isn't clipped (#6940).
                    "fr:flex fr:min-w-0 fr:shrink fr:cursor-pointer fr:rounded-control fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:font-sans fr:text-text-muted fr:hover:text-text",
                    compact ? "fr:text-title" : "fr:text-display",
                    FOCUS_CLASS,
                    REACH_CLASS,
                  )}
                >
                  <span
                    ref={side ? setLine : undefined}
                    className="fr:min-w-0 fr:truncate"
                  >
                    {path.from}
                  </span>
                </button>
                <Symbol
                  name="open"
                  size="regular"
                  className="fr:text-text-faint"
                />
                <h1
                  className={cn(
                    "fr:m-0 fr:min-w-0 fr:shrink-0 fr:truncate",
                    compact ? "fr:text-title" : "fr:text-display",
                  )}
                >
                  <EmojiText text={title} />
                </h1>
                {word ? <div className="fr:ml-2 fr:flex">{word}</div> : null}
              </div>
            ) : lead || (stacked && meta) ? (
              // The face and the title are the header's own items, not a box
              // of their own: a box would take the whole title's width as its
              // least and push the controls off the edge, or squeeze its
              // title to nothing (#6763).
              <>
                {lead ? (
                  // The face (and a back arrow) keep their size, 12 from
                  // the title however close the controls sit.
                  <div
                    className={cn(
                      "fr:flex fr:shrink-0 fr:items-center fr:gap-3",
                      tight ? "fr:mr-2" : "fr:mr-0.5",
                    )}
                  >
                    {lead}
                  </div>
                ) : null}
                <div ref={setTitle} className={TITLE_FLOOR_CLASS}>
                  <h1 className="fr:m-0 fr:truncate fr:text-title">
                    {drawnTitle}
                  </h1>
                  {/* Tight, the line under the title is left out as the one
                      beside it is: the title keeps the room. */}
                  {meta && !tight ? (
                    <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
                      <EmojiText text={meta} />
                    </p>
                  ) : null}
                </div>
              </>
            ) : meta ? (
              <div
                ref={setTitle}
                className={cn(
                  metaTitleClass,
                  "fr:flex fr:items-baseline fr:gap-3",
                )}
              >
                <h1
                  className={cn(
                    // The quiet line gives way first: the title keeps every
                    // letter until it alone is wider than its room (a flex
                    // share left it "Ru…" by a tenth of a pixel, #7817).
                    "fr:m-0 fr:max-w-full fr:shrink-0 fr:truncate",
                    compact ? "fr:text-title" : "fr:text-display",
                  )}
                >
                  {drawnTitle}
                </h1>
                {noMeta ? null : (
                  // With no room the quiet line is left out: squeezed it shows a
                  // letter and an ellipsis and costs the title its room
                  // (#7670). Its links move into More (#7817).
                  <div
                    ref={hasLinks || side ? setLine : undefined}
                    className="fr:flex fr:min-w-0 fr:shrink-100 fr:items-baseline fr:gap-2.5 fr:text-meta fr:text-text-muted"
                  >
                    <p className="fr:m-0 fr:min-w-0 fr:truncate">
                      <EmojiText text={meta} />
                    </p>
                    {/* Beside the line, not in it: the line truncates, and
                        its clip would cut a link's reach (#6940). */}
                    {linksInLine
                      ? metaLinks.map((link) => (
                          <div
                            key={link.label}
                            className="fr:flex fr:shrink-0 fr:whitespace-nowrap"
                          >
                            <LinkButton
                              label={link.label}
                              track={link.track ?? "Header meta link"}
                              size="meta"
                              onClick={link.onSelect}
                            />
                          </div>
                        ))
                      : null}
                  </div>
                )}
              </div>
            ) : word ? (
              <div
                ref={setTitle}
                className={cn(
                  TITLE_FLOOR_CLASS,
                  "fr:flex fr:items-center",
                  tight ? "fr:gap-2" : "fr:gap-4",
                )}
              >
                <h1 className="fr:m-0 fr:min-w-0 fr:truncate fr:text-display">
                  {drawnTitle}
                </h1>
                {word}
              </div>
            ) : titleHidden ? (
              <div ref={setTitle} className="fr:flex-1">
                <h1 className="fr:sr-only">{title}</h1>
              </div>
            ) : (
              <h1
                ref={setTitle}
                className={cn(
                  TITLE_FLOOR_CLASS,
                  "fr:m-0 fr:truncate",
                  compact ? "fr:text-title" : "fr:text-display",
                )}
              >
                {drawnTitle}
              </h1>
            )}
            {trayFolded.has("views") ? null : (
              // A box of no box: its controls are the row's own items, and
              // the fold reads whether it draws anything.
              <div ref={setViews} className="fr:contents">
                {viewSlot}
              </div>
            )}
            {search ? (
              trayFolded.has("find") ? null : folded ? (
                <div ref={setFind} className="fr:contents">
                  {findSlot}
                </div>
              ) : (
                <div className="fr:w-sidebar fr:min-w-0 fr:shrink">
                  <SearchField
                    size="base"
                    value={search.value}
                    onChange={search.onChange}
                    placeholder={search.placeholder}
                  />
                </div>
              )
            ) : null}
            {trayFolded.has("filter") ? null : (
              <div ref={setFilter} className="fr:contents">
                {filter}
              </div>
            )}
            {trayFolded.has("panes") ? null : (
              <div ref={setPanes} className="fr:contents">
                {panes}
              </div>
            )}
            <PaneHeaderFoldContext
              value={trayFolded.has("action") ? "tight" : fold}
            >
              <div
                ref={actionSlot}
                aria-hidden={taken || undefined}
                className={cn("fr:contents", taken && "fr:invisible")}
              >
                {/* Out of sight for an empty page's own, its room is the
                    name's once that is short of it. */}
                {taken && trayFolded.has("action") ? null : action}
              </div>
            </PaneHeaderFoldContext>
            {resize ? (
              <IconButton
                symbol={resize.to === "larger" ? "expandPane" : "collapsePane"}
                label={resizeLabel(resize.to, name)}
                word={
                  resize.to === "larger"
                    ? CONTROL_WORDS.expand
                    : CONTROL_WORDS.shrink
                }
                onClick={resize.onResize}
              />
            ) : null}
            {trayed ? (
              <MoreTray label={moreControlsLabel(title)} ref={dotsSymbol}>
                {trayFolded.has("views") ? viewSlot : null}
                {trayFolded.has("find") ? findSlot : null}
                {trayFolded.has("filter") ? filter : null}
                {trayFolded.has("panes") ? panes : null}
                {moreMenu}
              </MoreTray>
            ) : (
              moreMenu
            )}
            {onClose ? (
              <IconButton
                symbol="close"
                label={closeLabel(name)}
                word={CONTROL_WORDS.close}
                onClick={onClose}
              />
            ) : null}
          </>
        )}
      </header>
    </PaneHeaderFoldContext>
  );
}

/**
 * A pane's back arrow, starting on its edge. A header draws its own for
 * `back` and `arrow`; this is for a list beside its page, which passes it as
 * `lead`.
 */
export function PaneBack({ to, onBack }: { to: string; onBack: () => void }) {
  return (
    <div className="fr:-ml-2.5">
      <IconButton
        symbol="back"
        label={backLabel(to)}
        word={CONTROL_WORDS.back}
        onClick={onBack}
      />
    </div>
  );
}

/**
 * The one create control: the white main button, worded "New
 * <thing>", the same on every page. A page whose main action isn't "New"
 * uses a main `Button` that names the thing. In a tight header it is its
 * plus alone, still named "New <thing>".
 */
export function NewButton({
  thing,
  ...props
}: Omit<ButtonProps, "variant" | "label"> & {
  /** What it makes, in lower case: "event", "task", "folder". */
  thing: string;
}) {
  return (
    <Button
      label={newThingLabel(thing)}
      variant="main"
      foldsTo="plus"
      {...props}
      // `thing` is fixed wording at every caller (the coverage spec checks).
      track={props.track ?? newThingLabel(thing)}
    />
  );
}

/**
 * The one Filter button: a quiet pill that opens the page's
 * filters in a popover. With filters on it wears the chapter's colour and
 * says how many, so nobody has to remember what they picked. In a
 * folded header it is its symbol alone.
 */
export function FilterButton({
  count = 0,
  size = "small",
  folded = false,
  children,
}: {
  /** How many filters are on. */
  count?: number;
  /** `base` beside a page's own search field, the field's height. */
  size?: "small" | "base";
  /**
   * Drawn as its symbol outside a header too, as a narrow header draws it:
   * a page's own row at a phone's width (Directory, #8088).
   */
  folded?: boolean;
  /** The filters: rows of `Choice`, `Picker` and `Chip`. */
  children: ReactNode;
}) {
  const narrow = usePaneHeaderNarrow() || folded;
  const on = count > 0;
  return (
    <Popover
      align="end"
      label={CONTROL_WORDS.filter}
      trigger={
        narrow ? (
          <IconButton
            symbol="filter"
            track="pane-header: filter button label"
            label={filterButtonLabel(count)}
            tone={on ? "on" : "plain"}
          />
        ) : (
          <Button
            size={size}
            variant={on ? "quietOn" : "quiet"}
            says={filterButtonLabel(count)}
            symbol="filter"
            label={CONTROL_WORDS.filter}
            count={on ? count : undefined}
          />
        )
      }
    >
      {children}
    </Popover>
  );
}
