// @vitest-environment jsdom
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import {
  createHistoryPageFetcher,
  createHistoryPager,
  olderHistoryView,
} from "@repo/chat-core/history";
import { chatMessagesKey, type ChannelCache } from "@repo/chat-core/types";
import {
  FrappClientProvider,
  isChannelGone,
  markChannelGone,
  useChannelUnreadCounts,
  useChannels,
  useChapterRoster,
  useCurrentUser,
  useFrappClient,
  useNotifications,
  useAccountWhatsNewSeen,
} from "@repo/hooks";
import { NEW_FRAPP_COOKIE } from "./preview.js";

const BASE = "https://api.test";

const nav = vi.hoisted(() => ({
  pathname: "/x/chat",
  search: "",
  activeChapterId: "chapter-1" as string | null,
  hasHydrated: true,
  routerReplace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.routerReplace }),
}));

vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (
    pick: (s: {
      activeChapterId: string | null;
      hasHydrated: boolean;
    }) => unknown,
  ) =>
    pick({
      activeChapterId: nav.activeChapterId,
      hasHydrated: nav.hasHydrated,
    }),
}));

vi.mock("@/lib/stores/role-preview-store", () => ({
  useRolePreviewStore: (pick: (s: { preview: unknown }) => unknown) =>
    pick({ preview: null }),
}));

vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => vi.fn(async () => true),
}));

vi.mock("@/lib/desktop/desktop-runtime", () => ({
  DesktopRuntime: () => <div data-testid="desktop-runtime" />,
}));

vi.mock("@/frapp/gate/terms-page", () => ({
  TermsPage: () => <div data-testid="terms-page">Terms of Service</div>,
}));

vi.mock("@/frapp/gate/choose-chapter-page", () => ({
  ChooseChapterPage: () => <div data-testid="choose-chapter-page" />,
}));

// Return null for the Supabase realtime client so prefetchConversationMessages
// runs its real readNewestPage + channel-open-batch + takeChannelOpenActions
// path without needing live Supabase env vars.
vi.mock("@/lib/realtime/supabase-realtime", () => ({
  getRealtimeClient: () => null,
}));

// Stand-in for FrappShell that subscribes to all 6 shell bootstrap queries
// so the test proves mounting FrappShell after AppGate opens triggers zero
// extra GET /v1/bootstrap waves.
vi.mock("@/frapp/shell/frapp-shell", () => ({
  FrappShell: ({ children }: { children: ReactNode }) => {
    useCurrentUser();
    useAccountWhatsNewSeen();
    useChapterRoster();
    useChannels();
    useChannelUnreadCounts();
    useNotifications();
    return <div data-testid="frapp-shell">{children}</div>;
  },
}));

// Stand-in for FrappRoot that provides a real QueryClient + real batched
// FrappClient (with the 12 ms FIRST_SCREEN_BATCH_WINDOW_MS middleware).
let currentQueryClient: QueryClient;
let currentToken = "token-cold-load";

vi.mock("@/frapp/root/frapp-root", () => ({
  FrappRoot: ({ children }: { children: ReactNode }) => {
    const client = createFrappClient({
      baseUrl: BASE,
      getAuthToken: () => currentToken,
      getChapterId: () => nav.activeChapterId,
      batchFirstScreenReads: true,
    });
    return (
      <QueryClientProvider client={currentQueryClient}>
        <FrappClientProvider client={client} chapterId={nav.activeChapterId}>
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    );
  },
}));

