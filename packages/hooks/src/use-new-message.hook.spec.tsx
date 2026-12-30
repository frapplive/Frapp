import { StrictMode, type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
  takeFirstMessage,
  writeDraftToOutside,
} from "@repo/chat-core/first-message";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  BETWEEN_WORDS,
  NEW_MESSAGE_WORDS,
  SHARED_ALREADY_ASKED_CODE,
  SHARED_ASK_FIRST_CODE,
  SHARED_CONVERSATIONS_KEY,
} from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { newGroupFailedBody } from "./dm-search";
import { failureLine } from "./error-copy";
import type { OutsidePersonCard, useOutsidePeople } from "./other-chapters";
import {
  directFixture,
  outsidePersonFixture,
  receivedRequestFixture,
  sentRequestFixture,
  sharedListFixture,
} from "./shared-conversation-fixtures";
import type {
  ReceivedRequest,
  SentRequest,
  SharedDirect,
} from "./shared-conversations-cache";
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
  sendRequest: vi.fn(),
  /** What the live card says of them, once it is read. */
  card: undefined as Partial<OutsidePersonCard> | undefined,
  finder: "none" as "coming" | "none" | "open",
  /** A member with no job who can be found, whose finder is `none`. */
  findable: false,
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

vi.mock("./message-requests", () => ({
  useSendRequest: () => ({ mutateAsync: page.sendRequest }),
}));
// The list as it stands in the cache (`share`), never read.
vi.mock("./shared-conversations", async (importActual) => {
  const { useQuery } = await import("@tanstack/react-query");
  return {
    ...(await importActual<typeof import("./shared-conversations")>()),
    useSharedConversations: () =>
      useQuery({ queryKey: SHARED_CONVERSATIONS_KEY, enabled: false }),
  };
});

// Who is found at other chapters is `other-chapters.spec.tsx`'s.
vi.mock("./other-chapters", async (importActual) => ({
  ...(await importActual<typeof import("./other-chapters")>()),
  useStartDirect: () => ({ mutateAsync: page.startDirect }),
  useOutsidePerson: (of: object | null) => ({
    data: of ? page.card : undefined,
  }),
  useOutsidePeople: (
    typed: string,
    { enabled, namesOnly }: { enabled: boolean; namesOnly: boolean },
  ): Elsewhere => {
    page.askedElsewhere(enabled, namesOnly);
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
  useFindsPeople: () => page.findable || page.finder === "open",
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
const openRequest = vi.fn();
const tell = vi.fn();
const failed = vi.fn();
const queries = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queries}>{children}</QueryClientProvider>
);

/** What the member has with others at other chapters. */
const share = ({
  direct = [],
  received = [],
  sent = [],
}: {
  direct?: SharedDirect[];
  received?: ReceivedRequest[];
  sent?: SentRequest[];
}) =>
  queries.setQueryData(
    SHARED_CONVERSATIONS_KEY,
    sharedListFixture([], { direct, requests: { received, sent } }),
  );

/** The same while New message is open, as a live signal brings it. */
const shareLive = (has: Parameters<typeof share>[0]) =>
  act(async () => {
    share(has);
    await new Promise((told) => setTimeout(told));
  });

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
        openRequest,
        tell,
        failed,
      }),
    { initialProps: { draftOwner: owner }, wrapper },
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
  page.findable = false;
  page.elsewhere = {};
  page.askedElsewhere.mockReset();
  page.startDirect.mockReset().mockResolvedValue(directFixture("d-new"));
  page.startDm.mockReset().mockResolvedValue({ id: "dm-new" });
  page.startGroup.mockReset().mockResolvedValue({ id: "group-new" });
  page.sendRequest.mockReset().mockResolvedValue({
    request: sentRequestFixture("q-new"),
    conversation: null,
  });
  page.card = undefined;
  queries.clear();
  openConversation.mockReset();
  openRequest.mockReset();
  tell.mockReset();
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
          openRequest,
          tell,
          failed,
        }),
      {
        wrapper: ({ children }) => (
          <StrictMode>{wrapper({ children })}</StrictMode>
        ),
      },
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
    expect(page.askedElsewhere).toHaveBeenLastCalledWith(false, false);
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
    share({ direct: [kaiRow("d-kai")] });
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
    expect(kept().outside).toEqual(KAI);
    const first = takeFirstMessage("d-new", "me");
    expect(first?.text).toBe("Hi");
    act(() => first?.sent());
    expect(kept()).toEqual({ to: [], text: "" });
  });

  it("goes into the conversation there is, by the person and their chapter", async () => {
    // In this chapter too, and an officer in two others.
    page.members = ["me", "kai"];
    const elsewhere = { ...directFixture("x").chapter, id: "sigma" };
    const sigma = kaiRow("d-sigma", { chapter: elsewhere });
    const conversations = [dm("dm-kai", "kai"), sigma];
    share({ direct: [sigma] });
    const other = start({ conversations }).result;
    act(() => other.current.pickOutside(KAI));
    expect(other.current.conversations).toEqual([]);
    await act(async () => other.current.send("Hi"));
    expect(page.startDirect).toHaveBeenCalledOnce();

    share({ direct: [sigma, kaiRow("d-kai")] });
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
    // Two letters look for no start of a name, by name alone.
    page.elsewhere = { asked: false };
    act(() => result.current.setQuery("zz"));
    expect(result.current.noMatch).toBe("No one in your chapter matches “zz”.");
  });
});

