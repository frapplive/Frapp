"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { matchWords } from "@repo/hooks/lit-words";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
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
  useCurrentChapter,
  useCurrentUser,
  useSettingsPages,
  useWarmSettingsOnOpen,
  useWarmSettingsPages,
  type SettingEntry,
  type SettingsArea,
  type SettingsMatchGroup,
  type SettingsSearchOpened,
  type SettingsPage,
  type SettingsPageId,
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
import { AnalyticsContext } from "@/lib/providers/analytics-provider";
import { LitWords } from "@repo/ui/web/lit";
import { CHAT_PATH, shellPageFor } from "../shell/pages";
import { useOpenedOver, useReturnTo } from "../shell/place-address";
import { usePrefetchPages } from "../shell/use-prefetch-pages";
import { cn } from "../ui/cn";
import { TwoColumns } from "../ui/two-columns";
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
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { AccountPage } from "./account-page";
import { AppearanceSettings } from "./appearance";
import { ChapterProfilePage } from "./chapter-profile-page";
import { PageLock } from "./page-lock";
import { ChapterChatPage } from "./chapter-chat-page";
import { CalendarPage } from "./calendar-page";
import { MeetingsPage } from "./meetings-page";
import { ResourcesPage } from "./resources-page";
import { PointsPage } from "./points-page";
import { RecruitmentPage } from "./recruitment-page";
import { ChapterIntelligencePage } from "./chapter-intelligence-page";
import { BillingPage } from "./billing-page";
import { LogsPage } from "./logs-page";
import { ReportsPage } from "./reports-page";
import { ChatPage } from "./chat-page";
import { DevicesPage } from "./devices-page";
import { IntelligencePage } from "./intelligence-page";
import { LinkedAppsPage } from "./linked-apps-page";
import { MembersPage } from "./members-page";
import { NotificationsPage } from "./notifications-page";
import { RolesPage } from "./roles-page";
import { SemesterPage } from "./semester-page";
import { useOneColumn } from "./use-one-column";
import { VersionLine } from "./version-line";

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
 * The pages built in the new look, by their id: each step of 3F adds its
 * own, with its id in `BUILT_SETTINGS_PAGES` (`@repo/hooks`), which the
 * window's spec holds this to.
 */
export const BUILT_PAGE_VIEWS: Partial<
  Record<
    SettingsPageId,
    ComponentType<{
      context: SettingsPagesContext;
      view?: SettingsPageView;
      /** The tier, role, group or member a view opens (`?item=`). */
      item?: string;
    }>
  >
> = {
  // 3F2 (#7444).
  notifications: NotificationsPage,
  chat: ChatPage,
  // 3F3 (#7445).
  "linked-apps": LinkedAppsPage,
  intelligence: IntelligencePage,
  account: AccountPage,
  // 3F10 (#7452): Appearance, moved into the window.
  appearance: AppearanceSettings,
  // Cutover 4.6 (#6564): Signed-in devices.
  devices: DevicesPage,
  // 3F4 (#7446).
  "chapter-profile": ChapterProfilePage,
  semester: SemesterPage,
  // 3F5 (#7447).
  roles: RolesPage,
  // 3F6 (#7448).
  members: MembersPage,
  // 3F7 (#7449).
  "chapter-chat": ChapterChatPage,
  // 3F8 (#7450).
  calendar: CalendarPage,
  meetings: MeetingsPage,
  resources: ResourcesPage,
  // 3F9 (#7451).
  "points-and-hours": PointsPage,
  recruitment: RecruitmentPage,
  "chapter-intelligence": ChapterIntelligencePage,
  // 3F10 (#7452).
  billing: BillingPage,
  logs: LogsPage,
  reports: ReportsPage,
};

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

/**
 * Keeps the tab's title on the page the address names. A move inside the
 * window doesn't run the route's metadata, so the title the server set for
 * the first page would stay (#7605). Each route's title is the shell's name
 * for it (`shellPageFor`) in the root layout's template; the name part is
 * swapped and the template's own part kept, so the product name is spelled
 * only there.
 */
