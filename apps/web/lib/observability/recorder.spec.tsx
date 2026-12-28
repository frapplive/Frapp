import { captureException } from "@sentry/nextjs";
import { Fragment, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react";
import { putSignedUpload } from "@repo/hooks/put-signed-upload";
import { useDeleteAccount } from "@repo/hooks";
import { clientRow, type ClientRow } from "@repo/observability";
import {
  getRecorder,
  setRecorder,
} from "@repo/observability/identified-posthog";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useContentReady } from "@/frapp/ui/content-ready";
import { Dialog } from "@repo/ui/web/dialog";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton } from "@repo/ui/web/skeleton";
import { toast } from "@repo/ui/web/toast";
import { signOutCurrentSession } from "@/lib/auth/session";
import { AnalyticsProvider } from "@/lib/providers/analytics-provider";
import { FrappProvider } from "@/lib/providers/frapp-client-provider";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import { startRecorder } from "./recorder";
import { writeClipboard } from "@repo/ui/web/copy";

/**
 * The app's own providers, API client, kit and recorder. Only the network and
 * the sign-in are stand-ins, and PostHog is never set up, as it won't be once
 * its kit has gone.
 */
const auth = vi.hoisted(() => ({
  user: "",
  ended: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/lib/supabase/client", () => {
  const session = () => ({
    user: { id: auth.user },
    access_token: "token",
    expires_at: Date.now() / 1000 + 3600,
  });
  const client = {
    auth: {
      getSession: async () => ({ data: { session: session() }, error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => undefined } },
      }),
      signOut: auth.ended,
    },
  };
  return { createSupabaseBrowserClient: () => client };
});
vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
  setUser: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/tasks",
  useRouter: () => ({}),
}));

const CHAPTER = "0c000000-0000-4000-8000-0000000000c1";
const api = vi.fn<(request: Request | string) => Promise<Response>>();
let rowsAnswer = 204;
const requests = () =>
  api.mock.calls.flatMap(([each]) => (typeof each === "string" ? [] : [each]));
const posts = () => requests().filter((each) => each.url.endsWith("/v1/rows"));

/** The tab goes behind another, and the recorder sends what it has. */
const show = (state: "hidden" | "visible") => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};
async function sent(): Promise<ClientRow[]> {
  // Leaving the app sends at once what it has. A moment after what failed: one
  // that failed as the app left counts as left.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  await act(async () => show("hidden"));
  await vi.waitFor(() => expect(posts()).not.toEqual([]));
  const bodies = await Promise.all(
    posts().map((post) => post.clone().json() as Promise<{ rows: unknown[] }>),
  );
  // As the API will read them: a row it would drop fails here.
  return bodies.flatMap(({ rows }) => rows.map((row) => clientRow(row)!));
}
/** Rows on this browser's disk, whoever's they are. */
const kept = () =>
  Object.keys(localStorage).filter((key) => key.startsWith("frapp-rows:"));

const queries = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});
const tree = (children: React.ReactNode) => (
  <QueryClientProvider client={queries}>
    <FrappProvider>
      <AnalyticsProvider>{children}</AnalyticsProvider>
    </FrappProvider>
  </QueryClientProvider>
);
async function draw(children: React.ReactNode = null) {
  const page = render(tree(children));
  // The session is read, and the chapter's answer is in.
  await vi.waitFor(() =>
    expect(requests().map((each) => new URL(each.url).pathname)).toContain(
      "/v1/chapters/current",
    ),
  );
  await act(async () => undefined);
  return page;
}

/** How old the page is as a test starts, however long this worker has run. */
const PAGE_AGE_MS = 3_000;

