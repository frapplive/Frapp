"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { matchWords } from "@repo/hooks/lit-words";
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  SETTINGS_CLUSTER_NAMES,
  SETTINGS_WINDOW_WORDS,
  chapterSettingsPages,
  searchSettingsPages,
  settingsPageById,
  useSettingsSearchReport,
  settingsAddress,
  settingNewWebPath,
  settingsMatchCount,
  settingsPageBySlug,
  settingsPagePath,
  settingsPagesToWarm,
  useCurrentUser,
  useSettingsPages,
  useWarmSettingsOnOpen,
  useWarmSettingsPages,
  type SettingEntry,
  type SettingsArea,
  type SettingsMatchGroup,
  type SettingsSearchOpened,
  type SettingsPage,
  type SettingsPageView,
  type SettingsPagesContext,
} from "@repo/hooks";
import { timing } from "@repo/theme/tokens";
import {
  backLabel,
  CONTROL_WORDS,
  ONE_SHOT_ADDRESS_PARAMS,
  SHELL_WORDS,
} from "@repo/validation";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { useKeptShell, useWhileOut } from "@repo/hooks/kept-shell";
import { useShellLook } from "@repo/hooks/shell-look";
import { AnalyticsContext } from "@/lib/providers/analytics-provider";
import { LitWords } from "@repo/ui/web/lit";
import { partsOf } from "../shell/opens-as";
import { PageBoundary } from "../shell/page-boundary";
import { warmQuietly } from "../shell/page-code";
import { RecordingRow } from "../shell/recording-row";
import { keepOpener, openerHere, wasCameBackTo } from "../shell/screen-history";
import { useAddress } from "../shell/use-address";
import { cn } from "../ui/cn";
import { TwoColumns } from "../ui/two-columns";
import { useFocusOnReturn, useLayerFocusBack } from "../ui/use-focus-back";
import { useWindowEscape } from "../ui/pane-frame";
import { useKeptScroll, useLeftScroll } from "../ui/use-kept-scroll";
import { SCRIM_CLASS } from "@repo/ui/web/dialog";
import { SearchField } from "@repo/ui/web/field";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "@repo/ui/web/icon-button";
import { LayerHost, useLayerHost } from "@repo/ui/web/layer";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Symbol } from "@repo/ui/web/symbol";
import { PageLoading } from "./page-loading";
import { PageLock } from "./page-lock";
import { BUILT_PAGE_VIEWS, settingsPageCode } from "./settings-page-views";
import { useOneColumn } from "./use-one-column";
import { VersionLine } from "./version-line";
import {
  LevelArrowContext,
  LevelComingContext,
  OpenedFromContext,
  type WayBack,
} from "./level-back";
import {
  PageMovesContext,
  usePathname,
  useRouter,
  useSearchParams,
  type PageMoves,
} from "@repo/ui/web/page-move";

/**
 * Settings in the new Frapp (cutover 3F, #6456; R12You, R12Member,
 * R12Chair, R12Search): one large window over the shell, the list of pages
 * on the left in two groups, User and Chapter, and the open page on the
 * right. Your menu opens it at User and the chapter's name at Chapter
 * (Paul, 2026-11-30). The list holds only the pages the viewer can change
 * something on (`settingsPagesFor`), so a member sees six and an exec
 * twenty; a chair whose Chapter group is one page opens straight to it.
 *
 * Search settings sits pinned over the list, which scrolls under it on its
 * own (#7573), and draws its matches where the page would be, under the two
 * groups' names, each with where it lives. The page fills the panel beside
 * the list, its groups side by side where there is room (`TwoColumns`), and
 * on a very large screen it is the window that stops growing (#9424).
 *
 * A phone's window has room for one of the two (#8859): the list first, the
 * matches of a search in its place, then the page that was picked, with an
 * arrow back to the list, as the phone app's Settings moves.
 *
 * Every page is built in the new look (3F2 to 3F10); #7573 took out the
 * list a page drew of its settings before then.
 */

/**
 * Where a setting opens: its page here once built, else today's page, lit
 * at it (`settingNewWebPath`). The window lists only what web can open
 * (`platform: "web"`), so every entry it draws has one.
 */
function settingHref(entry: SettingEntry): string | undefined {
  return settingNewWebPath(entry) ?? undefined;
}

/**
 * Calls `onRest` with a row once the pointer has rested on it for
 * `timing.warmRest` (#7605), so sweeping across the list calls nothing.
 */
