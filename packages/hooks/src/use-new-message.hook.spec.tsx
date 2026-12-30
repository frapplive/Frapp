import { StrictMode } from "react";
import { act, renderHook } from "@testing-library/react";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
  takeFirstMessage,
  writeDraftToOutside,
} from "@repo/chat-core/first-message";
import { NEW_MESSAGE_WORDS } from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { newGroupFailedBody } from "./dm-search";
import { failureLine } from "./error-copy";
import type { useOutsidePeople } from "./other-chapters";
import {
  directFixture,
  outsidePersonFixture,
} from "./shared-conversation-fixtures";
import type { SharedDirect } from "./shared-conversations-cache";
import { useNewMessage, useNewMessageDraftKept } from "./use-new-message";

type Elsewhere = ReturnType<typeof useOutsidePeople>;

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
  startDirect: vi.fn(),
  finder: "none" as "coming" | "none" | "open",
  council: false,
  elsewhere: {} as Partial<Elsewhere>,
  askedElsewhere: vi.fn(),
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
vi.mock("./tenant-kind", async (importActual) => ({
  ...(await importActual<typeof import("./tenant-kind")>()),
  useIsCouncil: () => page.council,
}));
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

// Who is found at other chapters is `other-chapters.spec.tsx`'s.
vi.mock("./other-chapters", async (importActual) => ({
  ...(await importActual<typeof import("./other-chapters")>()),
  useStartDirect: () => ({ mutateAsync: page.startDirect }),
  useOutsidePeople: (
    typed: string,
    { enabled }: { enabled: boolean },
  ): Elsewhere => {
    page.askedElsewhere(enabled);
    const asked = enabled && typed.trim().length > 1;
    return {
      people: [],
      asked,
      coming: false,
      failed: false,
      error: null,
      retry: () => undefined,
      retrying: false,
      ...(asked ? page.elsewhere : {}),
    };
  },
}));
vi.mock("./other-chapters-view", async (importActual) => ({
  ...(await importActual<typeof import("./other-chapters-view")>()),
  useFinderState: () => page.finder,
  useOtherChaptersRow: () =>
    page.finder === "open"
      ? { title: "Other chapters", line: null, chapters: [], coming: false }
      : null,
}));

