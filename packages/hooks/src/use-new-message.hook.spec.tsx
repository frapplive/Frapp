import { StrictMode } from "react";
import { act, renderHook } from "@testing-library/react";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
  takeFirstMessage,
} from "@repo/chat-core/first-message";
import { NEW_MESSAGE_WORDS } from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { newGroupFailedBody } from "./dm-search";
import { failureLine } from "./error-copy";
import { useNewMessage, useNewMessageDraftKept } from "./use-new-message";

/**
 * New message, as both apps hold it: who it is to, starting it once, and
 * the draft a close keeps. What a name finds is `dm-search.spec.ts`'s; what
 * each app draws is its own spec.
 */
const NAMES: Record<string, string> = {
  me: "Elias Brandt",
  sam: "Sam Whitlock",
  devin: "Devin Okafor",
  ravi: "Ravi Shah",
};
const page = vi.hoisted(() => ({
  viewerId: "me" as string | null,
  members: ["me", "sam", "devin", "ravi"] as string[] | undefined,
  blocked: new Set<string>(),
  blockStatus: "ready" as "ready" | "pending" | "unavailable",
  startDm: vi.fn(),
  startGroup: vi.fn(),
  dmOptions: vi.fn(),
}));
vi.mock("./use-user", () => ({ useViewerUserId: () => page.viewerId }));
vi.mock("./use-frapp-client", () => ({ useActiveChapterId: () => "chapter" }));
vi.mock("./use-members", async () => {
  const { useMemo } = await import("react");
  return {
    useChapterRoster: () => ({
      data: useMemo(
        () =>
          page.members?.map((user_id) => ({
            user_id,
            display_name: NAMES[user_id],
          })),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [page.members],
      ),
      isError: false,
      isFetching: false,
      fetchStatus: "idle",
      refetch: vi.fn(),
    }),
    useMemberDisplayNames: () => ({
      byId: NAMES,
      avatarFor: () => null,
      avatarTintFor: () => null,
    }),
  };
});
vi.mock("./use-chat-safety", () => ({
  useBlockedUserIds: () => ({
    ids: page.blocked,
    status: page.blockStatus,
    isRetrying: false,
    isPaused: false,
    retry: vi.fn(),
  }),
}));
vi.mock("./use-chat", () => ({
  useGetOrCreateDm: (options: unknown) => {
    page.dmOptions(options);
    return { mutateAsync: page.startDm };
  },
  useCreateGroupDm: () => ({ mutateAsync: page.startGroup }),
}));

const dm = (id: string, ...others: string[]) => ({
  id,
  name: "",
  type: others.length > 1 ? "GROUP_DM" : "DM",
  member_ids: ["me", ...others],
});
const openConversation = vi.fn();
const failed = vi.fn();

function start({
  conversations = [dm("dm-sam", "sam")],
  owner = "me" as string | null,
} = {}) {
  return renderHook(
    ({ draftOwner }) =>
      useNewMessage({
        conversations,
        draftOwner,
        openConversation,
        failed,
      }),
    { initialProps: { draftOwner: owner } },
  );
}
const kept = (owner: string | null = "me") =>
  readNewMessageDraft(owner, "chapter");

beforeEach(() => {
  page.viewerId = "me";
  page.members = ["me", "sam", "devin", "ravi"];
  page.blocked = new Set();
  page.blockStatus = "ready";
  page.startDm.mockReset().mockResolvedValue({ id: "dm-new" });
  page.startGroup.mockReset().mockResolvedValue({ id: "group-new" });
  openConversation.mockReset();
  failed.mockReset();
  for (const owner of ["me", "sam", null])
    keepNewMessageDraft(owner, "chapter", { to: [], text: "" });
  for (const id of ["dm-new", "group-new", "dm-sam"]) takeFirstMessage(id);
});