describe("someone who can only be asked", () => {
  const LEE = outsidePersonFixture({
    user_id: "lee",
    name: "Lee Park",
    title: "Treasurer",
    reach: "request",
  });
  const to = (person = LEE, words = "Can we borrow your grill?") => {
    act(() => writeDraftToOutside("me", "chapter", person));
    const view = start();
    act(() => view.result.current.setText(words));
    return view;
  };
  const send = (view: ReturnType<typeof start>) =>
    act(async () => view.result.current.send(view.result.current.text));
  /** As the list names them. */
  const LEE_THERE = {
    user_id: LEE.user_id,
    name: LEE.name,
    avatar_url: null,
    title: LEE.title,
  };
  /** The two have written to each other. */
  const withLee = (over: Partial<SharedDirect> = {}) =>
    directFixture("d-lee", { person: LEE_THERE, request_id: "q-0", ...over });
  /** More than a request may say. */
  const LONG = "a".repeat(501);
  /** Their words start a conversation, or go in theirs, and are never asked. */
  const writes = async (view: ReturnType<typeof start>) => {
    expect(view.result.current).toMatchObject({
      asRequest: false,
      needs: null,
    });
    await send(view);
    expect(page.startDirect).toHaveBeenCalledWith({
      user_id: "lee",
      chapter_id: "delta",
    });
    expect(page.sendRequest).not.toHaveBeenCalled();
  };
  const sentAs = () =>
    page.sendRequest.mock.calls.map(
      ([body]) => (body as { client_message_id: string }).client_message_id,
    );

  beforeEach(() => {
    page.finder = "open";
    for (const id of ["d-lee", "d-new"]) takeFirstMessage(id);
  });

  it("is told so with the pick, and asked with the words in the request", async () => {
    keepNewMessageDraft("me", "chapter", { to: ["sam"], text: "Dues" });
    const view = to(LEE, "  Can we borrow your grill? ");
    expect(view.result.current.asRequest).toBe(true);
    await send(view);
    expect(page.sendRequest).toHaveBeenCalledWith({
      user_id: "lee",
      chapter_id: "delta",
      content: "Can we borrow your grill?",
      client_message_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(page.startDirect).not.toHaveBeenCalled();
    expect(openRequest).toHaveBeenCalledExactlyOnceWith("q-new");
    expect(openConversation).not.toHaveBeenCalled();
    // The words have gone, so what was put aside for them is the draft again,
    // while what is drawn still says what was sent.
    expect(kept()).toEqual({ to: ["sam"], text: "Dues" });
    expect(view.result.current).toMatchObject({
      toNames: "Lee Park",
      starting: true,
    });
  });

  it("is found by name and asked by a member with no job", async () => {
    page.finder = "none";
    page.findable = true;
    const kim = outsidePersonFixture({
      user_id: "kim",
      name: "Kim Soto",
      title: null,
      reach: "request",
    });
    page.elsewhere = { people: [kim] };
    const view = start();
    expect(view.result.current.chaptersRow).toBeNull();
    act(() => view.result.current.setQuery("kim"));
    expect(page.askedElsewhere).toHaveBeenLastCalledWith(true, true);
    expect(view.result.current.outsidePeople).toEqual([
      { key: "kim:delta", person: kim, line: "Delta Nu Rho" },
    ]);
    act(() => view.result.current.pickOutside(kim));
    expect(view.result.current.asRequest).toBe(true);
    act(() => view.result.current.setText("Is your chapter going?"));
    await send(view);
    expect(page.sendRequest).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: "kim", chapter_id: "delta" }),
    );
    expect(openRequest).toHaveBeenCalledExactlyOnceWith("q-new");
  });

  it("holds what is longer than a request may be, and nothing to anyone else", () => {
    const view = to(LEE, "a".repeat(500));
    expect(view.result.current.needs).toBeNull();
    act(() => view.result.current.setText("a".repeat(501)));
    expect(view.result.current.needs).toBe(BETWEEN_WORDS.requestTooLong);
    act(() => view.result.current.removeLast());
    act(() => writeDraftToOutside("me", "chapter", KAI));
    act(() => view.result.current.setText("a".repeat(501)));
    expect(view.result.current).toMatchObject({
      asRequest: false,
      needs: null,
    });
    act(() => view.result.current.removeLast());
    expect(view.result.current.needs).toBe(NEW_MESSAGE_WORDS.needsSomeone);
  });

  it("is the same request again after an answer that was lost, and another for other words", async () => {
    page.sendRequest.mockRejectedValue({ statusCode: 500 });
    const view = to();
    await send(view);
    expect(failed).toHaveBeenLastCalledWith(
      `${BETWEEN_WORDS.requestSendFailed}.`,
    );
    expect(view.result.current).toMatchObject({
      text: "Can we borrow your grill?",
      starting: false,
    });
    await send(view);
    act(() => view.result.current.setText("Can we borrow your tent?"));
    await send(view);
    const [first, again, other] = sentAs();
    expect(again).toBe(first);
    expect(other).not.toBe(first);
  });

  it("goes once for two presses in the same moment", async () => {
    const view = to();
    await act(async () => {
      view.result.current.send("Hi");
      view.result.current.send("Hi");
    });
    expect(page.sendRequest).toHaveBeenCalledOnce();
  });

  it("lets the draft go once it was sent, though New message has closed", async () => {
    let answer = () => {};
    page.sendRequest.mockReturnValue(
      new Promise((resolve) => {
        answer = () =>
          resolve({ request: sentRequestFixture("q-new"), conversation: null });
      }),
    );
    const view = to();
    act(() => view.result.current.send(view.result.current.text));
    view.unmount();
    await act(async () => answer());
    expect(kept()).toEqual({ to: [], text: "" });
    expect(openRequest).not.toHaveBeenCalled();
  });

  it("keeps what was written since to someone else, though New message has closed", async () => {
    let answer = () => {};
    page.sendRequest.mockReturnValue(
      new Promise((resolve) => {
        answer = () =>
          resolve({ request: sentRequestFixture("q-new"), conversation: null });
      }),
    );
    const view = to();
    act(() => view.result.current.send(view.result.current.text));
    view.unmount();
    keepNewMessageDraft("me", "chapter", { to: ["sam"], text: "Dues" });
    await act(async () => answer());
    expect(kept()).toEqual({ to: ["sam"], text: "Dues" });
  });

  it("writes in the conversation there turned out to be, with the same id", async () => {
    page.sendRequest.mockResolvedValue({
      request: null,
      conversation: directFixture("d-lee"),
    });
    const view = to();
    await send(view);
    expect(openConversation).toHaveBeenCalledWith("d-lee");
    expect(openRequest).not.toHaveBeenCalled();
    const first = takeFirstMessage("d-lee", "me");
    expect(first).toMatchObject({
      text: "Can we borrow your grill?",
      clientMessageId: sentAs()[0],
    });
    act(() => first?.sent());
    expect(kept()).toEqual({ to: [], text: "" });
  });

  it.each([
    [
      "a request",
      () => {
        page.sendRequest.mockResolvedValue({
          request: null,
          conversation: directFixture("d-lee"),
        });
        return LEE;
      },
    ],
    [
      "a start that accepted what they asked",
      () => {
        page.startDirect.mockResolvedValue({
          ...directFixture("d-lee"),
          accepted: true,
        });
        return { ...LEE, reach: "open" as const };
      },
    ],
  ])(
    "owes the words to the conversation %s made, though New message has closed",
    async (_, given) => {
      const view = to(given());
      act(() => view.result.current.send(view.result.current.text));
      view.unmount();
      await act(async () => undefined);
      expect(openConversation).not.toHaveBeenCalled();
      // Still the draft until that conversation has them.
      expect(kept().text).toBe("Can we borrow your grill?");
      const first = takeFirstMessage("d-lee", "me");
      expect(first?.text).toBe("Can we borrow your grill?");
      act(() => first?.sent());
      expect(kept()).toEqual({ to: [], text: "" });
    },
  );

  it("is learned from a start that was refused, and waits for another press", async () => {
    page.startDirect.mockRejectedValue({
      statusCode: 403,
      code: SHARED_ASK_FIRST_CODE,
      message: "Update Frapp to write to them.",
    });
    const view = to({ ...LEE, reach: "open" });
    expect(view.result.current.asRequest).toBe(false);
    await send(view);
    expect(failed).toHaveBeenLastCalledWith(BETWEEN_WORDS.goesAsRequest);
    expect(page.sendRequest).not.toHaveBeenCalled();
    expect(view.result.current).toMatchObject({
      asRequest: true,
      starting: false,
      text: "Can we borrow your grill?",
    });
    await send(view);
    expect(openRequest).toHaveBeenCalledWith("q-new");
  });

  it("goes by how they are reached now, not when the draft was written", () => {
    page.card = { reach: "open" };
    expect(to().result.current.asRequest).toBe(false);
    page.card = { reach: "request" };
    expect(to({ ...LEE, reach: "open" }).result.current.asRequest).toBe(true);
  });

  it("opens the request sent from another device, and keeps the words", async () => {
    page.sendRequest.mockImplementation(async () => {
      share({ sent: [sentRequestFixture("q-old", { person: LEE_THERE })] });
      throw {
        statusCode: 409,
        code: SHARED_ALREADY_ASKED_CODE,
        message: BETWEEN_WORDS.alreadyAsked,
      };
    });
    const view = to();
    await send(view);
    expect(failed).toHaveBeenCalledWith(BETWEEN_WORDS.alreadyAsked);
    expect(openRequest).toHaveBeenCalledWith("q-old");
    expect(kept().text).toBe("Can we borrow your grill?");
  });

  it("never goes in To twice: the request there is opens, or it is said", () => {
    share({ received: [receivedRequestFixture("q-theirs")] });
    const { result } = start();
    act(() => result.current.pickOutside(KAI));
    expect(openRequest).toHaveBeenLastCalledWith("q-theirs");
    act(() => result.current.pickOutside({ ...LEE, reach: "sent" }));
    expect(tell).toHaveBeenCalledWith(BETWEEN_WORDS.alreadyAsked);
    expect(result.current.toSomeone).toBe(false);
    expect(kept().outside).toBeUndefined();
  });

  it("is written to, not asked, once they asked first", async () => {
    // Picked before their request came, which their card doesn't know of yet.
    page.card = { reach: "request" };
    const view = to(LEE, LONG);
    expect(view.result.current.needs).toBe(BETWEEN_WORDS.requestTooLong);
    await shareLive({
      received: [receivedRequestFixture("q", { person: LEE_THERE })],
    });
    await writes(view);
  });

  it("is written to when the API is from before requests", async () => {
    await writes(to({ ...LEE, reach: undefined } as never, LONG));
  });

  it.each([
    [
      "in the list",
      () => share({ direct: [withLee({ hidden: true })] }),
      { reach: "request" },
    ],
    [
      "known to their card alone",
      () => share({}),
      { reach: "request", channel_id: "d-lee" },
    ],
  ] as const)(
    "is written to where the two have a conversation that isn't listed, %s",
    async (_, given, card) => {
      given();
      page.card = card;
      await writes(to(LEE, LONG));
    },
  );

  it("is judged by a hidden conversation as they are picked too", () => {
    share({ direct: [withLee({ hidden: true })] });
    const { result } = start();
    act(() => result.current.pickOutside({ ...LEE, reach: "sent" }));
    expect(tell).not.toHaveBeenCalled();
    expect(result.current.toNames).toBe("Lee Park");
  });

  it("gets the words once when a request whose answer was lost was accepted", async () => {
    page.sendRequest.mockRejectedValue({ statusCode: 500 });
    const row = {
      ...withLee(),
      name: "Lee Park",
      member_ids: ["lee"],
      display_order: 0,
    };
    act(() => writeDraftToOutside("me", "chapter", LEE));
    const view = start({ conversations: [row] });
    act(() => view.result.current.setText("Can we borrow your grill?"));
    await send(view);
    await shareLive({ direct: [row] });
    await send(view);
    expect(openConversation).toHaveBeenCalledWith("d-lee");
    expect(takeFirstMessage("d-lee", "me")?.clientMessageId).toBe(sentAs()[0]);
    expect(sentAs()).toHaveLength(1);
  });

  it("gets them once from a start that answers after New message closed", async () => {
    page.sendRequest.mockRejectedValue({ statusCode: 500 });
    page.startDirect.mockResolvedValue({
      ...directFixture("d-lee"),
      accepted: true,
    });
    const view = to();
    await send(view);
    await shareLive({
      received: [receivedRequestFixture("q", { person: LEE_THERE })],
    });
    act(() => view.result.current.send(view.result.current.text));
    view.unmount();
    await act(async () => undefined);
    expect(takeFirstMessage("d-lee", "me")?.clientMessageId).toBe(sentAs()[0]);
  });
});
