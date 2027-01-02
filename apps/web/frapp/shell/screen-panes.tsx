"use client";

import {
  memo,
  startTransition,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  PageAddressContext,
  PageMovesContext,
  usePathname,
  useSearchParams,
  type PageMoves,
} from "@repo/ui/web/page-move";
import { MovePageContext, type MovePage } from "@repo/hooks/still-here";
import { HoldContent } from "@repo/ui/web/hold-content";
import { useWholeWindowForm } from "@repo/ui/web/window-form";
import { heldPage, keepOwnPagesOnBack } from "@/lib/address/address";
import {
  PaneFrameContext,
  PanesCoveredContext,
  type PaneFrame,
} from "../ui/pane-frame";
import { useTakesFocus } from "../ui/use-focus-back";
import { landsAt } from "./moved-addresses";
import { landOn, openAddressed } from "./box";
import { BoxHost } from "./box-host";
import { boxCode } from "./box-views";
import { ReadsNotices } from "./reads-notices";
import { inStepList } from "./list-steps";
import { boxAt, pageNameAt, partsOf } from "./opens-as";
import { PageBoundary } from "./page-boundary";
import { warmQuietly } from "./page-code";
import { drawnAt, isOwnPage, type Drawn } from "./page-views";
import {
  backOf,
  expanded,
  namedFor,
  paneKeyOf,
  panesOf,
  shrunk,
  underWindow,
  type Screen,
  type ShownPane,
} from "./screen";
import {
  arriveAt,
  clearSide,
  closeLarge,
  coverScreen,
  followHistory,
  followNames,
  followScreen,
  forgetName,
  isCovered,
  leave,
  moveTo,
  nameOf,
  nameScreen,
  onBack,
  openLarge,
  readScreen,
  resize,
  sameScreen,
  screenMayHaveMoved,
  setSingle,
  showPlace,
  wasCameBackTo,
} from "./screen-history";
import { FrappLoading } from "./system-pages";
import { PaneKeyContext, ScreenContext } from "./use-address";
import { PanelBesideContext } from "./use-window-form";

/**
 * The shell's pages, one in the middle and, where there is room, one at its
 * side (`spec/ui/web-dashboard/README.md` § What opens where). `screen.ts`
 * says which two and `screen-history.ts` keeps them in the browser's history;
 * here they are drawn.
 *
 * Each pane gives its page an address of its own and moves of its own, so a
 * page reads and opens things the same way wherever it stands, and a frame
 * (`ui/pane-frame.ts`) its header draws the ways out from.
 */

/** Where a link or a move ends up, when the shell draws that itself. */
function ownAddress(href: string): { page: Drawn; address: string } | null {
  if (!URL.canParse(href, window.location.href)) return null;
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  const to = landsAt(url);
  const address = to.pathname + to.search + to.hash;
  const page = drawnAt(address);
  return page && { page, address };
}

/** The moves of the pane `key`, or of what stands in no pane (the sidebar). */
function movesFrom(key: string | null): PageMoves {
  return {
    covers: (href) =>
      typeof window !== "undefined" && ownAddress(href) !== null,
    go: (href, mode, at) => {
      const to = ownAddress(href);
      // From a page Next drew (a dead address), only Next can leave it.
      if (!to || !isOwnPage(window.location.pathname)) return false;
      // Over whatever page that is, and its address stays.
      const box = boxAt(to.address);
      if (box) {
        warmQuietly(boxCode(box.box.kind));
        if (!openAddressed(box.box, key)) {
          movesFrom(key).go(box.home, mode, at);
          landOn(box.box);
        }
        return true;
      }
      warmQuietly(to.page.warm);
      if (at === "place") showPlace(to.address);
      else moveTo(to.address, { key, mode, at });
      return true;
    },
    warm: (href) => {
      const to = ownAddress(href);
      if (!to) return;
      const box = boxAt(to.address);
      warmQuietly(box ? boxCode(box.box.kind) : to.page.warm);
    },
    openLarge: (id, onGone) => openLarge(key, id, onGone),
    closeLarge,
    onBack,
  };
}

const MOVES = movesFrom(null);