describe("who a new message is to", () => {
  it("takes each person once, and empties the name typed for them", () => {
    const { result } = start();
    act(() => result.current.setQuery("dev"));
    expect(result.current.searching).toBe(true);
    act(() => result.current.pick("devin"));
    act(() => result.current.pick("devin"));
    expect(result.current.picked).toEqual(["devin"]);
    expect(result.current.query).toBe("");
    expect(result.current.searching).toBe(false);
  });

  it("lets go of one person, or the last", () => {
    const { result } = start();
    for (const id of ["sam", "devin", "ravi"])
      act(() => result.current.pick(id));
    act(() => result.current.remove("sam"));
    expect(result.current.picked).toEqual(["devin", "ravi"]);
    act(() => result.current.removeLast());
    expect(result.current.picked).toEqual(["devin"]);
  });

  it("is named by the one person, or by all of them", () => {
    const { result } = start();
    act(() => result.current.pick("sam"));
    expect(result.current.toNames).toBe("Sam Whitlock");
    act(() => result.current.pick("devin"));
    expect(result.current.toNames).toContain("Sam");
    expect(result.current.toNames).toContain("Devin");
  });

  it("names one person whose name hasn't loaded as a member, not a group", () => {
    page.members = ["me", "nameless"];
    const { result } = start({ conversations: [] });
    act(() => result.current.pick("nameless"));
    expect(result.current.toNames).toBe(result.current.nameOf("nameless"));
  });

  it("offers at most three conversations you have", () => {
    const { result } = start({
      conversations: [
        dm("dm-sam", "sam"),
        dm("a", "sam", "devin"),
        dm("b", "sam", "ravi"),
        dm("c", "sam", "devin", "ravi"),
      ],
    });
    act(() => result.current.setQuery("sam"));
    expect(result.current.conversations).toHaveLength(3);
  });

  it("offers nobody blocked, and nobody at all until the block list is read", () => {
    page.blocked = new Set(["sam"]);
    const people = () => {
      const { result } = start({ conversations: [] });
      return result.current.people.map((member) => member.user_id).sort();
    };
    expect(people()).toEqual(["devin", "ravi"]);
    page.blockStatus = "pending";
    expect(people()).toEqual([]);
  });
});

describe("starting it", () => {
  it("starts nothing with nobody picked", async () => {
    const { result } = start();
    await act(async () => result.current.send("Hi"));
    expect(page.startDm).not.toHaveBeenCalled();
    expect(page.startGroup).not.toHaveBeenCalled();
    expect(openConversation).not.toHaveBeenCalled();
  });

  it("goes into the conversation these people already have", async () => {
    const { result } = start();
    act(() => result.current.pick("sam"));
    await act(async () => result.current.send("Hi"));
    expect(page.startDm).not.toHaveBeenCalled();
    expect(openConversation).toHaveBeenCalledWith("dm-sam");
    expect(takeFirstMessage("dm-sam", "me")?.text).toBe("Hi");
  });

  it("starts one with one person, and a group with several", async () => {
    const one = start({ conversations: [] }).result;
    act(() => one.current.pick("devin"));
    await act(async () => one.current.send("Hi"));
    expect(page.startDm).toHaveBeenCalledWith({ member_id: "devin" });
    // The list's refetch isn't waited for: the conversation opens at once.
    expect(page.dmOptions).toHaveBeenCalledWith({ awaitRefetch: false });
    expect(openConversation).toHaveBeenLastCalledWith("dm-new");

    keepNewMessageDraft("me", "chapter", { to: [], text: "" });
    const several = start({ conversations: [] }).result;
    act(() => several.current.pick("devin"));
    act(() => several.current.pick("ravi"));
    await act(async () => several.current.send("Hi all"));
    expect(page.startGroup).toHaveBeenCalledWith({
      member_ids: ["devin", "ravi"],
    });
    expect(openConversation).toHaveBeenLastCalledWith("group-new");
  });

  it("starts one conversation for two presses in the same moment", async () => {
    const { result } = start({ conversations: [] });
    act(() => result.current.pick("devin"));
    act(() => result.current.pick("ravi"));
    await act(async () => {
      result.current.send("Hi");
      result.current.send("Hi");
    });
    expect(page.startGroup).toHaveBeenCalledTimes(1);
  });

  it("hands its words only to whoever wrote them", async () => {
    const { result } = start();
    act(() => result.current.pick("sam"));
    await act(async () => result.current.send("Hi"));
    expect(takeFirstMessage("dm-sam", "devin")).toBeNull();
  });

  it("keeps the draft until the conversation has the words", async () => {
    const { result } = start();
    act(() => result.current.pick("sam"));
    act(() => result.current.setText("Hi"));
    await act(async () => result.current.send("Hi"));
    expect(kept()).toEqual({ to: ["sam"], text: "Hi" });
    takeFirstMessage("dm-sam", "me")!.sent();
    expect(kept()).toEqual({ to: [], text: "" });
  });

  it.each([
    ["the API refuses", () => Promise.reject({ statusCode: 500 })],
    ["no conversation comes back", () => Promise.resolve({})],
  ])("says so and can be sent again when %s", async (_label, answer) => {
    page.startDm.mockImplementationOnce(answer);
    const { result } = start({ conversations: [] });
    act(() => result.current.pick("devin"));
    act(() => result.current.setText("Hi"));
    await act(async () => result.current.send("Hi"));
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed.mock.calls[0]![0]).not.toBe("");
    expect(result.current.starting).toBe(false);
    expect(result.current.text).toBe("Hi");
    await act(async () => result.current.send("Hi"));
    expect(openConversation).toHaveBeenCalledWith("dm-new");
  });

  it("says one person's failure and a group's each in its own words", async () => {
    const refused = { statusCode: 404, message: "No" };
    const words = NEW_MESSAGE_WORDS.startFailed;
    page.startDm.mockRejectedValueOnce(refused);
    page.startGroup.mockRejectedValueOnce(refused);
    const { result } = start({ conversations: [] });
    act(() => result.current.pick("devin"));
    await act(async () => result.current.send("Hi"));
    expect(failed).toHaveBeenLastCalledWith(failureLine(refused, words));
    act(() => result.current.pick("ravi"));
    await act(async () => result.current.send("Hi"));
    expect(failed).toHaveBeenLastCalledWith(newGroupFailedBody(refused, words));
    expect(failureLine(refused, words)).not.toBe(
      newGroupFailedBody(refused, words),
    );
  });

  it("still opens it where React mounts twice in development", async () => {
    const { result } = renderHook(
      () =>
        useNewMessage({
          conversations: [dm("dm-sam", "sam")],
          draftOwner: "me",
          openConversation,
          failed,
        }),
      { wrapper: StrictMode },
    );
    act(() => result.current.pick("sam"));
    await act(async () => result.current.send("Hi"));
    expect(openConversation).toHaveBeenCalledWith("dm-sam");
  });

  it.each([
    ["starts", (go: (v: unknown) => void) => go({ id: "dm-new" })],
    [
      "fails",
      (_: unknown, no: (v: unknown) => void) => no({ statusCode: 500 }),
    ],
  ])(
    "moves nobody and says nothing when it %s after a close",
    async (_l, answer) => {
      let settle = () => {};
      page.startDm.mockReturnValueOnce(
        new Promise((resolve, reject) => {
          settle = () => answer(resolve, reject);
        }),
      );
      const { result, unmount } = start({ conversations: [] });
      act(() => result.current.pick("devin"));
      act(() => result.current.send("Hi"));
      expect(result.current.starting).toBe(true);
      unmount();
      await act(async () => settle());
      expect(openConversation).not.toHaveBeenCalled();
      expect(failed).not.toHaveBeenCalled();
      expect(takeFirstMessage("dm-new", "me")).toBeNull();
    },
  );
});