const KAI = outsidePersonFixture();
const kaiRow = (id: string, over: Partial<SharedDirect> = {}) => ({
  ...directFixture(id, over),
  name: "Kai Reyes",
  member_ids: ["kai"],
  display_order: 0,
});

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
  owner = "me",
}: {
  conversations?: ReturnType<typeof dm>[];
  owner?: string | null;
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
  page.finder = "none";
  page.elsewhere = {};
  page.askedElsewhere.mockReset();
  page.startDirect.mockReset().mockResolvedValue(directFixture("d-new"));
  page.startDm.mockReset().mockResolvedValue({ id: "dm-new" });
  page.startGroup.mockReset().mockResolvedValue({ id: "group-new" });
  openConversation.mockReset();
  failed.mockReset();
  for (const owner of ["me", "sam", null])
    keepNewMessageDraft(owner, "chapter", { to: [], text: "" });
  for (const id of ["dm-new", "group-new", "dm-sam", "d-new", "d-kai"])
    takeFirstMessage(id);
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

describe("someone at another chapter", () => {
  beforeEach(() => {
    page.finder = "open";
  });

  it("is offered beside the chapter's people, while To is empty", () => {
    page.elsewhere = { people: [KAI] };
    const { result } = start();
    expect(result.current.chaptersRow?.title).toBe("Other chapters");
    act(() => result.current.setQuery("kai"));
    expect(result.current.chaptersRow).toBeNull();
    expect(result.current.outsidePeople).toEqual([
      { key: "kai:delta", person: KAI, line: "President, Delta Nu Rho" },
    ]);
    act(() => result.current.pick("sam"));
    expect(page.askedElsewhere).toHaveBeenLastCalledWith(false);
    act(() => result.current.setQuery("kai"));
    expect(result.current.outsidePeople).toEqual([]);
  });

  it("holds the people until it is known whether the row stands over them, once", () => {
    page.finder = "coming";
    const { result, rerender } = start();
    expect(result.current).toMatchObject({ loading: true, people: [] });
    page.finder = "open";
    rerender({ draftOwner: "me" });
    expect(result.current.loading).toBe(false);
    expect(result.current.chaptersRow).not.toBeNull();
    expect(result.current.people).not.toEqual([]);
    page.finder = "coming";
    rerender({ draftOwner: "me" });
    expect(result.current.people).not.toEqual([]);
  });

  it("is listed once when there is a conversation with them", () => {
    page.elsewhere = {
      people: [KAI, { ...KAI, chapter: { ...KAI.chapter, id: "sigma" } }],
    };
    const { result } = start({ conversations: [kaiRow("d-kai")] });
    act(() => result.current.setQuery("kai"));
    expect(result.current.conversations.map(({ id }) => id)).toEqual(["d-kai"]);
    expect(result.current.outsidePeople.map(({ key }) => key)).toEqual([
      "kai:sigma",
    ]);
  });

  it("is written to alone, and keeps the words", () => {
    const { result } = start();
    act(() => result.current.setText("Rides at six?"));
    // From the screen that stands over this one, on the phone.
    act(() => writeDraftToOutside("me", "chapter", KAI));
    expect(result.current.picked).toEqual([]);
    expect(result.current.chips).toEqual([
      expect.objectContaining({
        key: "kai:delta",
        name: "Kai Reyes",
      }),
    ]);
    expect(result.current.chips[0]?.face.chapter).toBeUndefined();
    expect(result.current).toMatchObject({
      text: "Rides at six?",
      toNames: "Kai Reyes",
      toSomeone: true,
      alone: true,
    });
    act(() => result.current.setQuery("dev"));
    expect(result.current.people).toEqual([]);
    expect(result.current.noMatch).toBeNull();

    act(() => result.current.removeLast());
    expect(result.current).toMatchObject({
      text: "Rides at six?",
      toSomeone: false,
      alone: false,
    });
    expect(result.current.people).not.toEqual([]);
  });

  it("never gets words meant for someone else, which come back when they leave To", () => {
    const { result } = start();
    act(() => result.current.pick("sam"));
    act(() => result.current.setText("Dues are late"));
    act(() => writeDraftToOutside("me", "chapter", KAI));
    expect(result.current).toMatchObject({ text: "", toNames: "Kai Reyes" });
    act(() => result.current.chips[0]!.remove());
    expect(result.current).toMatchObject({
      text: "Dues are late",
      picked: ["sam"],
      alone: false,
    });
    expect(kept()).toEqual({ to: ["sam"], text: "Dues are late" });
  });

  it("leaves what was meant for someone else as the draft once their words have gone", async () => {
    keepNewMessageDraft("me", "chapter", { to: ["sam"], text: "Dues" });
    writeDraftToOutside("me", "chapter", KAI);
    const { result } = start();
    act(() => result.current.setText("Hi"));
    await act(async () => result.current.send("Hi"));
    act(() => takeFirstMessage("d-new", "me")?.sent());
    expect(kept()).toEqual({ to: ["sam"], text: "Dues" });
  });

  it("keeps what was meant for someone else when they leave To as it is being sent", async () => {
    keepNewMessageDraft("me", "chapter", { to: ["sam"], text: "Dues" });
    writeDraftToOutside("me", "chapter", KAI);
    const { result } = start();
    await act(async () => {
      result.current.send("Hi");
      result.current.chips[0]!.remove();
    });
    act(() => takeFirstMessage("d-new", "me")?.sent());
    expect(kept()).toEqual({ to: ["sam"], text: "Dues" });
  });

  it("isn't held up by the chapter's own people", () => {
    page.members = undefined;
    page.blockStatus = "unavailable";
    const { result } = start();
    expect(result.current.note).not.toBeNull();
    act(() => writeDraftToOutside("me", "chapter", KAI));
    expect(result.current).toMatchObject({
      loading: false,
      note: null,
      full: false,
      noMatch: null,
    });
  });

  it("stands under Other chapters, and under Chapters for a council", () => {
    expect(start().result.current.outsideTitle).toBe("Other chapters");
    page.council = true;
    expect(start().result.current.outsideTitle).toBe("Chapters");
  });

  it("comes back with the draft, and is never pruned with the roster", () => {
    writeDraftToOutside("me", "chapter", KAI);
    page.members = ["me"];
    const { result, rerender } = start();
    rerender({ draftOwner: "me" });
    expect(result.current.toNames).toBe("Kai Reyes");
    expect(kept().outside).toBe(KAI);
  });

  it("is started for the chapter they were found in, and the draft goes with the words", async () => {
    const { result } = start();
    act(() => result.current.pickOutside(KAI));
    await act(async () => result.current.send("Hi"));
    expect(page.startDirect).toHaveBeenCalledWith({
      user_id: "kai",
      chapter_id: "delta",
    });
    expect(openConversation).toHaveBeenCalledWith("d-new");
    expect(kept().outside).toBe(KAI);
    const first = takeFirstMessage("d-new", "me");
    expect(first?.text).toBe("Hi");
    act(() => first?.sent());
    expect(kept()).toEqual({ to: [], text: "" });
  });

  it("goes into the conversation there is, by the person and their chapter", async () => {
    // In this chapter too, and an officer in two others.
    page.members = ["me", "kai"];
    const elsewhere = { ...directFixture("x").chapter, id: "sigma" };
    const conversations = [
      dm("dm-kai", "kai"),
      kaiRow("d-sigma", { chapter: elsewhere }),
    ];
    const other = start({ conversations }).result;
    act(() => other.current.pickOutside(KAI));
    expect(other.current.conversations).toEqual([]);
    await act(async () => other.current.send("Hi"));
    expect(page.startDirect).toHaveBeenCalledOnce();

    const { result } = start({
      conversations: [...conversations, kaiRow("d-kai")],
    });
    act(() => result.current.pickOutside(KAI));
    expect(result.current.conversations.map(({ id }) => id)).toEqual(["d-kai"]);
    await act(async () => result.current.send("Hi"));
    expect(page.startDirect).toHaveBeenCalledOnce();
    expect(openConversation).toHaveBeenLastCalledWith("d-kai");

    // And picked as a member here, it is the chapter's own.
    const here = start({ conversations }).result;
    act(() => here.current.removeLast());
    act(() => here.current.pick("kai"));
    await act(async () => here.current.send("Hi"));
    expect(openConversation).toHaveBeenLastCalledWith("dm-kai");
  });

  it("says the API's own sentence when it refuses, and keeps the words", async () => {
    page.startDirect.mockRejectedValue({
      statusCode: 403,
      code: "chat.shared_too_new",
      message:
        "You can start conversations with other chapters a day after you join.",
    });
    const { result } = start();
    act(() => result.current.setText("Hi"));
    act(() => result.current.pickOutside(KAI));
    await act(async () => result.current.send("Hi"));
    expect(failed).toHaveBeenLastCalledWith(
      "You can start conversations with other chapters a day after you join.",
    );
    expect(result.current).toMatchObject({ text: "Hi", starting: false });

    page.startDirect.mockRejectedValue({ statusCode: 404 });
    await act(async () => result.current.send("Hi"));
    expect(failed).toHaveBeenLastCalledWith("They can't be found.");
  });

  it("says nobody matches only once both have answered, and for who was asked", () => {
    const { result } = start({ conversations: [] });
    page.elsewhere = { coming: true };
    act(() => result.current.setQuery("sam"));
    // Nor is a count said that the other chapters can still change.
    expect(result.current.heard).toBe("");
    act(() => result.current.setQuery("zzz"));
    expect(result.current.noMatch).toBeNull();
    page.elsewhere = {};
    act(() => result.current.setQuery("zzzz"));
    expect(result.current.noMatch).toBe("No one matches “zzzz”.");
    expect(result.current.heard).toBe(result.current.noMatch);
    expect(result.current.outsideFailed).toBeNull();
    const retry = vi.fn();
    page.elsewhere = { failed: true, retry };
    act(() => result.current.setQuery("zzz"));
    expect(result.current.outsideFailed?.title).toBe(
      "Couldn't search other chapters",
    );
    result.current.outsideFailed?.retry();
    expect(retry).toHaveBeenCalledOnce();
    expect(result.current.noMatch).toBe(
      "No one in your chapter matches “zzz”.",
    );
  });
});
