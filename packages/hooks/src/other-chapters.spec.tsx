import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
} from "@repo/chat-core/first-message";
import {
  BETWEEN_WORDS,
  NEW_MESSAGE_WORDS,
  SHARED_ASK_FIRST_CODE,
  SHARED_CONVERSATIONS_KEY,
  SHARED_NOT_FOUND_REFUSAL,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import { outsideReportWords } from "./moderation-forms";
import {
  groupProblem,
  OTHER_CHAPTERS_KEY,
  outsideProblem,
  useAskWhoCantGroup,
  useGroupPeople,
  useMessageAll,
  useOutsidePeople,
  useStartDirect,
  useStartGroup,
  useWriteToOutside,
  type OtherChapter,
  type OtherChapters,
  type OutsidePerson,
  type OutsidePersonCard,
  type OutsidePersonOf,
} from "./other-chapters";
import {
  useFinderState,
  useFindsPeople,
  useOtherChapterPage,
  useOtherChaptersList,
  useOtherChaptersRow,
  useOutsideCard,
} from "./other-chapters-view";
import {
  directFixture,
  outsidePersonFixture,
  receivedRequestFixture,
  sentRequestFixture,
  sharedGroupFixture,
  sharedListFixture,
  sharedPersonFixture,
} from "./shared-conversation-fixtures";
import type { SharedConversations } from "./shared-conversations-cache";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { useReportOutside } from "./use-chat-safety";
import { useReopenConversation } from "./use-reopen-conversation";

vi.mock("./use-debounced-value", () => ({
  useDebouncedValue: <T,>(value: T) => value,
}));

/** People at other chapters: finding them, their card, and starting (between-chapters.md). */

const KAI = outsidePersonFixture();
const chapterOf = (id: string, name: string, kind = "chapter") => ({
  id,
  name,
  kind: kind as "chapter" | "council",
  mark_text: null,
  color: "#6C2D7E",
  school: { name: "Westfield University" },
});
const CHAPTERS: OtherChapters = {
  state: "open",
  chapters: [
    chapterOf("delta", "Delta Nu Rho"),
    chapterOf("theta", "Alpha Theta Rho"),
    chapterOf("ifc", "Westfield IFC", "council"),
  ],
};
const CARD: OutsidePersonCard = {
  ...KAI,
  class_year: 2027,
  bio: null,
  channel_id: null,
  blocked: false,
};

type Answer = { data?: unknown; status?: number; error?: unknown };
const api = {
  finder: "open" as SharedConversations["finder"],
  /** What the list answers over the fixture, `undefined` for a field it lacks. */
  over: {} as Partial<SharedConversations>,
  direct: [directFixture("d-kai")] as SharedConversations["direct"],
  requests: { received: [], sent: [] } as SharedConversations["requests"],
  around: { data: { people: [], chapters: [] } } as Answer,
  blocks: { data: { people: [] } } as Answer,
  kind: "chapter",
  list: { data: CHAPTERS } as Answer,
  people: { data: { people: [] as OutsidePerson[] } } as Answer,
  chapter: {} as Answer,
  person: { data: CARD } as Answer,
  /** Cards of others than that, by who they are of. */
  cards: {} as Record<string, Answer>,
  start: { data: directFixture("d-kai") } as Answer,
  startGroup: {} as Answer,
  groupPeople: { data: { user_ids: ["sam"] } } as Answer,
  report: { data: { already_reported: false } } as Answer,
};
const initial = { ...api };
const answered = ({ status = 200, error, ...rest }: Answer) => ({
  ...rest,
  ...(status >= 400 ? { error: error ?? { statusCode: status } } : {}),
  response: new Response(null, { status }),
});
const reads: string[] = [];
const POST = vi.fn(async (path: string) =>
  answered(
    path === "/v1/shared-conversations"
      ? api.start
      : path === "/v1/shared-conversations/groups"
        ? api.startGroup
        : api.report,
  ),
);
const client = {
  POST,
  GET: async (path: string, init?: { params?: { path?: OutsidePersonOf } }) => {
    reads.push(path);
    switch (path) {
      case "/v1/other-chapters/group-people":
        return answered(api.groupPeople);
      case "/v1/shared-conversations":
        return answered({
          data: sharedListFixture([], {
            finder: api.finder,
            direct: api.direct,
            requests: api.requests,
            ...api.over,
          }),
        });
      case "/v1/shared-conversations/{id}/people":
        return answered(api.around);
      case "/v1/blocks":
        return answered(api.blocks);
      case "/v1/chapters/current":
        return answered({ data: { id: "chapter-1", kind: api.kind } });
      case "/v1/users/me":
        return answered({ data: { id: "me" } });
      case "/v1/other-chapters":
        return answered(api.list);
      case "/v1/other-chapters/people":
        return answered(api.people);
      case "/v1/other-chapters/{chapterId}":
        return answered(api.chapter);
      case "/v1/other-chapters/{chapterId}/people/{userId}":
        return answered(
          api.cards[init?.params?.path?.userId ?? ""] ?? api.person,
        );
      default:
        return answered({ data: [] });
    }
  },
};

function render<Result, Props>(
  read: (props: Props) => Result,
  initialProps?: Props,
) {
  const queryClient = createTestQueryClient();
  // The list between chapters waits for the chapter's own.
  queryClient.setQueryData(["channels"], []);
  const wrapper = createHookWrapper({
    client,
    queryClient,
    chapterId: "chapter-1",
    userId: "me",
  });
  return { queryClient, ...renderHook(read, { wrapper, initialProps }) };
}

beforeEach(() => {
  Object.assign(api, initial);
  reads.length = 0;
  POST.mockClear();
  keepNewMessageDraft("me", "chapter-1", { to: [], text: "" });
});

describe("the row in New message", () => {
  it("isn't known to be left out until the list it rides on has answered", async () => {
    api.finder = "none";
    const { result } = render(useFinderState);
    expect(result.current).toBe("coming");
    await waitFor(() => expect(result.current).toBe("none"));
  });

  it("is over the school's name, and for a council how many chapters", async () => {
    const { result } = render(useOtherChaptersRow);
    expect(result.current).toBeNull();
    await waitFor(() =>
      expect(result.current).toMatchObject({
        title: "Other chapters",
        line: "Westfield University",
        coming: false,
      }),
    );

    api.kind = "council";
    const council = render(useOtherChaptersRow).result;
    await waitFor(() =>
      expect(council.current).toMatchObject({
        title: "Chapters",
        line: "2 chapters",
      }),
    );
  });

  it("isn't there for who can't, and asks for no marks until Frapp has checked", async () => {
    api.finder = "none";
    const none = render(useOtherChaptersRow).result;
    await waitFor(() => expect(reads).toContain("/v1/shared-conversations"));
    expect(none.current).toBeNull();

    api.finder = "unchecked";
    const unchecked = render(useOtherChaptersRow).result;
    await waitFor(() =>
      expect(unchecked.current).toEqual({
        title: "Other chapters",
        line: null,
        chapters: [],
        coming: false,
      }),
    );
    expect(reads).not.toContain("/v1/other-chapters");
  });

  it("stands as its title alone when the chapters can't be read", async () => {
    api.list = { status: 500 };
    const { result } = render(useOtherChaptersRow);
    await waitFor(() => expect(result.current?.coming).toBe(false));
    expect(result.current).toMatchObject({ line: null, chapters: [] });
  });
});

describe("a member with no job who can be found", () => {
  beforeEach(() => {
    api.finder = "none";
    api.over = { finds_people: true };
  });

  it("finds people, with no row and no read of the chapters", async () => {
    const { result } = render(() => ({
      finds: useFindsPeople(),
      row: useOtherChaptersRow(),
    }));
    expect(result.current.finds).toBe(false);
    await waitFor(() => expect(result.current.finds).toBe(true));
    expect(result.current.row).toBeNull();
    expect(reads).not.toContain("/v1/other-chapters");
  });

  it("is told nothing of the chapters at their address", async () => {
    api.list = { data: { state: "none", chapters: [] } };
    const { result } = render(() => useOtherChaptersList("kai"));
    await waitFor(() =>
      expect(result.current.empty).toBe("Nobody to message here"),
    );
    expect(result.current).toMatchObject({ searchable: false, chapters: [] });
    expect(reads).not.toContain("/v1/other-chapters/people");
  });

  it("is only an officer to an API from before them", async () => {
    api.over = { finds_people: undefined };
    const member = render(useFindsPeople).result;
    await waitFor(() => expect(reads).toContain("/v1/shared-conversations"));
    expect(member.current).toBe(false);
    api.finder = "open";
    const officer = render(useFindsPeople).result;
    await waitFor(() => expect(officer.current).toBe(true));
  });
});

describe("people found by name", () => {
  it("aren't kept by what they do for someone who finds by name alone", async () => {
    api.people = { data: { people: [KAI] } };
    const { result, rerender } = render(
      ({ typed }: { typed: string }) =>
        useOutsidePeople(typed, { namesOnly: true }),
      { typed: "kai" },
    );
    await waitFor(() => expect(result.current.people).toEqual([KAI]));
    rerender({ typed: "president" });
    expect(result.current.people).toEqual([]);
  });

  it("were all looked for by the start of a name, but for two letters by name alone", async () => {
    const asked = (typed: string, namesOnly: boolean) =>
      render(() => useOutsidePeople(typed, { namesOnly })).result.current.asked;
    expect(
      ["k", "ka", "ka re", "ka rey", "kai"].map((typed) => [
        asked(typed, false),
        asked(typed, true),
      ]),
    ).toEqual([
      [false, false],
      [true, false],
      [true, false],
      [true, true],
      [true, true],
    ]);
  });

  it("never stand under a name typed since, while the answer to it is out", async () => {
    const sam = outsidePersonFixture({ user_id: "sam", name: "Sam Lee" });
    api.people = { data: { people: [KAI, sam] } };
    const { result, rerender } = render(
      ({ typed }: { typed: string }) => useOutsidePeople(typed),
      { typed: "president" },
    );
    const names = () => result.current.people.map(({ name }) => name);
    await waitFor(() => expect(names()).toEqual(["Kai Reyes", "Sam Lee"]));
    // Who still matches stays, so the rows don't blink.
    rerender({ typed: "president sam" });
    expect(result.current.coming).toBe(true);
    expect(names()).toEqual(["Sam Lee"]);
    rerender({ typed: "dev" });
    expect(names()).toEqual([]);
  });
});

describe("the list of chapters", () => {
  const open = (query = "") =>
    render(({ typed }: { typed: string }) => useOtherChaptersList(typed), {
      typed: query,
    });
  const ids = (rows: { id: string }[]) => rows.map(({ id }) => id);

  it("finds chapters here and people from the API, each once for a chapter", async () => {
    const twice = { ...KAI, chapter: CHAPTERS.chapters[1]! };
    api.people = { data: { people: [KAI, twice] } };
    const { result, rerender } = open();
    await waitFor(() => expect(result.current.searchable).toBe(true));
    expect(ids(result.current.chapters)).toEqual(["delta", "theta", "ifc"]);
    expect(result.current.people).toEqual([]);

    rerender({ typed: "theta" });
    expect(ids(result.current.chapters)).toEqual(["theta"]);
    expect(result.current.peopleComing).toBe(true);
    await waitFor(() =>
      expect(result.current.people.map(({ key, line }) => [key, line])).toEqual(
        [
          ["kai:delta", "President, Delta Nu Rho"],
          ["kai:theta", "President, Alpha Theta Rho"],
        ],
      ),
    );
    expect(result.current.empty).toBeNull();
  });

  it("asks for nobody by one letter, so never says nobody matches it", async () => {
    const { result, rerender } = open("k");
    await waitFor(() => expect(result.current.searchable).toBe(true));
    expect(ids(result.current.chapters)).toEqual(["delta", "theta", "ifc"]);
    expect(result.current.empty).toBeNull();
    expect(reads).not.toContain("/v1/other-chapters/people");
    rerender({ typed: "ki" });
    await waitFor(() => expect(result.current.empty).toContain("“ki”"));
    expect(result.current.chapters).toEqual([]);
  });

  it("keeps the chapters it found when people can't be looked for", async () => {
    api.people = { status: 500 };
    const { result } = open("delta");
    await waitFor(() => expect(result.current.peopleFailed).not.toBeNull());
    expect(ids(result.current.chapters)).toEqual(["delta"]);
    expect(result.current.empty).toBeNull();
  });

  it("says one line where there is nothing to search", async () => {
    api.list = { data: { state: "unchecked", chapters: [] } };
    const unchecked = open().result;
    await waitFor(() =>
      expect(unchecked.current.empty).toBe(
        "Opens once Frapp has checked your chapter.",
      ),
    );
    expect(unchecked.current.searchable).toBe(false);

    api.list = { data: { state: "open", chapters: [] } };
    const nobody = open().result;
    await waitFor(() =>
      expect(nobody.current.empty).toBe("No other chapters yet"),
    );

    api.list = { status: 500 };
    const failed = open().result;
    await waitFor(() => expect(failed.current.failed).not.toBeNull());
    expect(failed.current).toMatchObject({ loading: false, empty: null });
  });
});

describe("a chapter's page", () => {
  it("lists its exec board, its officers by what they do, then members by name", async () => {
    const lee = outsidePersonFixture({ user_id: "lee", title: "Social chair" });
    api.chapter = {
      data: {
        chapter: KAI.chapter,
        school: { name: "Westfield University" },
        exec: [KAI],
        officers: [lee],
        members: [outsidePersonFixture({ user_id: "ana", title: null })],
      } satisfies OtherChapter,
    };
    const { result } = render(() => useOtherChapterPage("delta"));
    await waitFor(() =>
      expect(
        result.current.sections.map(({ title, people }) => [
          title,
          ...people.map(({ line }) => line),
        ]),
      ).toEqual([
        ["Exec board", "President"],
        ["Officers", "Social chair"],
        ["Members", ""],
      ]),
    );
    expect(result.current.school).toBe("Westfield University");
  });

  it("writes to its whole exec board, where one message can go to them all", async () => {
    const execOf = (count: number, over: Partial<OutsidePerson> = {}) =>
      Array.from({ length: count }, (_, at) =>
        outsidePersonFixture({ user_id: `p${at}`, ...(at === 1 && over) }),
      );
    const all = async (exec: OutsidePerson[]) => {
      api.chapter = {
        data: {
          chapter: KAI.chapter,
          school: { name: "Westfield University" },
          exec,
          officers: [KAI, KAI],
          members: [],
        } satisfies OtherChapter,
      };
      const { result } = render(() => useOtherChapterPage("delta"));
      await waitFor(() => expect(result.current.sections).toHaveLength(2));
      await act(async () => undefined);
      expect(result.current.sections[1]?.all).toBeNull();
      return result.current.sections[0]?.all?.length ?? null;
    };
    expect(await all(execOf(1))).toBeNull();
    expect(await all(execOf(2))).toBe(2);
    expect(await all(execOf(19))).toBe(19);
    expect(await all(execOf(20))).toBeNull();
    expect(await all(execOf(2, { can_group: false }))).toBeNull();
    expect(await all(execOf(2, { user_id: "me" }))).toBeNull();
  });

  it("puts them all in New message", () => {
    const openNewMessage = vi.fn();
    const lee = outsidePersonFixture({ user_id: "lee" });
    const { result } = render(() => useMessageAll("me", openNewMessage));
    act(() => result.current([KAI, lee]));
    expect(readNewMessageDraft("me", "chapter-1")).toEqual({
      to: [KAI, lee],
      text: "",
      fromAll: true,
    });
    expect(openNewMessage).toHaveBeenCalledOnce();
  });

  it("tells a chapter nobody can be reached at from one that didn't load", async () => {
    api.chapter = { status: 404 };
    const gone = render(() => useOtherChapterPage("delta")).result;
    await waitFor(() =>
      expect(gone.current.empty).toBe("Nobody to message here"),
    );
    expect(gone.current.failed).toBeNull();

    api.chapter = { status: 500 };
    const down = render(() => useOtherChapterPage("delta")).result;
    await waitFor(() => expect(down.current.failed).not.toBeNull());
    expect(down.current.empty).toBeNull();
  });
});

describe("whoever can't be found anymore", () => {
  const again = (queryClient: ReturnType<typeof createTestQueryClient>) =>
    act(async () => {
      await queryClient.invalidateQueries({ queryKey: OTHER_CHAPTERS_KEY });
      // TanStack tells its hooks on the next tick.
      await new Promise((told) => setTimeout(told));
    });

  it("is gone from their chapter's page, which a read that failed leaves", async () => {
    api.chapter = {
      data: {
        chapter: KAI.chapter,
        school: { name: "Westfield University" },
        exec: [],
        officers: [],
        members: [KAI],
      } satisfies OtherChapter,
    };
    const { result, queryClient } = render(() => useOtherChapterPage("delta"));
    await waitFor(() => expect(result.current.sections).toHaveLength(1));

    api.chapter = { status: 500 };
    await again(queryClient);
    expect(result.current).toMatchObject({ empty: null, failed: null });
    expect(result.current.sections).toHaveLength(1);

    api.chapter = { status: 404 };
    await again(queryClient);
    expect(result.current).toMatchObject({
      sections: [],
      empty: "Nobody to message here",
      failed: null,
    });
  });

  it("has no card anymore", async () => {
    api.person = { data: CARD };
    const { result, queryClient } = render(() =>
      useOutsideCard({ userId: "kai", chapterId: "delta" }),
    );
    await waitFor(() => expect(result.current.canMessage).toBe(true));
    api.person = { status: 404 };
    await again(queryClient);
    expect(result.current).toMatchObject({
      card: null,
      canMessage: false,
      empty: "They can't be found.",
    });
  });
});

describe("someone's card", () => {
  const OF = { userId: "kai", chapterId: "delta" };
  const can = async (card: Partial<OutsidePersonCard>, openIn?: string) => {
    api.person = { data: { ...CARD, ...card } };
    const { result } = render(() => useOutsideCard(OF, { openIn }));
    await waitFor(() => expect(result.current.card).not.toBeNull());
    return offered(result.current);
  };
  const offered = ({
    canMessage,
    actions,
  }: ReturnType<typeof useOutsideCard>) => [
    ...(canMessage ? ["message"] : []),
    ...actions.map(({ ask }) => ask),
  ];

  it("offers Report and Block only once there is a conversation", async () => {
    expect(await can({})).toEqual(["message"]);
    expect(await can({ channel_id: "d-kai" })).toEqual([
      "message",
      "report",
      "block",
    ]);
  });

  it("offers Report only once they have written", async () => {
    api.direct = [directFixture("d-kai", { can_report: false })];
    api.person = { data: { ...CARD, channel_id: "d-kai" } };
    const { result } = render(() => useOutsideCard(OF));
    await waitFor(() =>
      expect(offered(result.current)).toEqual(["message", "block"]),
    );
  });

  it("names who a row is about, and marks what can't be taken back", async () => {
    api.person = { data: { ...CARD, channel_id: "d-kai" } };
    const { result } = render(() => useOutsideCard(OF));
    await waitFor(() =>
      expect(
        result.current.actions.map(({ label, track, danger }) => [
          label,
          track,
          danger,
        ]),
      ).toEqual([
        ["Report", "Report", true],
        ["Block Kai Reyes", "Block", true],
      ]),
    );
  });

  it("offers to block someone in the group around it, who may never have written", async () => {
    const openIn = "g-1";
    api.over = { groups: [sharedGroupFixture(openIn)] };
    const { result } = render(() => useOutsideCard(OF, { openIn }));
    await waitFor(() =>
      expect(offered(result.current)).toEqual(["message", "block"]),
    );
    expect(result.current.actions[0]?.of).toEqual({ channelId: openIn });
    // Not from anywhere else, nor for the chapter they aren't in it for.
    const [, reid] = sharedGroupFixture(openIn).people;
    const notThere = [{ ...reid!, user_id: "kai" }];
    for (const [groups, from] of [
      [[sharedGroupFixture(openIn)], "g-2"],
      [[sharedGroupFixture(openIn, { people: notThere })], openIn],
    ] as const) {
      api.over = { groups: [...groups] };
      expect(await can({}, from)).toEqual(["message"]);
    }
  });

  describe("of someone in a council's channel who can't be written to", () => {
    const seat = sharedPersonFixture("kai", {
      name: "Kai Reyes",
      chapter_id: "delta",
      title: "President",
    });
    const cardIn = async (openIn: string | undefined, people = [seat]) => {
      api.person = { status: 404 };
      api.around = { data: { people, chapters: CHAPTERS.chapters } };
      const { result } = render(() => useOutsideCard(OF, { openIn }));
      await waitFor(() => expect(result.current.loading).toBe(false));
      return result;
    };

    it("says what the channel does, with nothing to press", async () => {
      const { current } = await cardIn("job");
      expect(current).toMatchObject({
        empty: null,
        line: null,
        card: {
          name: "Kai Reyes",
          title: "President",
          chapter: { name: "Delta Nu Rho", kind: "chapter" },
        },
      });
      expect(offered(current)).toEqual([]);
    });

    it("offers to unblock them when that is why", async () => {
      api.blocks = { data: { people: [{ user_id: "kai" }] } };
      const result = await cardIn("job");
      await waitFor(() => expect(offered(result.current)).toEqual(["unblock"]));
    });

    it("says they can't be found once they are out, or outside a conversation", async () => {
      const gone = "They can't be found.";
      expect((await cardIn("job", [{ ...seat, here: false }])).current).toEqual(
        expect.objectContaining({ card: null, empty: gone }),
      );
      expect((await cardIn(undefined)).current.empty).toBe(gone);
    });
  });

  it("reports and blocks whoever sent a request by that request", async () => {
    api.direct = [];
    api.requests = { received: [receivedRequestFixture("q-1")], sent: [] };
    const { result } = render(
      ({ from }: { from?: string }) =>
        useOutsideCard(OF, { openInRequest: from }),
      {},
    );
    await waitFor(() =>
      expect(offered(result.current)).toEqual(["message", "report", "block"]),
    );
    expect(result.current.actions.map(({ of }) => of)).toEqual([
      { requestId: "q-1" },
      { requestId: "q-1" },
    ]);

    // Opened from that request, Message would go nowhere.
    const inside = render(() => useOutsideCard(OF, { openInRequest: "q-1" }));
    await waitFor(() =>
      expect(offered(inside.result.current)).toEqual(["report", "block"]),
    );
  });

  it("still blocks by it beside a conversation nobody has written in", async () => {
    api.direct = [directFixture("d-kai", { can_report: false })];
    api.requests = { received: [receivedRequestFixture("q-1")], sent: [] };
    api.person = { data: { ...CARD, channel_id: "d-kai" } };
    const { result } = render(() =>
      useOutsideCard(OF, { openInRequest: "q-1" }),
    );
    await waitFor(() =>
      expect(result.current.actions.map(({ ask, of }) => [ask, of])).toEqual([
        ["report", { requestId: "q-1" }],
        ["block", { requestId: "q-1" }],
      ]),
    );
  });

  it("offers Message by how they are reached, and nothing else of one asked", async () => {
    api.direct = [];
    expect(await can({ reach: "request" })).toEqual(["message"]);
    expect(await can({ reach: "sent" })).toEqual([]);
    expect(await can({ reach: "none" })).toEqual([]);
  });

  it("offers no Message to whoever is being read, or is blocked", async () => {
    expect(await can({ channel_id: "d-kai" }, "d-kai")).toEqual([
      "report",
      "block",
    ]);
    expect(await can({ channel_id: "d-kai", blocked: true })).toEqual([
      "report",
      "unblock",
    ]);
  });

  it("says their year, or that they can't be found", async () => {
    const found = render(() => useOutsideCard(OF)).result;
    await waitFor(() => expect(found.current.line).toBe("Class of 2027"));
    api.person = { status: 404 };
    const gone = render(() => useOutsideCard(OF)).result;
    await waitFor(() =>
      expect(gone.current.empty).toBe("They can't be found."),
    );
  });

  it("writes in the conversation there is, else in New message", async () => {
    api.direct = [];
    const openConversation = vi.fn();
    const openRequest = vi.fn();
    const openNewMessage = vi.fn();
    const tell = vi.fn();
    const { result, queryClient } = render(() =>
      useWriteToOutside("me", {
        openConversation,
        openRequest,
        openNewMessage,
        tell,
      }),
    );
    await waitFor(() =>
      expect(queryClient.getQueryData(SHARED_CONVERSATIONS_KEY)).toBeDefined(),
    );
    act(() => result.current({ ...CARD, channel_id: "d-kai" }));
    expect(openConversation).toHaveBeenCalledWith("d-kai");
    expect(openNewMessage).not.toHaveBeenCalled();
    act(() => result.current(CARD));
    expect(openNewMessage).toHaveBeenCalledOnce();
    expect(readNewMessageDraft("me", "chapter-1").to).toEqual([KAI]);

    // One already asked, on another device or past the end of the list.
    act(() => result.current({ ...CARD, reach: "sent" }));
    expect(tell).toHaveBeenCalledWith(BETWEEN_WORDS.alreadyAsked);
    // And one whose request is here is opened, whoever sent it.
    const holds = async (has: Partial<typeof api>) => {
      Object.assign(api, initial, { direct: [] }, has);
      await act(async () => {
        await queryClient.invalidateQueries({
          queryKey: SHARED_CONVERSATIONS_KEY,
        });
        await new Promise((told) => setTimeout(told));
      });
    };
    await holds({
      requests: { received: [], sent: [sentRequestFixture("q-2")] },
    });
    act(() => result.current({ ...CARD, reach: "sent" }));
    expect(openRequest).toHaveBeenCalledWith("q-2");
    // One the member hid is still theirs.
    await holds({
      direct: [directFixture("d-hidden", { hidden: true, request_id: "q-0" })],
    });
    act(() => result.current({ ...CARD, reach: "sent" }));
    expect(openConversation).toHaveBeenLastCalledWith("d-hidden");
    expect(openNewMessage).toHaveBeenCalledOnce();
    await holds({});
    act(() => result.current({ ...CARD, reach: "none" }));
    expect(tell).toHaveBeenLastCalledWith(SHARED_NOT_FOUND_REFUSAL);
    expect(openNewMessage).toHaveBeenCalledOnce();
  });

  it("puts whoever is picked for a message being written in To, conversation or not", () => {
    const openNewMessage = vi.fn();
    const { result } = render(() =>
      useWriteToOutside("me", {
        openRequest: vi.fn(),
        openNewMessage,
        tell: vi.fn(),
      }),
    );
    act(() => result.current({ ...CARD, channel_id: "d-kai" }));
    expect(openNewMessage).toHaveBeenCalledOnce();
    expect(readNewMessageDraft("me", "chapter-1").to).toEqual([KAI]);
  });
});

describe("starting a conversation", () => {
  const list = (client: ReturnType<typeof createTestQueryClient>) =>
    client.getQueryData<SharedConversations>(SHARED_CONVERSATIONS_KEY);

  it("puts it in the list before it is opened", async () => {
    const { result, queryClient } = render(useStartDirect);
    queryClient.setQueryData(SHARED_CONVERSATIONS_KEY, sharedListFixture([]));
    await act(async () => {
      const { id } = await result.current.mutateAsync({
        user_id: "kai",
        chapter_id: "delta",
      });
      expect(list(queryClient)?.direct.map((row) => row.id)).toEqual([id]);
    });
  });

  it("brings back one that was hidden with the same person, and opens one nobody is left in", async () => {
    const onOpen = vi.fn();
    const { result } = render(() =>
      useReopenConversation("me", { onOpen, onFailed: vi.fn() }),
    );
    const row = directFixture("d-kai", { hidden: true });
    await act(async () => result.current(row));
    expect(POST).toHaveBeenCalledWith("/v1/shared-conversations", {
      body: { user_id: "kai", chapter_id: "delta" },
    });
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith("d-kai"));

    POST.mockClear();
    const old = directFixture("d-old", {
      chapter: { ...row.chapter, id: null },
    });
    act(() => result.current(old));
    expect(onOpen).toHaveBeenLastCalledWith("d-old");
    expect(POST).not.toHaveBeenCalled();
  });

  it("takes the request it answered out of the list in the same write", async () => {
    api.start = { data: directFixture("d-new", { request_id: "q-1" }) };
    const { result, queryClient } = render(useStartDirect);
    queryClient.setQueryData(
      SHARED_CONVERSATIONS_KEY,
      sharedListFixture([], {
        requests: { received: [receivedRequestFixture("q-1")], sent: [] },
      }),
    );
    await act(() =>
      result.current.mutateAsync({ user_id: "kai", chapter_id: "delta" }),
    );
    expect(list(queryClient)?.direct.map((row) => row.id)).toEqual(["d-new"]);
    expect(list(queryClient)?.requests.received).toEqual([]);
  });

  it("learns that they can only be asked, and says how it goes", async () => {
    api.start = {
      status: 403,
      error: {
        statusCode: 403,
        code: SHARED_ASK_FIRST_CODE,
        message: "Update Frapp to write to them.",
      },
    };
    const read = render(() =>
      useOutsideCard({ userId: "kai", chapterId: "delta" }),
    );
    await waitFor(() => expect(read.result.current.card).not.toBeNull());
    api.person = { data: { ...CARD, reach: "request", can_group: false } };
    const { result } = renderHook(useStartDirect, {
      wrapper: createHookWrapper({
        client,
        queryClient: read.queryClient,
        chapterId: "chapter-1",
        userId: "me",
      }),
    });
    const refused = await act(() =>
      result.current
        .mutateAsync({ user_id: "kai", chapter_id: "delta" })
        .catch((error: unknown) => error),
    );
    // This build does ask, so it says that and not to update.
    expect(outsideProblem(refused)).toBe(BETWEEN_WORDS.goesAsRequest);
    await waitFor(() =>
      expect(read.result.current.card).toMatchObject({
        reach: "request",
        can_group: false,
      }),
    );
  });

  it("says why it wasn't, without a word about the other person", () => {
    const message = "You can start 20 conversations a day with other chapters.";
    expect(
      outsideProblem({
        statusCode: 403,
        code: "chat.shared_daily_limit",
        message,
      }),
    ).toBe(message);
    expect(outsideProblem({ statusCode: 404 })).toBe("They can't be found.");
    expect(outsideProblem({ statusCode: 500 })).toBe(
      "Couldn't start the conversation.",
    );
  });
});