import NewFrappLayout from "@/app/(frapp)/x/layout";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeBootstrapBody(
  include: string[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const defaults: Record<string, unknown> = {
    new_frapp_preview: { allowed: true, on: true, notice_seen: true },
    chapters: [{ chapter_id: "chapter-1", has_completed_onboarding: true }],
    legal_acceptance: { required: false },
    permissions: { permissions: ["members:view"] },
    current_chapter: { id: "chapter-1", kind: "chapter" },
    user: { id: "user-1", display_name: "Alex" },
    whats_new: { seen_version: "2026.12.01" },
    member_roster: [{ user_id: "user-1", display_name: "Alex" }],
    channels: [{ id: "chan-1", name: "general", type: "PUBLIC" }],
    channel_unread: [],
    notifications: [],
    geofences: [],
    documents_any: { any: false },
    ...overrides,
  };
  return Object.fromEntries(include.map((s) => [s, defaults[s] ?? null]));
}

function urlsOf(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map(([input, init]) => {
    const req =
      input instanceof Request ? input : new Request(String(input), init);
    const url = new URL(req.url);
    return `${url.pathname}${url.search}`;
  });
}

function makeChannelOpenBody(channelId: string) {
  return {
    messages: [
      {
        id: "m1",
        channel_id: channelId,
        sender_id: "user-1",
        content: "Hello",
        type: "TEXT",
        created_at: "2026-12-11T10:00:00.000Z",
      },
      {
        id: "m2",
        channel_id: channelId,
        sender_id: "user-1",
        content: "World",
        type: "TEXT",
        created_at: "2026-12-11T10:01:00.000Z",
      },
    ],
    actions: [
      {
        id: "a1",
        message_id: "m1",
        user_id: "user-1",
        action_type: "reaction:👍",
        created_at: "2026-12-11T10:02:00.000Z",
      },
    ],
    channel: { id: channelId, name: "general", type: "PUBLIC" },
    members: [{ user_id: "user-1", display_name: "Alex" }],
    mention_roles: [{ id: "role-1", name: "Brother" }],
    background: { channel_id: channelId, background: null },
    attachments: {
      m1: [{ id: "att-1", message_id: "m1", file_name: "flyer.png" }],
    },
    link_preview_images: {},
  };
}

/**
 * Stand-in for Conversation that mounts once FrappShell opens, reads the
 * prefetched thread cache with a real HistoryPager, and fires all five
 * channel-open side reads through the real FrappClient.
 */
function ChannelOpenProbe({ channelId }: { channelId: string }) {
  const client = useFrappClient();
  const fetchPage = useMemo(
    () => createHistoryPageFetcher(client, null),
    [client],
  );
  const pager = useMemo(
    () => createHistoryPager(currentQueryClient, fetchPage),
    [fetchPage],
  );
  const pagerState = useSyncExternalStore(
    pager.subscribe,
    pager.getSnapshot,
    pager.getSnapshot,
  );
  const query = useQuery<ChannelCache>({
    queryKey: chatMessagesKey(channelId),
    staleTime: Infinity,
    queryFn: () => pager.readNewest(channelId),
  });
  const [sideReadsDone, setSideReadsDone] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      client.GET("/v1/channels/{id}", { params: { path: { id: channelId } } }),
      client.GET("/v1/channels/{id}/members", {
        params: { path: { id: channelId } },
      }),
      client.GET("/v1/channels/mention-roles", {
        params: { query: { channel_id: channelId } },
      }),
      client.GET("/v1/chat-backgrounds/channels/{id}", {
        params: { path: { id: channelId } },
      }),
      client.GET("/v1/channels/{id}/messages/attachments", {
        params: { path: { id: channelId }, query: { message_ids: "m1" } },
      }),
    ]).then(() => {
      if (active) setSideReadsDone(true);
    });
    return () => {
      active = false;
    };
  }, [client, channelId]);

  const history = olderHistoryView(pagerState, channelId, query.data);
  return (
    <div
      data-testid="channel-open-probe"
      data-message-count={query.data?.order.length ?? 0}
      data-has-older={String(history.hasOlder)}
      data-side-reads-done={String(sideReadsDone)}
    />
  );
}

