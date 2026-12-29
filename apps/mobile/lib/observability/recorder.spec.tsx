import { useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { captureException } from "@sentry/react-native";
import { onlineManager } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import { AppState, Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { useDeleteAccount, useFrappClient } from "@repo/hooks";
import { clientRow, type ClientRow } from "@repo/observability";
import {
  captureUiEvent,
  getRecorder,
  setRecorder,
} from "@repo/observability/identified-posthog";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useContentReady } from "@/frapp/ui/content-ready";
import { FrappUi } from "@/frapp/ui/provider";
import { Sheet } from "@repo/ui/phone/sheet";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton } from "@repo/ui/phone/skeleton";
import { toast } from "@repo/ui/phone/toast";
import { AnalyticsProvider } from "@/lib/analytics-provider";
import { uploadPickedImage } from "@/lib/chat/attachment-upload";
import { FrappProvider } from "@/lib/frapp-client";
import { usePhotoPick } from "@/lib/photo-pick";
import { queryClient } from "@/lib/query-client";
import { startRecorder } from "./recorder";
import { writeClipboard } from "@repo/ui/phone/copy";

/**
 * The app's own providers, API client, kit and recorder. Only the network, the
 * disk and the sign-in are stand-ins, and PostHog is never set up, as it won't
 * be once its kit has gone.
 */
const CHAPTER = "0c000000-0000-4000-8000-0000000000c1";
const who = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    userId: who.userId,
    chapterId: "0c000000-0000-4000-8000-0000000000c1",
    signOut: vi.fn(),
  }),
}));
vi.mock("@/lib/auth-token", () => ({ readAuthToken: async () => "token" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
const lab = vi.hoisted(() => ({ is: false }));
vi.mock("@/lib/test-lab", () => ({ isFirebaseTestLab: () => lab.is }));
vi.mock("expo-updates", () => ({
  isEnabled: true,
  isEmbeddedLaunch: false,
  isEmergencyLaunch: false,
  updateId: "0A1B2C3D-0000-4000-8000-000000000000",
  channel: null,
  runtimeVersion: null,
  createdAt: null,
}));

const api = vi.fn<(request: Request) => Promise<Response>>();
let rowsAnswer = 204;
const requests = () => api.mock.calls.map(([request]) => request);
const posts = () =>
  requests().filter((request) => request.url.endsWith("/v1/rows"));

let move: (to: "active" | "background" | "inactive") => void = () => {};
async function sent(): Promise<ClientRow[]> {
  // Leaving the app sends at once what it has. A moment after what failed: one
  // that failed as the app left counts as left.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  await act(async () => move("background"));
  await vi.waitFor(() => expect(posts()).not.toEqual([]));
  const bodies = await Promise.all(
    posts().map((post) => post.clone().json() as Promise<{ rows: unknown[] }>),
  );
  // As the API will read them: a row it would drop fails here.
  return bodies.flatMap(({ rows }) => rows.map((row) => clientRow(row)!));
}
/** The rows about what the member did, without those of the reads around it. */
const shown = (rows: ClientRow[]) => rows.filter((row) => row.kind !== "act");

let tree: ReactTestRenderer | undefined;
const ui = (children: React.ReactNode) => (
  <FrappProvider>
    <AnalyticsProvider>
      <FrappUi>{children}</FrappUi>
    </AnalyticsProvider>
  </FrappProvider>
);
const draw = (children: React.ReactNode = null) =>
  act(async () => {
    if (tree) tree.update(ui(children));
    else tree = create(ui(children));
  });
const pause = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 60)));

const disk = new Map<string, string>();
let people = 0;
beforeEach(() => {
  // A launch's own: one that has just sent its rows waits a minute.
  vi.mocked(AppState.addEventListener).mockClear();
  startRecorder();
  move = vi.mocked(AppState.addEventListener).mock.calls[0]![1] as typeof move;
  who.userId = `0c000000-0000-4000-8000-${String((people += 1)).padStart(12, "0")}`;
  rowsAnswer = 204;
  disk.clear();
  vi.mocked(AsyncStorage.getAllKeys).mockImplementation(async () => [
    ...disk.keys(),
  ]);
  vi.mocked(AsyncStorage.getItem).mockImplementation(
    async (key) => disk.get(key) ?? null,
  );
  vi.mocked(AsyncStorage.setItem).mockImplementation(
    async (key, value) => void disk.set(key, value),
  );
  vi.mocked(AsyncStorage.removeItem).mockImplementation(
    async (key) => void disk.delete(key),
  );
  api.mockReset();
  api.mockImplementation(async (request) =>
    request.url.endsWith("/v1/rows")
      ? new Response(null, { status: rowsAnswer })
      : request.url.endsWith("/v1/chapters/current")
        ? Response.json({ id: CHAPTER, analytics_opt_out: false })
        : request.url.endsWith("/v1/users/me")
          ? Response.json({ success: true })
          : new Response(null, { status: 503 }),
  );
  vi.stubGlobal("fetch", api);
});
afterEach(async () => {
  await getRecorder()?.signOut();
  act(() => tree?.unmount());
  tree = undefined;
  queryClient.clear();
  vi.unstubAllGlobals();
  setRecorder(null);
});