/** What the window shows, for everything in the shell, and its moves. */
export function ScreenProvider({ children }: { children: ReactNode }) {
  // The server draws the app's empty frame, which shows no page.
  const [screen, setScreen] = useState(() =>
    typeof window === "undefined" ? null : readScreen(),
  );
  const held = useRef<unknown>(undefined);
  useEffect(() => keepOwnPagesOnBack(isOwnPage, () => held.current), []);
  useEffect(() => {
    const stop = followHistory();
    // The page that is open stays until the next one's code is here.
    const follow = () => startTransition(() => setScreen(readScreen()));
    const unfollow = followScreen(follow);
    // Next may have moved already: Back to a page of ours from one of its own.
    follow();
    return () => {
      stop();
      unfollow();
    };
  }, []);

  return (
    <PageMovesContext value={MOVES}>
      <Suspense>
        <FollowsNext
          onMoved={() => {
            held.current = heldPage();
            screenMayHaveMoved();
          }}
        />
      </Suspense>
      <ScreenContext value={screen}>{children}</ScreenContext>
    </PageMovesContext>
  );
}

/**
 * Tells of each move Next made itself. On its own under `Suspense`: a build
 * can't know the query, and draws nothing of what reads it up to there.
 */
function FollowsNext({ onMoved }: { onMoved: () => void }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const moved = useEffectEvent(onMoved);
  useEffect(() => moved(), [pathname, search]);
  return null;
}

/** What the window shows. Inside the shell only. */
export function useScreen(): Screen {
  const screen = useContext(ScreenContext);
  if (!screen) throw new Error("There is no screen outside the shell.");
  return screen;
}

/** What an arrow back to what is open says. */
export function useScreenName(): string {
  return useNameOf(useScreen());
}

/**
 * The pages on screen; `children`, which Next drew for the address, where the
 * shell has none for it (a dead address).
 */
export function ScreenPanes({
  panel,
  children,
}: {
  /** Frapp Intelligence, at the side of the page or over it. */
  panel: "beside" | "over" | null;
  children: ReactNode;
}) {
  const screen = useScreen();
  const form = useWholeWindowForm();
  const single = form !== "wide" || panel !== null;
  useLayoutEffect(() => setSingle(single), [single]);
  /** The pane whose page has a pane of its own open beside it. */
  const [ownPane, setOwnPane] = useState<string | null>(null);
  const arriving = useOldAddressArrival();
  useBoxArrival(screen.address, arriving);
  useTitleFollowsAddress(screen);
  if (arriving) return <FrappLoading />;
  if (!drawnAt(screen.address)) return children;
  const front = underWindow(screen);
  const placed = panesOf(screen, single);
  const middle = placed.find((pane) => pane.spot === "middle")!;
  // A page's own pane beside it has the side, so the page it is over waits.
  const panes = placed.map((pane) =>
    pane.spot === "side" && pane.screen !== front && ownPane === middle.key
      ? { ...pane, spot: "hidden" as const }
      : pane,
  );
  const two =
    ownPane === middle.key || panes.some((pane) => pane.spot === "side");
  return (
    <>
      <PanesCoveredContext value={panel === "over" || front !== screen}>
        <PanelBesideContext value={two || panel === "beside"}>
          {panes.map((pane) => (
            <PaneHost
              key={pane.key}
              paneKey={pane.key}
              screen={pane.screen}
              spot={pane.spot}
              front={pane.screen === front}
              taken={
                pane === middle &&
                panes.some(
                  (other) => other.spot === "side" && other.screen === front,
                )
              }
              room={!single}
              setOwnPane={setOwnPane}
              escapes={pane.screen === screen && panel !== "over"}
              // Full width folds the sidebar, which a narrower window has already.
              fills={form !== "rail"}
            />
          ))}
        </PanelBesideContext>
      </PanesCoveredContext>
      {front === screen ? null : <WindowHost screen={screen} />}
      <BoxHost movesFrom={movesFrom} overWindow={front !== screen} />
    </>
  );
}

/** Both stand before what has no order of its own: Frapp Intelligence. */
const SPOT_CLASSES = {
  middle:
    "fr:-order-2 fr:flex fr:min-w-0 fr:flex-1 fr:gap-pane-gap fr:rounded-pane",
  side: "fr:-order-1 fr:flex fr:w-side-pane fr:shrink-0 fr:rounded-pane",
  hidden: "fr:hidden",
} as const;

