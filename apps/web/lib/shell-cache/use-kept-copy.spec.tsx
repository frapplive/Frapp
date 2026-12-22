import type { ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const wipe = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/auth/use-auth-user-id", () => ({
  useAuthUserId: () => "auth-1",
}));
vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (pick: (s: { activeChapterId: string }) => unknown) =>
    pick({ activeChapterId: "chapter-1" }),
}));
const session = vi.hoisted(() => ({ signingOut: false }));
vi.mock("@/lib/auth/session", () => ({
  signingOutHere: () => session.signingOut,
}));
const clearBackgrounds = vi.hoisted(() => vi.fn());
vi.mock("@/lib/chat/kept-chat-backgrounds", () => ({
  clearKeptChatBackgrounds: clearBackgrounds,
}));
vi.mock("@/lib/chat/first-chunk-wipe", () => ({ wipeFirstChunkCache: wipe }));

import { readShellRows, writeShellRow } from "./shell-cache";
import { closeShellCache, reopenShellCache } from "./shell-cache-clear";
import { useKeptCopy } from "./use-kept-copy";

const SCOPE = { authUserId: "auth-1", chapterId: "chapter-1" };

/** The gate's two hands on what this browser keeps (#8691). */
describe("useKeptCopy", () => {
  beforeEach(() => {
    localStorage.clear();
    reopenShellCache();
    wipe.mockClear();
    clearBackgrounds.mockClear();
    session.signingOut = false;
  });

  const hook = (client = new QueryClient()) =>
    renderHook(() => useKeptCopy(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    }).result.current;

  it("records whether the gate opened, for this member and chapter only", () => {
    hook().keepOpen(true);
    expect(readShellRows(SCOPE).get("open")?.data).toBe(true);
    hook().keepOpen(false);
    expect(readShellRows(SCOPE).get("open")?.data).toBe(false);
    hook().keepOpen(true);
    expect(
      readShellRows({ ...SCOPE, chapterId: "chapter-2" }).has("open"),
    ).toBe(false);
  });

  it("deletes everything kept, chat's copy included, and keeps no more", () => {
    const client = new QueryClient();
    writeShellRow(SCOPE, "roster", [{ user_id: "u1" }]);
    client.setQueryData(["events", "chapter-1"], []);
    // Something the gate itself still reads stays.
    client.setQueryData(["chapters", "accessible"], []);
    const stop = new QueryObserver(client, {
      queryKey: ["chapters", "accessible"],
      queryFn: () => [],
      staleTime: Infinity,
    }).subscribe(() => {});

    hook(client).forget();

    expect(readShellRows(SCOPE).size).toBe(0);
    expect(wipe).toHaveBeenCalledTimes(1);
    expect(clearBackgrounds).toHaveBeenCalledTimes(1);
    expect(client.getQueryData(["events", "chapter-1"])).toBeUndefined();
    expect(client.getQueryData(["chapters", "accessible"])).toEqual([]);
    // A read that lands after it is not written back.
    writeShellRow(SCOPE, "roster", [{ user_id: "u1" }]);
    expect(readShellRows(SCOPE).size).toBe(0);
    stop();
  });

  it("stays closed when the check answers during this tab's sign-out", () => {
    closeShellCache();
    session.signingOut = true;
    hook().keepOpen(true);
    writeShellRow(SCOPE, "roster", [{ user_id: "u1" }]);
    expect(readShellRows(SCOPE).size).toBe(0);
  });

  it("keeps again once the gate opens", () => {
    const copy = hook();
    copy.forget();
    copy.keepOpen(true);
    expect(readShellRows(SCOPE).get("open")?.data).toBe(true);
  });
});