describe("NewFrappLayout cold-load batching and fail-closed gates", () => {
  const replace = vi.fn();
  let testCounter = 0;

  beforeEach(() => {
    testCounter += 1;
    currentToken = `token-layout-${testCounter}`;
    currentQueryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    nav.pathname = "/x/chat";
    nav.search = "";
    nav.activeChapterId = "chapter-1";
    nav.hasHydrated = true;
    nav.routerReplace.mockReset();
    replace.mockReset();
    document.cookie = `${NEW_FRAPP_COOKIE}=1; path=/`;
    vi.stubGlobal("location", {
      ...window.location,
      protocol: "http:",
      search: nav.search,
      replace,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    document.cookie = `${NEW_FRAPP_COOKIE}=; path=/; max-age=0`;
  });

  it("co-fires new_frapp_preview, all four AppGate reads, and FrappShell reads in one 12 ms batch wave", async () => {
    markChannelGone("chan-1");
    expect(isChannelGone("chan-1")).toBe(true);
    const bootstrapIncludes: string[][] = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const req =
          input instanceof Request ? input : new Request(String(input), init);
        const url = new URL(req.url);
        if (url.pathname === "/v1/bootstrap") {
          const include = url.searchParams.get("include")?.split(",") ?? [];
          bootstrapIncludes.push(include);
          return json(makeBootstrapBody(include));
        }
        return json({ unexpected: url.pathname }, 500);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <NewFrappLayout>
        <p data-testid="page-content">Chat Page</p>
      </NewFrappLayout>,
    );

    // Fails closed before wave 1 resolves.
    expect(screen.queryByTestId("frapp-shell")).toBeNull();
    expect(screen.queryByTestId("page-content")).toBeNull();

    // Wait for shell and page content to mount once wave 1 resolves.
    expect(await screen.findByTestId("frapp-shell")).toBeTruthy();
    expect(screen.getByTestId("page-content")).toBeTruthy();
    expect(screen.getByTestId("desktop-runtime")).toBeTruthy();

    // Give another batch window to ensure mounting AppGate + FrappShell
    // triggers zero follow-up bootstrap waves.
    await new Promise((r) => setTimeout(r, 30));

    const urls = urlsOf(fetchMock);
    // Zero unbatched /v1/users/me/new-frapp calls.
    expect(urls.some((u) => u.startsWith("/v1/users/me/new-frapp"))).toBe(false);
    // Exactly 2 parallel GET /v1/bootstrap calls in wave 1 (shell layer + page layer).
    expect(bootstrapIncludes).toHaveLength(2);

    const shellLayer = bootstrapIncludes.find((inc) =>
      inc.includes("new_frapp_preview"),
    );
    const pageLayer = bootstrapIncludes.find((inc) =>
      inc.includes("channels"),
    );
    expect(shellLayer).toBeDefined();
    expect(pageLayer).toBeDefined();

    // Preview + all 4 AppGate reads + shell-layer FrappShell reads in the same shell bootstrap call.
    expect(shellLayer).toEqual(
      expect.arrayContaining([
        "new_frapp_preview",
        "chapters",
        "legal_acceptance",
        "permissions",
        "current_chapter",
        "user",
        "whats_new",
        "member_roster",
      ]),
    );
    // Page-layer FrappShell reads in the parallel page bootstrap call.
    expect(pageLayer).toEqual(
      expect.arrayContaining(["channels", "channel_unread", "notifications"]),
    );
    // Reusing channelsQuery from @repo/hooks preserves markChannelBack.
    expect(isChannelGone("chan-1")).toBe(false);
  });

  it("renders zero shell or page DOM and redirects when preview switch answers off", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const req =
          input instanceof Request ? input : new Request(String(input), init);
        const url = new URL(req.url);
        if (url.pathname === "/v1/bootstrap") {
          const include = url.searchParams.get("include")?.split(",") ?? [];
          return json(
            makeBootstrapBody(include, {
              new_frapp_preview: { allowed: true, on: false, notice_seen: false },
            }),
          );
        }
        return json({});
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <NewFrappLayout>
        <p data-testid="page-content">Secret Chat</p>
      </NewFrappLayout>,
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/chat"));
    expect(screen.queryByTestId("frapp-shell")).toBeNull();
    expect(screen.queryByTestId("page-content")).toBeNull();
    expect(screen.queryByTestId("desktop-runtime")).toBeNull();
    expect(document.cookie).not.toContain(`${NEW_FRAPP_COOKIE}=1`);
  });

  it("renders TermsPage and zero shell or page DOM when legal_acceptance requires Terms", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const req =
          input instanceof Request ? input : new Request(String(input), init);
        const url = new URL(req.url);
        if (url.pathname === "/v1/bootstrap") {
          const include = url.searchParams.get("include")?.split(",") ?? [];
          return json(
            makeBootstrapBody(include, {
              legal_acceptance: { required: true },
            }),
          );
        }
        return json({});
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <NewFrappLayout>
        <p data-testid="page-content">Secret Chat</p>
      </NewFrappLayout>,
    );

    expect(await screen.findByTestId("terms-page")).toBeTruthy();
    expect(screen.getByTestId("desktop-runtime")).toBeTruthy();
    expect(screen.queryByTestId("frapp-shell")).toBeNull();
    expect(screen.queryByTestId("page-content")).toBeNull();
  });

  it("skips shell and conversation prefetches when activeChapterId is null and falls back directly", async () => {
    nav.activeChapterId = null;
    nav.search = "?channel=chan-1";
    vi.stubGlobal("location", {
      ...window.location,
      protocol: "http:",
      search: nav.search,
      replace,
    });

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const req =
          input instanceof Request ? input : new Request(String(input), init);
        const url = new URL(req.url);
        if (url.pathname === "/v1/users/me/new-frapp") {
          return json({ allowed: true, on: true, notice_seen: true });
        }
        if (url.pathname === "/v1/chapters") {
          return json([
            { chapter_id: "chapter-1", has_completed_onboarding: true },
            { chapter_id: "chapter-2", has_completed_onboarding: true },
          ]);
        }
        if (url.pathname === "/v1/users/me/legal-acceptance") {
          return json({ required: false });
        }
        return json({});
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <NewFrappLayout>
        <p data-testid="page-content">Chat Page</p>
      </NewFrappLayout>,
    );

    expect(await screen.findByTestId("choose-chapter-page")).toBeTruthy();
    const urls = urlsOf(fetchMock);
    expect(urls).toContain("/v1/users/me/new-frapp");
    expect(urls.some((u) => u.startsWith("/v1/bootstrap"))).toBe(false);
    expect(urls.some((u) => u.startsWith("/v1/channels"))).toBe(false);
    expect(urls.some((u) => u.startsWith("/v1/notifications"))).toBe(false);
  });

  it("cold load of /x/chat?channel=<id> sends exactly one /v1/channels/<id>/open, zero standalone side reads, and records history start", async () => {
    nav.pathname = "/x/chat";
    nav.search = "?channel=chan-42";
    vi.stubGlobal("location", {
      ...window.location,
      protocol: "http:",
      search: nav.search,
      replace,
    });

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const req =
          input instanceof Request ? input : new Request(String(input), init);
        const url = new URL(req.url);
        if (url.pathname === "/v1/bootstrap") {
          const include = url.searchParams.get("include")?.split(",") ?? [];
          return json(makeBootstrapBody(include));
        }
        if (url.pathname === "/v1/channels/chan-42/open") {
          return json(makeChannelOpenBody("chan-42"));
        }
        return json({ unexpected: url.pathname }, 500);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <NewFrappLayout>
        <ChannelOpenProbe channelId="chan-42" />
      </NewFrappLayout>,
    );

    const probe = await screen.findByTestId("channel-open-probe");
    await waitFor(() => {
      expect(probe.getAttribute("data-message-count")).toBe("2");
      expect(probe.getAttribute("data-side-reads-done")).toBe("true");
    });

    // Short channel (2 < 50 messages): start of history was recorded during prefetch.
    expect(probe.getAttribute("data-has-older")).toBe("false");

    // Allow any lingering batch window to flush and prove zero standalone reads went out.
    await new Promise((r) => setTimeout(r, 30));

    const urls = urlsOf(fetchMock);
    expect(urls.filter((u) => u === "/v1/channels/chan-42/open")).toHaveLength(
      1,
    );
    expect(
      urls.some((u) => u.startsWith("/v1/channels/chan-42/messages")),
    ).toBe(false);
    expect(urls.some((u) => u === "/v1/channels/chan-42")).toBe(false);
    expect(urls.some((u) => u === "/v1/channels/chan-42/members")).toBe(false);
    expect(urls.some((u) => u.startsWith("/v1/channels/mention-roles"))).toBe(
      false,
    );
    expect(
      urls.some((u) => u.startsWith("/v1/chat-backgrounds/channels/chan-42")),
    ).toBe(false);
  });

  it("prefetches last-channel conversation via /open on bare /x/messages once viewerId resolves from wave 1", async () => {
    nav.pathname = "/x/messages";
    nav.search = "";
    const { writeLastChannel } = await import("@/lib/chat/last-channel");
    writeLastChannel("user-1", "chapter-1", "dm-77", "direct");

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const req =
          input instanceof Request ? input : new Request(String(input), init);
        const url = new URL(req.url);
        if (url.pathname === "/v1/bootstrap") {
          const include = url.searchParams.get("include")?.split(",") ?? [];
          return json(makeBootstrapBody(include));
        }
        if (url.pathname === "/v1/channels/dm-77/open") {
          return json(makeChannelOpenBody("dm-77"));
        }
        return json({ unexpected: url.pathname }, 500);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <NewFrappLayout>
        <p data-testid="page-content">Messages Page</p>
      </NewFrappLayout>,
    );

    await waitFor(() =>
      expect(
        urlsOf(fetchMock).filter((u) => u === "/v1/channels/dm-77/open"),
      ).toHaveLength(1),
    );
  });

  it("skips all prefetches when preview is already known off in cache or on a public route", async () => {
    const { newFrappPreviewQueryKey } = await import("@repo/hooks");
    currentQueryClient.setQueryData(newFrappPreviewQueryKey(), {
      allowed: true,
      on: false,
      notice_seen: false,
    });
    nav.pathname = "/x/chat";
    nav.search = "?channel=chan-99";
    vi.stubGlobal("location", {
      ...window.location,
      protocol: "http:",
      search: nav.search,
      replace,
    });

    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);

    const view = render(
      <NewFrappLayout>
        <p data-testid="page-content">Chat Page</p>
      </NewFrappLayout>,
    );

    await waitFor(() => expect(replace).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 25));
    expect(fetchMock).not.toHaveBeenCalled();
    view.unmount();

    // Public route guard check (e.g. /f/alpha).
    currentQueryClient.clear();
    nav.pathname = "/f/alpha";
    nav.search = "";
    const publicFetch = vi.fn(async () =>
      json({ allowed: true, on: true, notice_seen: true }),
    );
    vi.stubGlobal("fetch", publicFetch);

    render(
      <NewFrappLayout>
        <p data-testid="page-content">Public Form</p>
      </NewFrappLayout>,
    );

    await new Promise((r) => setTimeout(r, 25));
    const publicUrls = urlsOf(publicFetch);
    // Only PreviewGate's own read fires if mounted; NewFrappPrefetch fires no bootstrap/shell/conversation prefetches.
    expect(publicUrls.some((u) => u.startsWith("/v1/bootstrap"))).toBe(false);
    expect(publicUrls.some((u) => u.startsWith("/v1/channels"))).toBe(false);
  });
});