let people = 0;
beforeEach(() => {
  const clock = performance.now.bind(performance);
  const opened = clock() - PAGE_AGE_MS;
  vi.spyOn(performance, "now").mockImplementation(() => clock() - opened);
  show("visible");
  // A page's own: one that has just sent its rows waits a minute.
  startRecorder();
  auth.user = `0c000000-0000-4000-8000-${String((people += 1)).padStart(12, "0")}`;
  rowsAnswer = 204;
  localStorage.clear();
  useChapterStore.setState({ activeChapterId: CHAPTER });
  api.mockReset();
  api.mockImplementation(async (request) => {
    const url = typeof request === "string" ? request : request.url;
    if (url.endsWith("/v1/rows"))
      return new Response(null, { status: rowsAnswer });
    if (url.endsWith("/v1/chapters/current"))
      return Response.json({ id: CHAPTER, analytics_opt_out: false });
    if (url.endsWith("/v1/users/me")) return Response.json({ success: true });
    return new Response(null, { status: 503 });
  });
  vi.stubGlobal("fetch", api);
});
afterEach(async () => {
  await getRecorder()?.signOut();
  cleanup();
  queries.clear();
  useRolePreviewStore.getState().stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setRecorder(null);
});

/** The rows about what the member did, without those of the reads around it. */
const shown = (rows: ClientRow[]) => rows.filter((row) => row.kind !== "act");

function Page({
  screen = "tasks",
  loading,
}: {
  screen?: string;
  loading: boolean;
}) {
  useContentReady(screen, `/${screen}?${auth.user}`);
  return loading ? (
    <Skeleton label="Loading">
      <span />
    </Skeleton>
  ) : null;
}