const upload = () =>
  uploadPickedImage(
    {
      uri: "file:///a.jpg",
      filename: "a.jpg",
      contentType: "image/jpeg",
    } as never,
    () =>
      Promise.resolve({
        upload_url: "https://files.test/a",
        storage_path: "a",
      }) as never,
  );

function Page({ loading }: { loading: boolean }) {
  useContentReady("chat/thread", who.userId);
  return loading ? (
    <Skeleton label="Loading">
      <Text>…</Text>
    </Skeleton>
  ) : null;
}

describe("one row each, from the app's own code", () => {
  it("a save, with how it ended", async () => {
    function Save() {
      const client = useFrappClient();
      useEffect(
        () =>
          void client.POST("/v1/tasks", { body: { title: "Bob" } as never }),
        [client],
      );
      return null;
    }
    await draw(<Save />);
    const rows = (await sent()).filter(({ name }) => name === "POST /v1/tasks");
    expect(rows).toMatchObject([
      { kind: "act", outcome: "failed", code: "503", chapter: CHAPTER },
    ]);
    expect(JSON.stringify(rows)).not.toContain("Bob");
  });

  it("a screen, with how long until its content", async () => {
    await draw(<Page loading />);
    await pause();
    await draw(<Page loading={false} />);
    await pause();
    const [row, ...more] = shown(await sent());
    expect(more).toEqual([]);
    expect(row).toMatchObject({
      kind: "screen",
      name: "chat/thread",
      outcome: "ok",
      update_id: "0a1b2c3d",
    });
    expect(row!.ms).toBeGreaterThanOrEqual(50);
  });

  it("a screen, without the time Control Center was over it", async () => {
    await draw(<Page loading />);
    act(() => move("inactive"));
    await act(() => new Promise<void>((done) => setTimeout(done, 300)));
    act(() => move("active"));
    await draw(<Page loading={false} />);
    await pause();
    const [row] = shown(await sent());
    expect(row).toMatchObject({ kind: "screen", outcome: "ok" });
    expect(row!.ms).toBeLessThan(250);
  });

  it("a screen that waited with no connection, saying so", async () => {
    await draw(<Page loading />);
    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    await draw(<Page loading={false} />);
    await pause();
    const [row] = shown(await sent());
    expect(row).toMatchObject({ outcome: "ok", facts: { offline: true } });
  });

  it("a launch, from when React Native says it began", async () => {
    Object.defineProperty(performance, "rnStartupTiming", {
      configurable: true,
      value: { startTime: performance.now() - 4_000 },
    });
    vi.mocked(AppState.addEventListener).mockClear();
    startRecorder();
    Reflect.deleteProperty(performance, "rnStartupTiming");
    move = vi.mocked(AppState.addEventListener).mock
      .calls[0]![1] as typeof move;
    await draw(<Page loading={false} />);
    await pause();
    const [row] = shown(await sent());
    expect(row).toMatchObject({ kind: "screen", facts: { start: "cold" } });
    expect(row!.ms).toBeGreaterThanOrEqual(4_000);
    expect(row!.ms).toBeLessThan(10_000);
  });

  it("a toast", async () => {
    await draw();
    act(() => void toast({ line: "Saved" }));
    expect(shown(await sent())).toMatchObject([
      { name: "toast-shown", chapter: CHAPTER, facts: { toast: "Saved" } },
    ]);
  });

  it("a sheet opened, and closed with how", async () => {
    const sheet = (open: boolean) => (
      <Sheet open={open} onClose={vi.fn()} title="New task">
        <Text>Words</Text>
      </Sheet>
    );
    await draw(sheet(true));
    await draw(sheet(false));
    await pause();
    expect(shown(await sent()).map(({ name, facts }) => [name, facts])).toEqual(
      [
        ["sheet-opened", { sheet: "New-task" }],
        ["sheet-closed", { sheet: "New-task", how: "app" }],
      ],
    );
  });

  it("an error card", async () => {
    await draw(<ErrorCard error={new TypeError("Network request failed")} />);
    expect(shown(await sent())).toMatchObject([
      { name: "error-card", outcome: "failed", code: "TypeError" },
    ]);
  });

  it("a copy, without what was copied", async () => {
    vi.mocked(Clipboard.setStringAsync).mockResolvedValueOnce(true);
    await draw();
    await writeClipboard("secret", "Copy link");
    const rows = shown(await sent());
    expect(rows).toMatchObject([{ name: "copied", outcome: "ok" }]);
    expect(JSON.stringify(rows)).not.toContain("secret");
  });

  it("a photo pick, with how long it took", async () => {
    const picked = { status: "cancelled" } as const;
    const pick = () =>
      new Promise<typeof picked>((done) => setTimeout(done, 30, picked));
    function Box() {
      const { run } = usePhotoPick("chat");
      useEffect(() => void run("library", pick, () => undefined), [run]);
      return null;
    }
    await draw(<Box />);
    await pause();
    const rows = shown(await sent());
    expect(rows).toMatchObject([
      { name: "photos-picked", outcome: "abandoned" },
    ]);
    expect(rows[0]!.ms).toBeGreaterThanOrEqual(25);
  });

  it.each([
    ["shown", "ok"],
    ["failed", "failed"],
    ["left", "abandoned"],
    ["lost", "failed"],
  ])("a file whose opening ended %s", async (outcome, recorded) => {
    await draw();
    captureUiEvent("file-opened", { way: "viewer", type: "pdf", outcome });
    expect(shown(await sent())).toMatchObject([
      {
        name: "file-opened",
        outcome: recorded,
        facts: { way: "viewer", type: "pdf" },
      },
    ]);
  });

  it("a photo that didn't upload, once", async () => {
    vi.mocked(FileSystem.uploadAsync).mockRejectedValueOnce(
      new TypeError("Network request failed"),
    );
    await draw();
    await upload();
    expect(shown(await sent())).toMatchObject([
      { name: "upload-failed", outcome: "failed", facts: { kind: "network" } },
    ]);
  });

  it("a photo the app was left in the middle of, and how it ended", async () => {
    // So both are still on the phone to look at.
    rowsAnswer = 503;
    const put = Promise.withResolvers<never>();
    vi.mocked(FileSystem.uploadAsync).mockReturnValueOnce(put.promise);
    await draw();
    const uploading = upload();
    await pause();
    // Control Center comes down over the app, and it is still in front.
    await act(async () => move("inactive"));
    await act(async () => move("background"));
    await act(async () => move("active"));
    put.reject(new TypeError("Network request failed"));
    await uploading;
    await pause();
    await act(async () => move("background"));
    const kept = () =>
      [...disk]
        .filter(([key]) => key.startsWith("frapp-rows:"))
        .flatMap(([, rows]) => JSON.parse(rows) as ClientRow[])
        .filter(({ name }) => name === "upload");
    await vi.waitFor(() =>
      expect(kept()).toMatchObject([
        { outcome: "waiting", facts: { away: true } },
        { outcome: "failed", facts: { away: true } },
      ]),
    );
    const rows = kept();
    expect(rows[0]!.request_id).toBe(rows[1]!.request_id);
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

it("sends the API the visit and the update that its own rows carry", async () => {
  await draw(<Leave />);
  act(() => void toast({ line: "Saved" }));
  const [row] = shown(await sent());
  const { headers } = requests()[0]!;
  expect(row!.visit).toBe(headers.get("x-client-visit"));
  expect(row!.update_id).toBe(headers.get("x-client-update"));
});

it("keeps its rows on the phone while the API is away, until the account goes", async () => {
  rowsAnswer = 503;
  await draw(<Leave />);
  act(() => void toast({ line: "Saved" }));
  await sent();
  await vi.waitFor(() =>
    expect([...disk.values()].join()).toContain("toast-shown"),
  );
  expect([...disk.keys()].join()).toContain(who.userId);
  await act(async () => void (await leaving!()));
  await vi.waitFor(() =>
    expect([...disk.keys()].join()).not.toContain(who.userId),
  );
});

it("leaves the app working when it can't start, and says so", () => {
  vi.mocked(AppState.addEventListener).mockImplementationOnce(() => {
    throw new Error("gone");
  });
  vi.mocked(captureException).mockClear();
  expect(startRecorder).not.toThrow();
  expect(captureException).toHaveBeenCalledTimes(1);
});

it("records nothing on Google Play's robot", () => {
  setRecorder(null);
  lab.is = true;
  startRecorder();
  expect(getRecorder()).toBeNull();
  lab.is = false;
});
