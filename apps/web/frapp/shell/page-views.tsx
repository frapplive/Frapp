"use client";

import {
  Component,
  Suspense,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  settingsAddress,
  settingsPageBySlug,
} from "@repo/hooks/settings-pages";
import { timing } from "@repo/theme/tokens";
import { PageMovesContext, type PageMoves } from "@repo/ui/web/page-move";
import {
  currentAddress,
  goWithinPage,
  heldPage,
  keepOwnPagesOnBack,
} from "@/lib/address/address";
import { isChunkLoadError } from "@/lib/chunk-load-error";
import { loadVersionForCode } from "../new-version/new-version";
import { FrappError } from "../root/frapp-error";
import { landsAt } from "./moved-addresses";
import { noteMoved } from "./opening";
import { shellPageFor } from "./pages";
import { FrappLoading } from "./system-pages";

/**
 * The shell's pages, drawn by the shell (#9423).
 *
 * Next draws a page from what the web server answers for its address. After
 * a deploy that answer is a newer build's, and Next then loads the whole app
 * again to show it: opening Settings took three to five seconds on
 * production. So the shell holds every page itself and picks one by the
 * address. A move is `goWithinPage`, which asks the server nothing, and the
 * pages' code is fetched while the app is idle, so it is there after the
 * build it came from is gone.
 *
 * The route files stay: they serve an address opened from outside, with its
 * title and its not-found. An old address goes on to its page by the same
 * rules either way (`moved-addresses.ts`).
 */

/** A page's code: `warm` fetches it ahead, `Draw` as it is first drawn. */
type View<Props> = { warm: () => Promise<unknown>; Draw: ComponentType<Props> };

function view<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
): View<Props> {
  let ready: ComponentType<Props> | null = null;
  let loading: Promise<ComponentType<Props>> | null = null;
  let failed = false;
  // Asks again after a failure. Drawing doesn't, or a page that can't be
  // fetched would ask without end instead of saying so.
  const warm = () => {
    if (loading && !failed) return loading;
    failed = false;
    loading = load().then(
      (Page) => (ready = Page),
      (error: unknown) => {
        failed = true;
        throw error;
      },
    );
    return loading;
  };
  return {
    warm,
    // Fetched already, it draws at once: no loading shape for a frame.
    Draw: function Draw(props) {
      const Page = ready ?? use(loading ?? warm());
      return <Page {...props} />;
    },
  };
}

const chat = view(() =>
  import("../chat/chat-pages").then((page) => page.ChatPage),
);
const messages = view(() =>
  import("../chat/chat-pages").then((page) => page.MessagesPage),
);
const calendar = view(() =>
  import("../events/events-place").then((page) => page.EventsPlace),
);
const meeting = view(() =>
  import("../events/meeting-address").then((page) => page.MeetingAddress),
);
const resources = view(() =>
  import("../resources/resources-page").then((page) => page.ResourcesPage),
);
const backworkUpload = view(() =>
  import("../resources/backwork/backwork-upload-page").then(
    (page) => page.BackworkUploadPage,
  ),
);
const directory = view<{ own?: boolean }>(() =>
  import("../directory/directory-page").then((page) => page.DirectoryPage),
);
const recruitment = view(() =>
  import("../recruitment/recruitment-page").then(
    (page) => page.RecruitmentPage,
  ),
);
const photos = view(() =>
  import("../photos/photos-page").then((page) => page.PhotosPage),
);
const settings = view(() =>
  import("../settings/settings-window").then((page) => page.SettingsWindow),
);
const whatsNew = view(() =>
  import("./whats-new-page").then((page) => page.WhatsNewPage),
);
const suggestions = view(() =>
  import("../suggestions/suggestions-page").then(
    (page) => page.SuggestionsPage,
  ),
);
const setup = view(() => import("./setup-page").then((page) => page.SetupPage));
const chapters = view(() =>
  import("../council/chapters-page").then((page) => page.ChaptersPage),
);
const councilCalendar = view(() =>
  import("../council/events-page").then((page) => page.CouncilEventsPage),
);
const councilRecruitment = view(() =>
  import("../council/recruitment-page").then(
    (page) => page.CouncilRecruitmentPage,
  ),
);