function usePointerRest<T>(onRest: (row: T) => void) {
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const enter = useCallback(
    (row: T) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => onRest(row), timing.warmRest);
    },
    [onRest],
  );
  const leave = useCallback(() => window.clearTimeout(timer.current), []);
  return { enter, leave };
}

const LIST_ROW_CLASSES = {
  current: "fr:bg-held fr:text-accent-text",
  rest: "fr:bg-transparent fr:text-text fr:hover:bg-fill-hover",
} as const;

/** The page a door or an address opens, among the ones this viewer has. */
function openedPage(
  pages: readonly SettingsPage[],
  area: SettingsArea,
  slug: string | undefined,
): SettingsPage | undefined {
  if (slug)
    return pages.find((page) => page.area === area && page.slug === slug);
  const inArea = pages.filter((page) => page.area === area);
  // The chapter's door for someone with no Chapter page lands on their own.
  return inArea[0] ?? pages[0];
}

/** Where the window is: a page, or what it opens inside itself. */
const placeKey = (to: {
  area: SettingsArea;
  slug?: string;
  view?: SettingsPageView;
  item?: string;
}) => [to.area, to.slug, to.view, to.item].join("|");

/** The same for an address, `undefined` for one outside Settings. */
function placeOf(href: string): string | undefined {
  const { pathname, query } = partsOf(href);
  const to = settingsAddress(pathname, query);
  return to && placeKey(to);
}