type Standing = {
  paneKey: string;
  screen: Screen;
  spot: ShownPane["spot"];
  /** Its page was opened last, over the other. */
  front: boolean;
  /** What was opened from its page stands at its side. */
  taken: boolean;
  /** There is room for a second pane. */
  room: boolean;
  setOwnPane: Dispatch<SetStateAction<string | null>>;
  /** Escape leaves it: nothing of the shell's is open over it. */
  escapes: boolean;
  /** The window has a sidebar to fold for it. */
  fills: boolean;
};

/**
 * One pane. It stays the same element wherever it stands: the two trade
 * places by `order`, never by moving in the document, so a page keeps where
 * it was scrolled, and a file isn't loaded again. It is also what a record
 * opened by the keyboard puts the focus on, here from before its page's code
 * has come until it closes.
 */
const PaneHost = memo(
  function PaneHost(standing: Standing) {
    const host = useRef<HTMLDivElement>(null);
    const { screen, spot, front } = standing;
    useTakesFocus(
      host,
      front && screen.over !== null && !wasCameBackTo(),
      // Up and Down go on through the list it is beside.
      (pressed) => spot === "side" && inStepList(pressed),
    );
    return (
      <div
        ref={host}
        role="group"
        aria-label={useNameOf(screen)}
        tabIndex={-1}
        className={SPOT_CLASSES[spot]}
      >
        <PageHost
          paneKey={standing.paneKey}
          screen={screen}
          shown={spot !== "hidden"}
        >
          <Framed {...standing} />
        </PageHost>
      </div>
    );
  },
  // The browser hands back a copy of the screen each time.
  (was, is) =>
    (Object.keys(is) as (keyof Standing)[]).every((name) =>
      name === "screen"
        ? sameScreen(was.screen, is.screen)
        : is[name] === was[name],
    ),
);

/**
 * How a form in this pane leaves once its save lands: as its page does, drawn
 * or under what something else has opened over it since. One that was closed
 * moves nothing, and neither does one that is drawn again: whoever opened it
 * may be typing in it.
 */
function useMovesItsPage(paneKey: string, address: string): MovePage {
  const covered = useRef(false);
  useEffect(() => {
    covered.current = false;
    return () => {
      covered.current = isCovered(paneKey, address);
    };
  }, [paneKey, address]);
  return useCallback<MovePage>(
    (move, here) => {
      if (here.current || (covered.current && isCovered(paneKey, address))) {
        move();
      }
    },
    [paneKey, address],
  );
}

/** A page with an address and moves of its own. */
function PageHost({
  paneKey,
  screen: { address },
  shown = true,
  waiting,
  children,
}: {
  paneKey: string;
  screen: Screen;
  shown?: boolean;
  /** What stands in for code that is gone (`PageBoundary`). */
  waiting?: ReactNode;
  children: ReactNode;
}) {
  const at = useMemo(() => {
    const { pathname, query } = partsOf(address);
    return {
      pathname,
      search: query as ReturnType<typeof useSearchParams>,
    };
  }, [address]);
  const moves = useMemo(() => movesFrom(paneKey), [paneKey]);
  const movePage = useMovesItsPage(paneKey, address);
  useEffect(() => () => forgetName(paneKey), [paneKey]);
  return (
    <PaneKeyContext value={paneKey}>
      <PageAddressContext value={at}>
        <PageMovesContext value={moves}>
          <MovePageContext value={movePage}>
            <PageBoundary pathname={at.pathname} waiting={waiting}>
              {children}
            </PageBoundary>
          </MovePageContext>
          {shown ? <ReadsNotices address={address} /> : null}
        </PageMovesContext>
      </PageAddressContext>
    </PaneKeyContext>
  );
}

/** What an arrow back to `screen` says, kept current. */
const useNameOf = (screen: Screen | null): string =>
  useSyncExternalStore(
    followNames,
    () => (screen ? nameOf(screen) : ""),
    () => "",
  );