describe("starting a group", () => {
  const list = (client: ReturnType<typeof createTestQueryClient>) =>
    client.getQueryData<SharedConversations>(SHARED_CONVERSATIONS_KEY);
  const BODY = {
    people: [
      { user_id: "sam", chapter_id: "chapter-1" },
      { user_id: "kai", chapter_id: "delta" },
    ],
  };

  it("puts it in the list before it is opened", async () => {
    const conversation = sharedGroupFixture("g-new");
    api.startGroup = { data: { conversation, created: true } };
    const { result, queryClient } = render(useStartGroup);
    queryClient.setQueryData(SHARED_CONVERSATIONS_KEY, sharedListFixture([]));
    await act(async () => {
      await result.current.mutateAsync(BODY);
      expect(list(queryClient)?.groups).toEqual([conversation]);
    });
    expect(POST).toHaveBeenCalledWith("/v1/shared-conversations/groups", {
      body: BODY,
    });
  });

  it("reads the list again when no answer says whether it was made", async () => {
    api.startGroup = { status: 500 };
    const { result, queryClient } = render(useStartGroup);
    queryClient.setQueryData(SHARED_CONVERSATIONS_KEY, sharedListFixture([]));
    await act(() => result.current.mutateAsync(BODY).catch(() => undefined));
    expect(
      queryClient.getQueryState(SHARED_CONVERSATIONS_KEY)?.isInvalidated,
    ).toBe(true);
  });

  it("says why it wasn't, and never who can't be in it", () => {
    expect(groupProblem({ statusCode: 404 })).toBe(
      "Someone you picked can't be added.",
    );
    const message = "You can start 5 groups a day with other chapters.";
    const code = "chat.shared_group_daily_limit";
    expect(groupProblem({ statusCode: 429, code, message })).toBe(message);
    expect(groupProblem({ statusCode: 500 })).toBe(
      failureLine({ statusCode: 500 }, NEW_MESSAGE_WORDS.startFailed),
    );
  });

  it("asks again who of them can't be, and holds nothing against who can't be asked", async () => {
    const ask = async () => {
      const { result } = render(useAskWhoCantGroup);
      const to = ["sam", "alum", KAI, LEE, MIA, NOA];
      return act(async () => [...(await result.current(to))]);
    };
    const [LEE, MIA, NOA] = ["lee", "mia", "noa"].map((user_id) =>
      outsidePersonFixture({ user_id }),
    ) as [OutsidePerson, OutsidePerson, OutsidePerson];
    api.cards = {
      lee: { data: { ...CARD, can_group: false } },
      mia: { status: 404 },
      noa: { status: 429 },
    };
    expect(await ask()).toEqual(["alum", "lee:delta", "mia:delta"]);
    api.groupPeople = { status: 500 };
    expect(await ask()).toEqual(["lee:delta", "mia:delta"]);
  });
});

