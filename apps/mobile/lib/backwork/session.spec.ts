import { AppState, type AppStateStatus } from "react-native";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FrappClient } from "@repo/hooks";

const state = vi.hoisted(() => ({
  /** What becomes of each file the phone reads, by its name. */
  read: vi.fn(),
  ask: vi.fn(),
  signedIn: "user-1",
  closed: vi.fn(),
  link: vi.fn(),
}));
vi.mock("@repo/ui/phone/toast", () => ({
  errorToast: vi.fn(() => 7),
  dismissToast: vi.fn(),
}));
vi.mock("@/lib/ask", () => ({ ask: state.ask }));
vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => ({}),
  readPersistedSession: async () => ({ user: { id: state.signedIn } }),
}));
vi.mock("./device", () => ({
  phoneBackworkDevice: () => ({
    read: state.read,
    forget: vi.fn(),
    close: state.closed,
  }),
}));

import { dismissToast, errorToast } from "@repo/ui/phone/toast";
import { uploadsInFlight } from "@/lib/uploads-in-flight";
import type { PhoneFile } from "./device";
import {
  backworkSession,
  confirmDropUploads,
  endBackworkUpload,
  endOtherBackworkUploads,
} from "./session";

const file = (name: string): PhoneFile => ({
  name,
  path: name,
  size: 1,
  contentType: "text/plain",
  key: name,
  from: { uri: `file:///${name}` },
});
const MINE = { userId: "user-1", chapterId: "chapter-1" };
const open = (whose = MINE) =>
  backworkSession({
    ...whose,
    client: { POST: state.link, GET: vi.fn() } as unknown as FrappClient,
    queryClient: new QueryClient(),
  });
const forever = () => new Promise(() => undefined);
const toasts = () => vi.mocked(errorToast).mock.calls.map(([{ line }]) => line);

let change: (next: AppStateStatus) => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  state.signedIn = "user-1";
  state.read.mockImplementation(forever);
  const listeners = new Set<(next: AppStateStatus) => void>();
  vi.spyOn(AppState, "addEventListener").mockImplementation(((
    _: string,
    hear: (next: AppStateStatus) => void,
  ) => {
    listeners.add(hear);
    return { remove: () => listeners.delete(hear) };
  }) as never);
  change = (next) => listeners.forEach((hear) => hear(next));
});
afterEach(() => {
  endBackworkUpload();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the phone's one Backwork upload", () => {
  it("is the same one until the chapter or account changes, and then it ends", () => {
    const first = open();
    first.batch.add([file("a.txt"), file("b.txt")], null);
    expect(open()).toBe(first);
    endOtherBackworkUploads(MINE);
    expect(first.batch.getState().items).toHaveLength(2);

    const second = open({ ...MINE, chapterId: "chapter-2" });
    expect(second).not.toBe(first);
    expect(first.batch.getState().items).toHaveLength(0);
    expect(state.closed).toHaveBeenCalledOnce();
    expect(toasts()).toEqual([
      expect.stringContaining("2 files didn't upload"),
    ]);
  });

  it("holds the restart to update back while a file would be lost", () => {
    const { batch } = open();
    batch.add([file("a.txt")], null);
    expect(uploadsInFlight()).toBe(1);
    batch.remove(batch.getState().items[0]!.id);
    return vi.waitFor(() => expect(uploadsInFlight()).toBe(0));
  });

  it("says a file failed only off its page, and takes that back on it", async () => {
    state.read.mockRejectedValue(new Error("no"));
    const { batch, setOnScreen } = open();
    setOnScreen(true);
    batch.add([file("a.txt")], null);
    await vi.advanceTimersByTimeAsync(100);
    expect(batch.getState().items[0]!.stage).toBe("failed");
    expect(toasts()).toEqual([]);
    setOnScreen(false);
    batch.add([file("b.txt")], null);
    await vi.advanceTimersByTimeAsync(100);
    expect(toasts()).toEqual(["A backwork file didn't upload"]);
    setOnScreen(true);
    expect(dismissToast).toHaveBeenCalledWith(7);
  });

  it("tries again what failed while the app was away", async () => {
    const { batch, setOnScreen } = open();
    setOnScreen(true);
    state.read.mockRejectedValue(new Error("cut off"));
    batch.add([file("before.txt")], null);
    await vi.advanceTimersByTimeAsync(100);
    change("background");
    batch.add([file("away.txt")], null);
    await vi.advanceTimersByTimeAsync(100);
    state.read.mockImplementation(forever);
    change("active");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(batch.getState().items.map(({ stage }) => stage)).toEqual([
      "failed",
      "reading",
    ]);
  });

  it("sends nothing once another account is signed in", async () => {
    state.read.mockResolvedValue({
      hash: "h",
      pages: null,
      found: {},
      words: "",
      path: "a.txt",
    });
    state.signedIn = "user-2";
    const { batch } = open();
    batch.add([file("a.txt")], null);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(state.link).not.toHaveBeenCalled();
    expect(batch.getState().items[0]).toMatchObject({ stage: "failed" });
  });

  it("asks before a switch or a sign-out drops anything, and not otherwise", async () => {
    await expect(confirmDropUploads("switch")).resolves.toBe(true);
    const { batch } = open();
    await expect(confirmDropUploads("switch")).resolves.toBe(true);
    expect(state.ask).not.toHaveBeenCalled();
    batch.add([file("a.txt")], null);
    state.ask.mockResolvedValue(false);
    await expect(confirmDropUploads("sign-out")).resolves.toBe(false);
    expect(state.ask).toHaveBeenCalledWith(
      expect.objectContaining({
        body: "1 backwork file isn't uploaded yet. Signing out drops it.",
        confirmLabel: "Sign out",
      }),
    );
  });
});
