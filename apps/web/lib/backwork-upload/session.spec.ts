import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChapterStore } from "@/lib/stores/chapter-store";
import type { WebBackworkFile } from "./device";
import {
  backworkDropNotice,
  backworkSession,
  endBackworkSessions,
  type WebBackworkSession,
} from "./session";

/** One upload per account and chapter, which outlives its page (#9546). */
const errorToast = vi.hoisted(() => vi.fn());
const dismissToast = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/web/toast", () => ({ dismissToast, errorToast }));
const auth = vi.hoisted(() => ({ userId: "u1" as string | null }));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => ({
        data: { session: auth.userId ? { user: { id: auth.userId } } : null },
      }),
    },
  }),
}));

const ok = { response: new Response(null, { status: 200 }) };
const post = vi.fn(async (path: string) => {
  if (path === "/v1/backwork/upload-urls") throw new Error("No links today");
  return { ...ok, data: { status: "ok", files: [], pages: [] } };
});
const client = {
  GET: async () => ({ ...ok, data: [] }),
  POST: post,
} as unknown as Parameters<typeof backworkSession>[0]["client"];

const open = (userId = "u1", chapterId = "c1") =>
  backworkSession({
    userId,
    chapterId,
    client,
    queryClient: new QueryClient(),
  });
const notes = (name: string): WebBackworkFile => ({
  name,
  path: name,
  size: 5,
  contentType: "text/markdown",
  from: { file: new File([name], name) },
});
const add = ({ batch }: WebBackworkSession, ...names: string[]) =>
  batch.add(names.map(notes), null);

beforeEach(() => {
  auth.userId = "u1";
  useChapterStore.setState({ activeChapterId: "c1" });
  vi.clearAllMocks();
});
afterEach(() => {
  endBackworkSessions();
  vi.restoreAllMocks();
});

describe("a Backwork upload", () => {
  it("is the same one across visits, and one per chapter", () => {
    const first = open();
    expect(open()).toBe(first);
    expect(open("u1", "c2")).not.toBe(first);
  });

  it("asks before the tab closes, until the chapter changes", () => {
    const listen = vi.spyOn(window, "addEventListener");
    const stop = vi.spyOn(window, "removeEventListener");
    const session = open();
    add(session, "a.md");
    expect(listen).toHaveBeenCalledWith("beforeunload", expect.any(Function));
    useChapterStore.setState({ activeChapterId: "c2" });
    expect(session.ended()).toBe(true);
    expect(stop).toHaveBeenCalledWith("beforeunload", expect.any(Function));
    expect(session.batch.getState().items).toEqual([]);
    // How many it dropped, never which.
    expect(errorToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        line: "Backwork upload stopped. 1 file didn't upload.",
      }),
    );
  });

  it("asks before the tab closes while files are being removed", async () => {
    const listen = vi.spyOn(window, "addEventListener");
    const stop = vi.spyOn(window, "removeEventListener");
    const { batch } = open();
    batch.adopt([
      {
        id: "d1",
        storage_path: "chapters/c1/backwork/d1/a.pdf",
        is_redacted: false,
        created_at: "2027-01-01T00:00:00Z",
        draft_fields: {},
      },
    ]);
    const leaving = ["beforeunload", expect.any(Function)];
    expect(listen).not.toHaveBeenCalledWith(...leaving);
    batch.remove("draft-d1");
    expect(listen).toHaveBeenCalledWith(...leaving);
    // Nothing of theirs is lost by switching, so that doesn't ask.
    expect(backworkDropNotice("switch")).toBeNull();
    await vi.waitFor(() => expect(stop).toHaveBeenCalledWith(...leaving));
    expect(post).toHaveBeenCalledWith(
      "/v1/backwork/drafts/delete",
      expect.objectContaining({ body: { ids: ["d1"] } }),
    );
  });

  it("ends with nothing lost without a word", () => {
    open();
    useChapterStore.setState({ activeChapterId: "c2" });
    expect(errorToast).not.toHaveBeenCalled();
  });

  it("ends another account's, and keeps the new one's", () => {
    const mine = open();
    add(mine, "a.md");
    const theirs = open("u2");
    expect(mine.ended()).toBe(true);
    expect(theirs.batch.getState().items).toEqual([]);
    endBackworkSessions({ except: "u2" });
    expect(theirs.ended()).toBe(false);
  });

  it("sends nothing once another account is signed in", async () => {
    auth.userId = "u2";
    const session = open();
    add(session, "a.md");
    await vi.waitFor(() =>
      expect(session.batch.getState().items[0]!.stage).toBe("failed"),
    );
    expect(post).not.toHaveBeenCalled();
  });

  it("says a failure in a toast while the page is closed, and takes it down as it opens", async () => {
    errorToast.mockReturnValue(7);
    const session = open();
    session.setOnScreen(true);
    add(session, "a.md");
    await vi.waitFor(() =>
      expect(session.batch.getState().items[0]!.stage).toBe("failed"),
    );
    expect(errorToast).not.toHaveBeenCalled();
    session.setOnScreen(false);
    add(session, "b.md");
    await vi.waitFor(() =>
      expect(errorToast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          line: "A backwork file didn't upload",
          lasting: true,
        }),
      ),
    );
    session.setOnScreen(true);
    expect(dismissToast).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("says what a switch, a sign-out or a deletion would drop", () => {
    expect(backworkDropNotice("switch")).toBeNull();
    const session = open();
    add(session, "a.md");
    expect(backworkDropNotice("sign-out")).toBe(
      "1 backwork file isn't uploaded yet. Signing out drops it.",
    );
    add(session, "b.md");
    expect(backworkDropNotice("switch")).toBe(
      "2 backwork files aren't uploaded yet. Switching chapters drops them.",
    );
    expect(backworkDropNotice("delete-account")).toContain(
      "Deleting your account drops them.",
    );
  });
});