describe("who of the chapter can be in a group", () => {
  it("is read only when it is asked for", async () => {
    const { result, rerender } = render(
      ({ enabled }: { enabled: boolean }) => useGroupPeople({ enabled }),
      { enabled: false },
    );
    await act(async () => undefined);
    expect(reads).not.toContain("/v1/other-chapters/group-people");
    rerender({ enabled: true });
    await waitFor(() => expect(result.current.data).toEqual(["sam"]));
  });
});

describe("reporting a conversation", () => {
  it("goes with its reason, and says when one is already open", async () => {
    const { result } = render(useReportOutside);
    const send = (details: string) =>
      act(() =>
        result.current.mutateAsync({
          of: { channelId: "d-kai" },
          reason: "spam",
          details,
        }),
      );
    expect(await send(" again ")).toEqual({ alreadyReported: false });
    expect(POST).toHaveBeenLastCalledWith("/v1/chat/reports/conversations", {
      body: { channel_id: "d-kai", reason: "spam", details: "again" },
    });
    api.report = { data: { already_reported: true } };
    expect(await send("")).toEqual({ alreadyReported: true });
  });

  it("says when there is nothing to report", () => {
    const { problem } = outsideReportWords({ channelId: "d-kai" });
    expect(problem({ statusCode: 409 })).toContain(
      "They haven't written anything here.",
    );
    expect(problem({ statusCode: 404 })).toContain(
      "This conversation can't be reported anymore",
    );
  });

  it("takes a request along, which is answered by it", async () => {
    const of = { requestId: "q-1" };
    const { result, queryClient } = render(useReportOutside);
    queryClient.setQueryData(
      SHARED_CONVERSATIONS_KEY,
      sharedListFixture([], {
        requests: { received: [receivedRequestFixture("q-1")], sent: [] },
      }),
    );
    await act(() => result.current.mutateAsync({ of, reason: "spam" }));
    expect(POST).toHaveBeenLastCalledWith("/v1/chat/reports/requests", {
      body: { request_id: "q-1", reason: "spam" },
    });
    expect(
      queryClient.getQueryData<SharedConversations>(SHARED_CONVERSATIONS_KEY)
        ?.requests.received,
    ).toEqual([]);
    const words = outsideReportWords(of);
    expect(words.title).toBe(BETWEEN_WORDS.reportRequest);
    expect(words.line).toBe(BETWEEN_WORDS.reportRequestLine);
    expect(words.sent(true)).toContain("You already reported this request.");
    expect(words.problem({ statusCode: 404 })).toContain(
      "This request can't be reported anymore",
    );
  });
});