/** What an address draws. `key` changes when the page should start afresh. */
type Drawn = {
  key: string;
  warm: () => Promise<unknown>;
  draw: () => ReactNode;
};

const drawnBy = (key: string, { warm, Draw }: View<object>): Drawn => ({
  key,
  warm,
  draw: () => <Draw />,
});

const PAGES: Readonly<Record<string, Drawn>> = {
  "/chat": drawnBy("/chat", chat),
  "/messages": drawnBy("/messages", messages),
  "/events": drawnBy("/events", calendar),
  "/documents": drawnBy("/documents", resources),
  "/backwork/upload": drawnBy("/backwork/upload", backworkUpload),
  "/members": drawnBy("/members", directory),
  "/profile": {
    key: "/profile",
    warm: directory.warm,
    draw: () => <directory.Draw own />,
  },
  "/rush": drawnBy("/rush", recruitment),
  "/photos": drawnBy("/photos", photos),
  "/whats-new": drawnBy("/whats-new", whatsNew),
  "/suggestions": drawnBy("/suggestions", suggestions),
  "/setup": drawnBy("/setup", setup),
  "/chapters": drawnBy("/chapters", chapters),
  "/council-events": drawnBy("/council-events", councilCalendar),
  "/recruitment": drawnBy("/recruitment", councilRecruitment),
};

/** Every page's code, the ones opened most first. */
const ALL_PAGES: readonly (() => Promise<unknown>)[] = [
  ...new Set([
    chat.warm,
    messages.warm,
    calendar.warm,
    resources.warm,
    settings.warm,
    ...Object.values(PAGES).map(({ warm }) => warm),
    meeting.warm,
  ]),
];

const MEETING_PATH = /^\/meetings\/([^/]+)(?:\/(notes|transcript))?$/;

/** The page the shell draws at an address, `null` for one it leaves to Next. */
export function pageDrawnAt(pathname: string): Drawn | null {
  const own = Object.hasOwn(PAGES, pathname) ? PAGES[pathname] : undefined;
  if (own) return own;
  const at = settingsAddress(pathname);
  if (at) {
    // One window for every page of it, which reads the address itself.
    return at.slug === undefined || settingsPageBySlug(at.area, at.slug)
      ? {
          key: "/settings",
          warm: settings.warm,
          draw: () => <settings.Draw {...at} />,
        }
      : null;
  }
  const [, id, part = "minutes"] = MEETING_PATH.exec(pathname) ?? [];
  if (!id) return null;
  return {
    key: pathname,
    warm: meeting.warm,
    draw: () => (
      <meeting.Draw
        meetingId={decodeURIComponent(id)}
        part={part as "minutes" | "notes" | "transcript"}
      />
    ),
  };
}

const isOwnPage = (pathname: string) => pageDrawnAt(pathname) !== null;

/** Where a link or a move ends up, when the shell draws that itself. */
function ownAddress(href: string): { page: Drawn; address: string } | null {
  if (!URL.canParse(href, window.location.href)) return null;
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  const to = landsAt(url);
  const page = pageDrawnAt(to.pathname);
  return page && { page, address: to.pathname + to.search + to.hash };
}

const MOVES: PageMoves = {
  covers: (href) => typeof window !== "undefined" && ownAddress(href) !== null,
  go: (href, mode) => {
    const to = ownAddress(href);
    if (!to) return false;
    warmQuietly(to.page.warm);
    const from = currentAddress();
    const went = goWithinPage(to.address, mode, isOwnPage);
    if (currentAddress() !== from) noteMoved();
    return went;
  },
  warm: (href) => {
    const to = ownAddress(href);
    if (to) warmQuietly(to.page.warm);
  },
};

/** What fails here is said where the page is drawn. */
function warmQuietly(warm: () => Promise<unknown>): Promise<void> {
  return warm().then(
    () => {},
    () => {},
  );
}