describe("what a close keeps", () => {
  it("comes back as it was left", () => {
    const first = start();
    act(() => first.result.current.pick("sam"));
    act(() => first.result.current.setText("Hi"));
    first.unmount();
    const { result } = start();
    expect(result.current.picked).toEqual(["sam"]);
    expect(result.current.text).toBe("Hi");
  });

  it("drops someone who can't be messaged anymore, once that is known", () => {
    keepNewMessageDraft("me", "chapter", { to: ["sam", "devin"], text: "" });
    page.blockStatus = "pending";
    page.blocked = new Set(["sam"]);
    const { result, rerender } = start();
    expect(result.current.picked).toEqual(["sam", "devin"]);
    page.blockStatus = "ready";
    rerender({ draftOwner: "me" });
    expect(result.current.picked).toEqual(["devin"]);
  });

  it("keeps its people while the members are still loading", () => {
    keepNewMessageDraft("me", "chapter", { to: ["sam"], text: "" });
    page.members = undefined;
    const { result, rerender } = start();
    expect(result.current.picked).toEqual(["sam"]);
    page.members = ["me", "sam"];
    rerender({ draftOwner: "me" });
    expect(result.current.picked).toEqual(["sam"]);
  });

  it("comes back once who is signed in is known, unless something was written", () => {
    keepNewMessageDraft("me", "chapter", { to: ["sam"], text: "Hi" });
    const waiting = start({ owner: null });
    expect(waiting.result.current.picked).toEqual([]);
    waiting.rerender({ draftOwner: "me" });
    expect(waiting.result.current.picked).toEqual(["sam"]);
    expect(waiting.result.current.text).toBe("Hi");

    const written = start({ owner: null });
    act(() => written.result.current.setText("Hello"));
    written.rerender({ draftOwner: "me" });
    expect(written.result.current.text).toBe("Hello");
    expect(written.result.current.picked).toEqual([]);

    const picked = start({ owner: null });
    act(() => picked.result.current.pick("devin"));
    picked.rerender({ draftOwner: "me" });
    expect(picked.result.current.picked).toEqual(["devin"]);
  });

  it("is never kept under nobody", () => {
    const { result } = start({ owner: null });
    act(() => result.current.setText("Hi"));
    expect(kept(null).text).toBe("");
  });

  it("is what the pencil says is kept, for its own member and chapter", () => {
    const pencil = (owner: string | null, chapter = "chapter") =>
      renderHook(() => useNewMessageDraftKept(owner, chapter)).result;
    const mine = pencil("me");
    expect(mine.current).toBe(false);
    const { result } = start();
    act(() => result.current.setText("Hi"));
    expect(mine.current).toBe(true);
    expect(pencil("sam").current).toBe(false);
    expect(pencil("me", "other").current).toBe(false);
    act(() => result.current.setText(""));
    expect(mine.current).toBe(false);
  });
});