function useTitleFollowsAddress(pathname: string) {
  const shown = useRef<string | null>(null);
  useEffect(() => {
    const name = shellPageFor(pathname)?.title;
    if (!name) return;
    const before = shown.current;
    shown.current = name;
    if (before === null || before === name) return;
    if (document.title.startsWith(before)) {
      document.title = name + document.title.slice(before.length);
    }
  }, [pathname]);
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
  const router = useRouter();
  // Where the window is, read from the address (#7605): it moves between its
  // pages with the History API (`open`), so the server page's props stay at
  // the page it first opened on. They stand in only where the address can't
  // be read as Settings'.
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const { area, slug, view, item } =
    settingsAddress(pathname, params ?? "") ?? props;
  useTitleFollowsAddress(pathname);
  const { pages, context, ready, failed, retry, retrying } =
    useSettingsPages("web");
  const [typed, setTyped] = useState("");
  // Bumped each time the list opens a page: pressing the page that's open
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
  const userName =
    (useCurrentUser().data as { display_name?: string | null } | undefined)
      ?.display_name ?? "";
  const chapterName =
    (useCurrentChapter().data as { name?: string | null } | undefined)?.name ??
    "";

  // Until the grants and the AI read answer, the list isn't known yet. When
  // the grants read gave up, a page of Your settings, which no grant decides,
  // still opens, as on the phone (#7838); a Chapter page says it failed.
  const loading = !ready && !(failed !== undefined && area === "personal");
  const page = loading ? undefined : openedPage(pages, area, slug);
  // An address of a page this viewer has no setting on.
  const notYours = !loading && !page && !!settingsPageBySlug(area, slug);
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
  const warmFor = (next: SettingsPage) =>
    warm(
      next.area === page?.area
        ? [next.id]
        : settingsPagesToWarm(inArea(next.area), next.id),
    );
  // A move inside the window keeps its page column mounted, so each page
  // opens at its top here, as a fresh route did (#7605); `opening` sends
  // the open page back to its top when the list opens it again. A layout
  // effect, so a page drawn at once can still scroll to the row its address
  // names (`ScrollToSetting`) after it.
  const column = useRef<HTMLElement>(null);
  const shown = page?.id;
  // A view the page opens (a role, a person's hours) starts at its top too,
  // and going back finds what it was opened over where it was left: the
  // places from the page down to the one shown.
  const at = view ? `${view}:${item ?? ""}` : "";
  const places = useRef<{ at: string; top: number }[]>([]);
  useLayoutEffect(() => {
    places.current = [];
  }, [shown, opening]);
  useLayoutEffect(() => {
    const under = places.current.findIndex((place) => place.at === at);
    if (under === -1) places.current.push({ at, top: 0 });
    else places.current.length = under + 1;
    column.current?.scrollTo?.({ top: places.current.at(-1)!.top });
  }, [shown, opening, at]);
  // The page the window was opened over (#8644).
  const over = useOpenedOver();
  const returnTo = useReturnTo();
  const close = () => router.push(returnTo(CHAT_PATH));
  // Closing is a move to another page, which the History API can't make:
  // fetched ahead, so the press doesn't wait on the web server (#7605).
  const prefetch = usePrefetchPages();
  useEffect(() => prefetch([over ?? CHAT_PATH]), [prefetch, over]);
  const found = useMemo(
    () => (typed ? searchSettingsPages(typed, context) : null),
    [typed, context],
  );
  const reportSearch = useSettingsSearchReport({
    typed,
    found,
    surface: "window",
    send: useContext(AnalyticsContext),
  });
  // A phone's window shows the list or the page, a wider one both.
  const {
    oneColumn,
    showsPage,
    showsList,
    lastPage,
    list,
    arrow,
    keepListPlace,
    openInPlace,
    backToList,
  } = useOneColumn({
    area,
    picked: slug !== undefined,
    searching: found !== null,
    page,
    ready,
  });
  /** Opens an address: in place within the window, else through the router. */
  const open = (href: string) => {
    if (!openInPlace(href)) router.push(href);
  };
  const title = found
    ? SETTINGS_WINDOW_WORDS.results(settingsMatchCount(found))
    : (page ?? (notYours ? settingsPageBySlug(area, slug) : undefined))?.title;

  const closeButton = (
    <IconButton
      symbol="close"
      label={SETTINGS_WINDOW_WORDS.close}
      onClick={close}
    />
  );
  const results = found ? (
    <SearchResults
      found={found}
      words={matchWords(typed)}
      onOpen={(href, opened) => {
        reportSearch(opened);
        // A match on the page already open would otherwise leave its
        // results up: the address doesn't change.
        setTyped("");
        open(href);
      }}
    />
  ) : null;
  // The grants read gave up: say so with Try again, not a skeleton that
  // never ends (#7838), or a list alone with the chapter's pages missing.
  const failure =
    failed !== undefined && (loading || !showsPage) ? (
      <ErrorCard error={failed} onRetry={retry} retrying={retrying} />
    ) : null;

  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && close()}>
      <RadixDialog.Portal container={host}>
        <RadixDialog.Overlay className={SCRIM_CLASS} />
        <RadixDialog.Content
          aria-describedby={undefined}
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
                  ref={list}
                  onScroll={keepListPlace}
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
                      pages={pages}
                      current={typed ? undefined : oneColumn ? lastPage : page}
                      userName={userName}
                      chapterName={chapterName}
                      onIntent={warmFor}
                      onOpen={(next) => {
                        setTyped("");
                        setOpening((count) => count + 1);
                        open(settingsPagePath(next));
                      }}
                    />
                  )}
                  {oneColumn && !results ? failure : null}
                </div>
                <VersionLine />
              </nav>
            ) : null}
            {showsPage ? (
              <section
                ref={column}
                onScroll={(event) => {
                  const place = places.current.at(-1);
                  // Search results scroll in the page's place.
                  if (place && !found)
                    place.top = event.currentTarget.scrollTop;
                }}
                data-scroll-gutter
                className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:overflow-y-auto fr:px-pane-pad fr:pt-6 fr:pb-pane-pad fr:max-rail:px-4 fr:max-rail:pt-3"
              >
                <div className="fr:flex fr:shrink-0 fr:items-start fr:gap-3 fr:max-rail:-mx-1.5 fr:max-rail:gap-1.5">
                  {oneColumn ? (
                    <IconButton
                      symbol="back"
                      ref={arrow}
                      label={backLabel(SHELL_WORDS.settings)}
                      word={CONTROL_WORDS.back}
                      onClick={backToList}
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
                      <Skeleton label={SETTINGS_WINDOW_WORDS.loading}>
                        <Group>
                          <SkeletonRow lead="none" />
                          <SkeletonRow lead="none" />
                          <SkeletonRow lead="none" />
                        </Group>
                      </Skeleton>
                    ) : page ? (
                      <OpenPage
                        key={opening}
                        page={page}
                        context={context}
                        view={view}
                        item={item}
                      />
                    ) : (
                      <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
                    ))}
                </div>
              </section>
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
  const Built = BUILT_PAGE_VIEWS[page.id]!;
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