/** Gives everything in the shell its moves between the pages it draws. */
export function PageMovesProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const held = useRef<unknown>(undefined);
  useEffect(() => {
    held.current = heldPage();
  }, [pathname]);
  useEffect(() => keepOwnPagesOnBack(isOwnPage, () => held.current), []);
  return <PageMovesContext value={MOVES}>{children}</PageMovesContext>;
}

/**
 * The page at the address, drawn by the shell; `children`, which Next drew
 * for it, where the shell has none (a dead address).
 */
export function PageAtAddress({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const drawn = useMemo(() => pageDrawnAt(pathname), [pathname]);
  useTitleFollowsAddress(pathname, drawn !== null);
  const arriving = useOldAddressArrival();
  if (arriving) return <FrappLoading />;
  if (!drawn) return children;
  return (
    <PageBoundary
      key={drawn.key}
      pathname={pathname}
      onRetry={() => void warmQuietly(drawn.warm)}
    >
      <Suspense fallback={<FrappLoading />}>{drawn.draw()}</Suspense>
    </PageBoundary>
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
    return end.href === at.href ? null : end;
  });
  useEffect(() => {
    if (!to) return;
    goWithinPage(to.href, "replace", isOwnPage);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once, as the address has moved
    setTo(null);
  }, [to]);
  return to !== null;
}

/**
 * Keeps the tab's title on the page the address names: a move here doesn't
 * run the route's metadata. Only the name is swapped, so the product name
 * stays spelled once, in the root layout's template.
 */
function useTitleFollowsAddress(pathname: string, drawn: boolean) {
  useEffect(() => {
    // A dead address keeps the title its own page has.
    const name = drawn ? shellPageFor(pathname)?.title : undefined;
    if (!name) return;
    const at = document.title.lastIndexOf(" · ");
    document.title = at === -1 ? name : name + document.title.slice(at);
  }, [pathname, drawn]);
}

/**
 * A page that throws, in the shell: Next's own boundary is under the page
 * Next drew, which this one stands in for. Like it, an error goes when the
 * member moves on, though Settings' addresses are all one window.
 */
class PageBoundary extends Component<
  { children: ReactNode; pathname: string; onRetry: () => void },
  { error: Error | null; pathname: string }
> {
  override state = {
    error: null as Error | null,
    pathname: this.props.pathname,
  };

  static getDerivedStateFromProps(
    { pathname }: { pathname: string },
    state: { error: Error | null; pathname: string },
  ) {
    return pathname === state.pathname ? null : { error: null, pathname };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const retry = () => {
      this.props.onRetry();
      this.setState({ error: null });
    };
    return isChunkLoadError(error) ? (
      <CodeGone error={error} retry={retry} />
    ) : (
      <FrappError error={error} retry={retry} inShell />
    );
  }
}

/**
 * A page's code that didn't come. When a newer version is out, its files
 * went with the old one, so the app loads again at the address the member
 * asked for, as Next would have. Otherwise, or with something to lose, the
 * error page says so.
 */
function CodeGone({ error, retry }: { error: Error; retry: () => void }) {
  const queryClient = useQueryClient();
  const [stays, setStays] = useState(false);
  useEffect(() => {
    let left = false;
    void loadVersionForCode(queryClient, () => left).then((loading) => {
      if (!left && !loading) setStays(true);
    });
    return () => {
      left = true;
    };
  }, [queryClient]);
  return stays ? (
    <FrappError error={error} retry={retry} inShell />
  ) : (
    <FrappLoading />
  );
}

/**
 * Fetches every page's code once the app is idle, one at a time, so a press
 * waits on nothing and a version that goes out later can't take a page away.
 */
export function useKeepPagesReady(): void {
  useEffect(() => {
    let stopped = false;
    const waiting = [...ALL_PAGES];
    const next = () => {
      const one = waiting.shift();
      if (stopped || !one) return;
      void warmQuietly(one).then(() => whenIdle(next));
    };
    whenIdle(next);
    return () => {
      stopped = true;
    };
  }, []);
}

function whenIdle(run: () => void): void {
  // Safari has no idle callback.
  if (typeof window.requestIdleCallback !== "function") {
    window.setTimeout(run, timing.pageWarmIdle);
  } else window.requestIdleCallback(run, { timeout: timing.pageWarmIdle });
}