/** The page a pane draws, and the ways out its header draws. */
function Framed({
  paneKey,
  screen,
  spot,
  front,
  taken,
  room,
  setOwnPane,
  escapes,
  fills,
}: Standing) {
  const to = useNameOf(namedFor(screen, !room));
  const aside = spot === "side" && !front;
  // Its own page is beside it, so only the record it took the pane from is
  // somewhere to go back to.
  const goesBack = Boolean(
    spot === "side" ? !aside && !screen.beside && screen.from : backOf(screen),
  );
  const opened = screen.over !== null;
  const { size } = screen;
  const frame = useMemo<PaneFrame>(() => {
    const larger = (next: Parameters<typeof resize>[0]) => ({
      to: "larger" as const,
      onResize: () => resize(next),
    });
    const sizes = (): PaneFrame["resize"] => {
      if (aside) return larger({ size: "side" });
      if (spot === "side") return larger({ size: "middle" });
      if (!front || !opened || !fills) return null;
      return size === "full"
        ? { to: "smaller", onResize: () => resize(shrunk(readScreen())) }
        : { to: "larger", onResize: () => resize(expanded(readScreen())) };
    };
    return {
      spot,
      aside,
      taken,
      room,
      back: goesBack ? { to, onBack: () => leave(paneKey) } : null,
      onClose:
        spot !== "side"
          ? null
          : aside
            ? () => resize({ size: "middle", alone: true })
            : () => leave(paneKey, "page"),
      resize: sizes(),
      top: escapes,
      cameBack: wasCameBackTo,
      onNamed: (name) => nameScreen(paneKey, name),
      onCovered: (name) => coverScreen(paneKey, name),
      onOwnPane: (open) =>
        setOwnPane((was) => (open ? paneKey : was === paneKey ? null : was)),
      onClearSide: () => clearSide(paneKey),
    };
  }, [
    paneKey,
    spot,
    aside,
    front,
    taken,
    room,
    setOwnPane,
    escapes,
    fills,
    goesBack,
    opened,
    size,
    to,
  ]);
  const { pathname } = partsOf(screen.address);
  const drawn = useMemo(
    () => drawnAt(screen.address),
    // Which page it is, not where that page's address has moved to since.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paneKey, pathname],
  );
  return <PaneFrameContext value={frame}>{drawn?.draw()}</PaneFrameContext>;
}

/**
 * A window over the page (Settings), which draws its own way out and itself
 * over everything. All this can hold is its code not coming, said over the
 * page rather than beside it.
 */
function WindowHost({ screen }: { screen: Screen }) {
  return (
    <div className="fr:absolute fr:inset-0 fr:flex fr:empty:hidden">
      <PageHost
        paneKey={paneKeyOf(screen)}
        screen={screen}
        waiting={<HoldContent />}
      >
        <PaneFrameContext value={null}>
          {drawnAt(screen.address)?.draw()}
        </PaneFrameContext>
      </PageHost>
    </div>
  );
}

/**
 * An old address the app was opened at goes on to its page, as the route's
 * own redirect would send it if Next drew the page. Says whether it still
 * has to.
 */
function useOldAddressArrival(): boolean {
  const [to, setTo] = useState(() => {
    const at = new URL(window.location.href);
    const end = landsAt(at);
    return end.href === at.href ? null : end.pathname + end.search + end.hash;
  });
  useEffect(() => {
    if (to === null) return;
    arriveAt(to);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, as the address has moved
    setTo(null);
  }, [to]);
  return to !== null;
}

/**
 * A link from outside to someone's card, to Invite or to Log hours lands on
 * the page it belongs to, with it open once: a reload or Back is the page.
 */
function useBoxArrival(address: string, waits: boolean): void {
  useEffect(() => {
    const at = waits ? null : boxAt(address);
    if (!at) return;
    arriveAt(at.home);
    landOn(at.box);
  }, [address, waits]);
}

/**
 * Keeps the tab's title on the page that was opened last: a move here doesn't
 * run the route's metadata. Only the name is swapped, so the product name
 * stays spelled once, in the root layout's template.
 */
function useTitleFollowsAddress(screen: Screen) {
  const page = (at: Screen | null): string | undefined =>
    at ? (pageNameAt(at.address) ?? page(at.over)) : undefined;
  // A dead address keeps the title its own page has.
  const name = drawnAt(screen.address) ? page(screen) : undefined;
  useEffect(() => {
    if (!name) return;
    const keep = () => {
      const at = document.title.lastIndexOf(" · ");
      const title = at === -1 ? name : name + document.title.slice(at);
      if (document.title !== title) document.title = title;
    };
    keep();
    // On a fresh page Next writes the route's own title again after this.
    const written = new MutationObserver(keep);
    written.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => written.disconnect();
  }, [name]);
}