export function SettingsWindow(props: {
  /** The group the address names: `/settings/...` or `/settings/chapter/...`. */
  area: SettingsArea;
  /** The page's address in its group; without one, the group's first page. */
  slug?: string;
  /** A list the page opens of its own (`?view=`), where a search for it lands. */
  view?: SettingsPageView;
  /** Which tier, role or group the view opens (`?item=`). */
  item?: string;
}) {
  const host = useLayerHost();
  const dim = useRef<HTMLDivElement>(null);
  const router = useRouter();
  // Where the window is, read from the address (#7605), which moves without
  // it being drawn again. The props stand in only where the address can't be
  // read as Settings'.
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const { area, slug, view, item } =
    settingsAddress(pathname, params ?? "") ?? props;
  const { pages, context, list, ready, failed, retry, retrying } =
    useSettingsPages("web");
  // While the access check is out, the list is drawn as this browser last had
  // it (#9423) and no page opens; the check's own notice says when it failed.
  const gateOpen = useGateOpen();
  const [typed, setTyped] = useState("");
  // Bumped each time the list or Search opens the page that's open already: it
  // goes back to its top even while one of its own pages shows, where the
  // address (and so the page's key) doesn't change.
  const [opening, setOpening] = useState(0);
  // A notice about one row (`?setting=`) opens the page itself, over a tool
  // or a search left open here, or the row wouldn't be there to scroll to.
  const named = params?.get(ONE_SHOT_ADDRESS_PARAMS.setting) ?? null;
  const [lastNamed, setLastNamed] = useState(named);
  if (named !== lastNamed) {
    setLastNamed(named);
    if (named) {
      setTyped("");
      setOpening((count) => count + 1);
    }
  }
  const user = useCurrentUser();
  const keptUser = useWhileOut(user, useKeptShell()?.me);
  const userName =
    ((user.data ?? keptUser) as { display_name?: string | null } | undefined)
      ?.display_name ?? "";
  const chapterName = useShellLook().chapter?.name ?? "";

  // No page opens before the check, and a Chapter page waits for what decides
  // it, or says that failed. No grant decides Your settings (#7838).
  const loading = !gateOpen || (!ready && area === "chapter");
  const page = loading ? undefined : openedPage(pages, area, slug);
  // The page that is on its way, for its name and its place in the list.
  const coming = page ?? (loading ? openedPage(list.pages, area, slug) : page);
  // Its code comes while the check and its reads do, not after them.
  useEffect(() => {
    void warmQuietly(() =>
      settingsPageCode(coming?.area ?? area, coming?.slug ?? slug),
    );
  }, [area, slug, coming?.area, coming?.slug]);
  // Each page's reads start before the member gets there (#7605): the
  // opened page and the first few of its group as the window opens, and a
  // row's page when the pointer rests on it or focus lands on it.
  const warm = useWarmSettingsPages(context);
  const inArea = (of: SettingsArea) =>
    pages.filter((each) => each.area === of).map((each) => each.id);
  useWarmSettingsOnOpen(warm, page ? inArea(page.area) : [], page?.id);
  // A row's intent warms what opening it will (#7931): its page, and, for a
  // row of the other group, that group's first pages too. Left to the
  // effect above, those start a frame after the move commits, so whether
  // they land before the page's content showed is down to timing.
  const warmFor = (next: SettingsPage) => {
    void warmQuietly(() => settingsPageCode(next.area, next.slug));
    warm(
      next.area === page?.area
        ? [next.id]
        : settingsPagesToWarm(inArea(next.area), next.id),
    );
  };
  const found = useMemo(
    () => (typed ? searchSettingsPages(typed, list.context) : null),
    [typed, list.context],
  );
  const at = placeKey({ area, slug, view, item });
  // A phone's window shows the list or the page, a wider one both.
  const {
    oneColumn,
    showsPage,
    showsList,
    lastPage,
    list: listColumn,
    arrow,
    backToList,
  } = useOneColumn({
    area,
    picked: slug !== undefined,
    searching: found !== null,
    page: coming,
    ready: list.context.permissions !== undefined,
  });
  // A page, and each thing it opens (a role, a person's hours), opens at its
  // top, and where it was left once it is gone back to, in the window or from
  // a page outside it, which takes the window off the screen (#7605).
  // `opening` sends the open page back to its top when the list or Search
  // opens it again; any other is a new place, and the one left keeps its own.
  // A layout effect, so a page drawn at once can still scroll to the row its
  // address names (`ScrollToSetting`) after it.
  const column = useRef<HTMLElement>(null);
  const place = `settings:${at}`;
  const { forget } = useLeftScroll();
  const opened = useRef(opening);
  useLayoutEffect(() => {
    const again = opened.current !== opening;
    opened.current = opening;
    if (!again && wasCameBackTo()) return;
    forget(place);
    if (column.current) column.current.scrollTop = 0;
  }, [place, opening, forget]);
  // Search results scroll in the page's place.
  useKeptScroll(column, showsPage && !found ? place : undefined);
  // The same for the focus: back on what was pressed, and, once the window
  // closes, on what opened it.
  const layer = useLayerFocusBack({ name: place, cameBack: wasCameBackTo });
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  const takeFrame = useCallback(
    (taken: HTMLElement | null) => {
      layer(taken);
      setFrame(taken);
    },
    [layer],
  );
  useFocusOnReturn(frame, place, wasCameBackTo);
  const { leave: close, now, closeTo } = useAddress();
  const escape = useWindowEscape();
  // A page opened from inside another one has an arrow back to that one. The
  // list and a search open pages of their own, and take no one back.
  const moves = useContext(PageMovesContext);
  const from = page?.title;
  const pageMoves = useMemo<PageMoves | null>(
    () =>
      moves && {
        ...moves,
        go: (href, mode, to) => {
          const place = placeOf(href);
          const was = now();
          const went = moves.go(href, mode, to);
          if (
            went &&
            mode === "push" &&
            from &&
            place &&
            partsOf(href).pathname !== partsOf(was).pathname
          ) {
            keepOpener({ at: place, from: was, to: from });
          }
          return went;
        },
      },
    [moves, from, now],
  );
  const opener = openerHere();
  const wayBack: WayBack | null =
    opener?.at === at
      ? { to: opener.to, onBack: () => closeTo(opener.from) }
      : null;
  // A page inside one draws its own arrow (`LevelBack`), the only one then.
  const pageBack = view ? null : wayBack;
  const [levelArrow, setLevelArrow] = useState<HTMLElement | null>(null);
  const [levelWaiting, setLevelWaiting] = useState<HTMLElement | null>(null);
  const reportSearch = useSettingsSearchReport({
    typed,
    found,
    surface: "window",
    send: useContext(AnalyticsContext),
  });
  // The focus the window's arrow was given on arriving goes on to the level's,
  // which takes its place.
  const takeArrow = useCallback(
    (taken: HTMLButtonElement | null) => {
      if (taken && arrow.current?.matches(":focus")) taken.focus();
      setLevelArrow(taken);
    },
    [arrow],
  );
  const title = found
    ? SETTINGS_WINDOW_WORDS.results(settingsMatchCount(found))
    : (coming ?? settingsPageBySlug(area, slug))?.title;

  /** From the list or a search, which leaves no results up over the page. */
  const openPage = (href: string) => {
    setTyped("");
    if (placeOf(href) === at) setOpening((count) => count + 1);
    router.push(href);
  };
  const closeButton = (
    <IconButton
      symbol="close"
      label={SETTINGS_WINDOW_WORDS.close}
      onClick={close}
    />
  );
  // The recording under way, at the foot of the list as it is of the sidebar,
  // which this window covers. A page with no list beside it has its own foot.
  const recording = (
    <div className="fr:shrink-0 fr:px-3 fr:pt-2 fr:pb-3 fr:empty:hidden">
      <RecordingRow form="full" onOpen={router.push} />
    </div>
  );
  const results = found ? (
    <SearchResults
      found={found}
      words={matchWords(typed)}
      onOpen={(href, opened) => {
        reportSearch(opened);
        openPage(href);
      }}
    />
  ) : null;
  // The grants read gave up: say so with Try again, not a skeleton that
  // never ends (#7838), or a list alone with the chapter's pages missing.
  const failure =
    gateOpen && failed !== undefined && (loading || !showsPage) ? (
      <ErrorCard error={failed} onRetry={retry} retrying={retrying} />
    ) : null;
  // While a level is on its way its arrow is too. One that came without (it
  // isn't the viewer's, or broke) leaves the window's to go by.
  const levelComing =
    view !== undefined && ((loading && !failure) || levelWaiting !== null);
  const drawsArrow = !levelArrow && !levelComing && (oneColumn || pageBack);

  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && close()}>
      <RadixDialog.Portal container={host}>
        <RadixDialog.Overlay ref={dim} className={SCRIM_CLASS} />
        <RadixDialog.Content
          ref={takeFrame}
          aria-describedby={undefined}
          {...escape}
          // What the shell draws over the window (a member's card) isn't part
          // of it, so a press there reads as one outside. Only the dim around
          // the window is.
          onPointerDownOutside={(event) => {
            if (event.target !== dim.current) event.preventDefault();
          }}
          // Arriving at a page alone, the window takes the focus: on the arrow
          // it would open with its ring and its word showing.
          onOpenAutoFocus={(event) => {
            if (showsList) return;
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          className="fr:fixed fr:inset-10 fr:m-auto fr:max-h-settings-window-tall fr:max-w-settings-window fr:max-rail:inset-window-inset fr:z-dialog fr:flex fr:overflow-hidden fr:rounded-pane fr:border fr:border-line-strong fr:bg-pane fr:font-sans fr:text-body fr:text-text fr:shadow-dialog fr:outline-none"
        >
          {/* The window's own host: a popover or a picker on a page floats
              inside the window, above it, not under it at the shell's
              float layer (#7444). */}
          <LayerHost>
            <RadixDialog.Title className="fr:sr-only">
              {SHELL_WORDS.settings}
            </RadixDialog.Title>
            {showsList ? (
              <nav
                aria-label={SHELL_WORDS.settings}
                className={cn(
                  "fr:flex fr:flex-col",
                  oneColumn
                    ? "fr:min-w-0 fr:flex-1"
                    : "fr:w-settings-list fr:shrink-0 fr:border-r fr:border-line",
                )}
              >
                {/* Search stays put while the list scrolls under it (#7573). */}
                <div className="fr:flex fr:shrink-0 fr:items-center fr:gap-2 fr:p-3 fr:pb-2">
                  <div className="fr:min-w-0 fr:flex-1">
                    <SearchField
                      value={typed}
                      onChange={setTyped}
                      placeholder={SETTINGS_WINDOW_WORDS.search}
                      size="base"
                    />
                  </div>
                  {oneColumn ? closeButton : null}
                </div>
                <div
                  ref={listColumn}
                  data-settings-list-scroll=""
                  className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:gap-4 fr:overflow-y-auto fr:px-3 fr:pb-3"
                >
                  {oneColumn && results ? (
                    <>
                      <h1 className="fr:m-0 fr:px-3 fr:text-body fr:font-semibold">
                        {title}
                      </h1>
                      {results}
                    </>
                  ) : (
                    <PageList
                      pages={list.still}
                      current={
                        typed ? undefined : oneColumn ? lastPage : coming
                      }
                      userName={userName}
                      chapterName={chapterName}
                      onIntent={warmFor}
                      onOpen={(next) => openPage(settingsPagePath(next))}
                    />
                  )}
                  {oneColumn && !results ? failure : null}
                </div>
                {recording}
                <VersionLine />
              </nav>
            ) : null}
            {showsPage ? (
              <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
                <section
                  ref={column}
                  data-scroll-gutter
                  className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:overflow-y-auto fr:px-pane-pad fr:pt-6 fr:pb-pane-pad fr:max-rail:px-4 fr:max-rail:pt-3"
                >
                  <div className="fr:flex fr:shrink-0 fr:items-start fr:gap-3 fr:max-rail:-mx-1.5 fr:max-rail:gap-1.5">
                    {drawsArrow ? (
                      <IconButton
                        symbol="back"
                        ref={arrow}
                        label={backLabel(pageBack?.to ?? SHELL_WORDS.settings)}
                        word={CONTROL_WORDS.back}
                        onClick={pageBack?.onBack ?? backToList}
                      />
                    ) : null}
                    <h1 className="fr:m-0 fr:min-w-0 fr:flex-1 fr:truncate fr:text-display fr:font-light fr:max-rail:whitespace-normal">
                      {title}
                    </h1>
                    {closeButton}
                  </div>
                  {/* All the room under the title, so a page can fill it. */}
                  <div className="fr:@container fr:mt-4 fr:shrink-0 fr:grow">
                    {results ??
                      failure ??
                      (loading ? (
                        <PageLoading />
                      ) : page ? (
                        <PageBoundary
                          key={page.id}
                          pathname={pathname}
                          inPage
                          waiting={<PageLoading />}
                        >
                          <PageMovesContext value={pageMoves}>
                            <OpenedFromContext value={view ? wayBack : null}>
                              <LevelArrowContext value={takeArrow}>
                                <LevelComingContext value={setLevelWaiting}>
                                  <OpenPage
                                    key={opening}
                                    page={page}
                                    context={context}
                                    view={view}
                                    item={item}
                                  />
                                </LevelComingContext>
                              </LevelArrowContext>
                            </OpenedFromContext>
                          </PageMovesContext>
                        </PageBoundary>
                      ) : (
                        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
                      ))}
                  </div>
                </section>
                {showsList ? null : recording}
              </div>
            ) : null}
          </LayerHost>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/**
 * The list: Your settings and its owner's name, then Chapter settings and
 * the chapter's name (R12You), each group's name a heading in the text's own
 * colour. The Chapter group's clusters each sit under a small muted name
 * (`SETTINGS_CLUSTER_NAMES`) instead of the bare rules R12You drew, which
 * Paul found hard to scan (#7573; Calendly, Replit and Descript name theirs).
 */
function PageList({
  pages,
  current,
  userName,
  chapterName,
  onIntent,
  onOpen,
}: {
  pages: readonly SettingsPage[];
  current: SettingsPage | undefined;
  userName: string;
  chapterName: string;
  /** The pointer rests on a row or focus lands on it: its reads can start. */
  onIntent: (page: SettingsPage) => void;
  onOpen: (page: SettingsPage) => void;
}) {
  const resting = usePointerRest(onIntent);
  const groups = [
    {
      area: "personal" as const,
      owner: userName,
      pages: pages.filter((page) => page.area === "personal"),
    },
    {
      area: "chapter" as const,
      owner: chapterName,
      pages: chapterSettingsPages(pages),
    },
  ].filter((group) => group.pages.length > 0);
  return groups.map((group) => (
    <div
      key={group.area}
      role="group"
      aria-labelledby={`settings-${group.area}`}
    >
      <h2
        id={`settings-${group.area}`}
        className="fr:m-0 fr:flex fr:min-w-0 fr:items-baseline fr:gap-2 fr:px-3 fr:pt-1 fr:pb-1 fr:text-body fr:font-semibold fr:text-text"
      >
        <span className="fr:shrink-0">
          {SETTINGS_WINDOW_WORDS.groups[group.area]}
        </span>{" "}
        {group.owner ? (
          <span className="fr:truncate fr:text-label fr:font-regular fr:text-text-faint">
            {group.owner}
          </span>
        ) : null}
      </h2>
      {group.pages.map((page, index) => {
        const opensCluster =
          group.area === "chapter" &&
          (index === 0 || page.cluster !== group.pages[index - 1]!.cluster);
        const here = page.id === current?.id;
        return (
          <Fragment key={page.id}>
            {opensCluster ? (
              <h3 className="fr:m-0 fr:px-3 fr:pt-2 fr:pb-0.5 fr:text-meta fr:font-semibold fr:text-text-muted">
                {SETTINGS_CLUSTER_NAMES[page.cluster]}
              </h3>
            ) : null}
            <button
              type="button"
              aria-current={here ? "page" : undefined}
              onClick={() => onOpen(page)}
              onPointerEnter={() => resting.enter(page)}
              onPointerLeave={resting.leave}
              onFocus={() => onIntent(page)}
              className={cn(
                "fr:flex fr:h-nav-row-dense fr:w-full fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:px-3 fr:text-left fr:text-body",
                here ? LIST_ROW_CLASSES.current : LIST_ROW_CLASSES.rest,
                FOCUS_CLASS,
              )}
            >
              <PageSymbol page={page} />
              <span className="fr:truncate">{page.title}</span>
            </button>
          </Fragment>
        );
      })}
    </div>
  ));
}

/**
 * A page's symbol, leading its row in the list and in search, as the
 * phone's lists lead theirs (2026-12-19; Outlook's and Discord's settings).
 */
function PageSymbol({ page }: { page: Pick<SettingsPage, "symbol"> }) {
  return <Symbol name={page.symbol} size="regular" />;
}

/** A setting as a row that opens where it lives, led by its page's symbol. */
function SettingRow({
  entry,
  meta,
  words = [],
  onOpen,
}: {
  entry: SettingEntry;
  meta?: string;
  /** The searched words, lit where they appear in its name. */
  words?: readonly string[];
  /** In place of following its address: a search result clears the search. */
  onOpen?: (href: string) => void;
}) {
  const href = settingHref(entry);
  return (
    <Row
      lead={
        <span className="fr:text-text-muted">
          <PageSymbol page={settingsPageById(entry.home.page)} />
        </span>
      }
      title={
        words.length > 0 ? (
          <LitWords text={entry.label} words={words} />
        ) : (
          entry.label
        )
      }
      label={entry.label}
      meta={meta}
      href={onOpen ? undefined : href}
      onOpen={onOpen && href ? () => onOpen(href) : undefined}
      trailing={<RowArrow />}
    />
  );
}

/** The open page, in its new look (every page is built since 3F10, #7452). */
function OpenPage({
  page,
  context,
  view,
  item,
}: {
  page: SettingsPage;
  context: SettingsPagesContext;
  view?: SettingsPageView;
  item?: string;
}) {
  const { Draw: Built } = BUILT_PAGE_VIEWS[page.id]!;
  // Members locks two of its lists and not itself, so it does that inside.
  return (
    <PageLock page={page.id}>
      {/* Keyed by its list, so a search that lands on the list opens it even
      while the page is already showing. Study hours moves between its list
      and a person by itself, and keeps the week it was on. */}
      <Built
        key={view === "study-hours" ? view : `${view ?? "page"}:${item ?? ""}`}
        context={context}
        view={view}
        item={item}
      />
    </PageLock>
  );
}

/**
 * Search settings, typed (R12Search): under Your settings and Chapter
 * settings, the group with the best find first, the pages it names before
 * the settings, each setting with where it lives, the typed words lit; the
 * count is the window's title.
 */
function SearchResults({
  found,
  words,
  onOpen,
}: {
  found: SettingsMatchGroup[];
  words: readonly string[];
  onOpen: (href: string, opened: SettingsSearchOpened) => void;
}) {
  if (found.length === 0) {
    return <EmptyLine line={SETTINGS_WINDOW_WORDS.none} />;
  }
  const [best, other] = found.map(({ area, pages, matches }) => (
    <div key={area} className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={SETTINGS_WINDOW_WORDS.groups[area]} />
      <Group>
        {pages.map((page) => (
          <Row
            key={page.id}
            lead={
              <span className="fr:text-text-muted">
                <PageSymbol page={page} />
              </span>
            }
            title={<LitWords text={page.title} words={words} />}
            label={page.title}
            onOpen={() =>
              onOpen(settingsPagePath(page), { kind: "page", id: page.id })
            }
            trailing={<RowArrow />}
          />
        ))}
        {matches.map((match) => (
          <SettingRow
            key={match.entry.id}
            entry={match.entry}
            meta={match.hint}
            words={words}
            onOpen={(href) =>
              onOpen(href, { kind: "setting", id: match.entry.id })
            }
          />
        ))}
      </Group>
    </div>
  ));
  return <TwoColumns first={best} side={other} />;
}