describe("one row each, from the app's own code", () => {
  it("a screen, with how long until its content: a start's from when the page began", async () => {
    const page = await draw(<Page loading />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    page.rerender(tree(<Page loading={false} />));
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    const [row, ...more] = shown(await sent());
    expect(more).toEqual([]);
    expect(row).toMatchObject({
      kind: "screen",
      name: "tasks",
      outcome: "ok",
      facts: { start: "cold" },
    });
    expect(row!.ms).toBeGreaterThanOrEqual(PAGE_AGE_MS + 50);
  });

  it("a start that went on from the welcome into the app, whose root reads the session again: one visit", async () => {
    const root = (screen: string, loading: boolean) => (
      <Fragment key={screen}>
        {tree(<Page screen={screen} loading={loading} />)}
      </Fragment>
    );
    const page = render(root("welcome", true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    act(() => void toast({ line: "Saved" }));
    page.rerender(root("chat", true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    page.rerender(root("chat", false));
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    const rows = shown(await sent());
    expect(rows).toMatchObject([
      { name: "toast-shown", screen: "welcome" },
      { kind: "screen", name: "chat", outcome: "ok", facts: { start: "cold" } },
    ]);
    expect(rows[1]!.ms).toBeGreaterThanOrEqual(PAGE_AGE_MS + 100);
    expect(new Set(rows.map(({ visit }) => visit)).size).toBe(1);
  });

  it("a screen that waited with no connection, saying so", async () => {
    const page = await draw(<Page loading />);
    const line = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    line.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    page.rerender(tree(<Page loading={false} />));
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    getRecorder()?.upload()({ outcome: "ok" });
    const [row, since] = shown(await sent());
    expect(row).toMatchObject({ outcome: "ok", facts: { offline: true } });
    expect(since).toMatchObject({ name: "upload", outcome: "ok" });
    expect(since?.facts?.offline).toBeUndefined();
  });

  it("a toast", async () => {
    await draw();
    act(() => void toast({ line: "Couldn't forward", tone: "error" }));
    expect(shown(await sent())).toMatchObject([
      {
        kind: "shown",
        name: "toast-shown",
        chapter: CHAPTER,
        facts: { toast: "Couldnt-forward", tone: "error" },
      },
    ]);
  });

  it("a sheet opened, and closed with how", async () => {
    const sheet = (open: boolean) => (
      <Dialog open={open} onOpenChange={vi.fn()} title="New task">
        <p>Words</p>
      </Dialog>
    );
    const page = await draw(sheet(true));
    page.rerender(tree(sheet(false)));
    expect(shown(await sent()).map(({ name, facts }) => [name, facts])).toEqual(
      [
        ["sheet-opened", { sheet: "New-task" }],
        ["sheet-closed", { sheet: "New-task", how: "app" }],
      ],
    );
  });

  it("an error card, with the call it came from and none of its words", async () => {
    const requestId = "req_0c000000-0000-4000-8000-000000000099";
    await draw(
      <ErrorCard
        title="Couldn't open Jane's page"
        error={{
          statusCode: 503,
          code: "chapter.unavailable",
          message: "Jane",
          requestId,
        }}
      />,
    );
    const rows = shown(await sent());
    expect(rows).toMatchObject([
      {
        name: "error-card",
        outcome: "failed",
        code: "chapter.unavailable",
        request_id: requestId,
        facts: { status: 503 },
      },
    ]);
    expect(JSON.stringify(rows)).not.toContain("Jane");
  });

  it("a copy the browser refused, without what was copied", async () => {
    await draw();
    await expect(writeClipboard("secret", "Copy link")).rejects.toThrow();
    const rows = shown(await sent());
    expect(rows).toMatchObject([{ name: "copied", outcome: "failed" }]);
    expect(JSON.stringify(rows)).not.toContain("secret");
  });

  it("a file that didn't upload", async () => {
    await draw();
    await expect(
      putSignedUpload({
        signedUrl: "https://files.test/x",
        body: new Blob(["x"]),
        contentType: "image/png",
      }),
    ).rejects.toThrow();
    expect(shown(await sent())).toMatchObject([
      { name: "upload-failed", outcome: "failed", facts: { status: 503 } },
    ]);
  });

  it("a call the tab was left in the middle of, by the id and the visit the API gets", async () => {
    await draw(<Leave />);
    let answer: (response: Response) => void = () => {};
    api.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    );
    let deleting: Promise<unknown> = Promise.resolve();
    act(() => void (deleting = leaving!()));
    await vi.waitFor(() => expect(requests().at(-1)!.method).toBe("DELETE"));
    const asked = requests().at(-1)!;
    expect(await sent()).toContainEqual(
      expect.objectContaining({
        kind: "act",
        name: "DELETE /v1/users/me",
        outcome: "waiting",
        facts: { away: true },
        request_id: asked.headers.get("x-request-id"),
        visit: asked.headers.get("x-client-visit"),
      }),
    );
    answer(Response.json({ success: true }));
    await act(() => deleting);
  });
});

let leaving: (() => Promise<unknown>) | undefined;
/** Deletes the account, as Settings does. */
function Leave() {
  const { mutateAsync } = useDeleteAccount();
  useEffect(() => {
    leaving = () => mutateAsync();
  }, [mutateAsync]);
  return null;
}

it("leaves the page working when it can't start, and says so", () => {
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => {
    throw new Error("gone");
  });
  vi.mocked(captureException).mockClear();
  expect(startRecorder).not.toThrow();
  expect(captureException).toHaveBeenCalledTimes(1);
});

it("goes on recording while an officer looks through a role", async () => {
  await draw();
  useRolePreviewStore.setState({
    preview: { chapterId: CHAPTER, permissions: [], name: "A role" } as never,
  });
  act(() => void toast({ line: "Saved" }));
  expect(shown(await sent())).toHaveLength(1);
});

it("keeps its rows in the browser while the API is away, until the sign-out", async () => {
  rowsAnswer = 503;
  await draw();
  act(() => void toast({ line: "Saved" }));
  await sent();
  await vi.waitFor(() => expect(kept()).toHaveLength(1));
  expect(kept()[0]).toContain(auth.user);
  expect(localStorage.getItem(kept()[0]!)).toContain("toast-shown");
  // The last rows go while the session they are sent with still works.
  const before = posts().length;
  auth.ended.mockImplementationOnce(async () => {
    expect(posts().length).toBeGreaterThan(before);
    return { error: null };
  });
  await signOutCurrentSession();
  expect(auth.ended).toHaveBeenCalled();
  expect(kept()).toEqual([]);
});
