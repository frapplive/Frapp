import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
} from "@repo/chat-core/first-message";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import { conversationReportProblem } from "./moderation-forms";
import {
  outsideProblem,
  useStartDirect,
  useWriteToOutside,
  type OtherChapter,
  type OtherChapters,
  type OutsidePerson,
  type OutsidePersonCard,
} from "./other-chapters";
import {
  useOtherChapterPage,
  useOtherChaptersList,
  useOtherChaptersRow,
  useOutsideCard,
} from "./other-chapters-view";
import {
  directFixture,
  outsidePersonFixture,
  sharedListFixture,
} from "./shared-conversation-fixtures";
import type { SharedConversations } from "./shared-conversations-cache";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import { useReportConversation } from "./use-chat-safety";
import { useReopenConversation } from "./use-reopen-conversation";

vi.mock("./use-debounced-value", () => ({
  useDebouncedValue: <T,>(value: T) => value,
}));

/** Officers at other chapters: finding them, their card, and starting (between-chapters.md). */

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
  kind: "chapter",
  list: { data: CHAPTERS } as Answer,
  people: { data: { people: [] as OutsidePerson[] } } as Answer,
  chapter: {} as Answer,
  person: { data: CARD } as Answer,
  start: { data: directFixture("d-kai") } as Answer,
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
  answered(path === "/v1/shared-conversations" ? api.start : api.report),
);
const client = {
  POST,
  GET: async (path: string) => {
    reads.push(path);
    switch (path) {
      case "/v1/shared-conversations":
        return answered({
          data: sharedListFixture([], { finder: api.finder }),
        });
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
        return answered(api.person);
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

  it("asks for nobody by one letter", async () => {
    const { result } = open("k");
    await waitFor(() => expect(result.current.empty).toContain("“k”"));
    expect(reads).not.toContain("/v1/other-chapters/people");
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
  it("lists its exec board, then its officers, by what they do", async () => {
    const lee = outsidePersonFixture({ user_id: "lee", title: "Social chair" });
    api.chapter = {
      data: {
        chapter: KAI.chapter,
        school: { name: "Westfield University" },
        exec: [KAI],
        officers: [lee],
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
      ]),
    );
    expect(result.current.school).toBe("Westfield University");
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

describe("someone's card", () => {
  const OF = { userId: "kai", chapterId: "delta" };
  const can = async (card: Partial<OutsidePersonCard>, openIn?: string) => {
    api.person = { data: { ...CARD, ...card } };
    const { result } = render(() => useOutsideCard(OF, { openIn }));
    await waitFor(() => expect(result.current.card).not.toBeNull());
    return Object.entries(result.current.can)
      .filter(([, may]) => may)
      .map(([what]) => what);
  };

  it("offers Report and Block only once there is a conversation", async () => {
    expect(await can({})).toEqual(["message"]);
    expect(await can({ channel_id: "d-kai" })).toEqual([
      "message",
      "report",
      "block",
    ]);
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

  it("writes in the conversation there is, else in New message", () => {
    const openConversation = vi.fn();
    const openNewMessage = vi.fn();
    const { result } = render(() =>
      useWriteToOutside("me", { openConversation, openNewMessage }),
    );
    act(() => result.current({ ...CARD, channel_id: "d-kai" }));
    expect(openConversation).toHaveBeenCalledWith("d-kai");
    expect(openNewMessage).not.toHaveBeenCalled();
    act(() => result.current(CARD));
    expect(openNewMessage).toHaveBeenCalledOnce();
    expect(readNewMessageDraft("me", "chapter-1").outside).toEqual(KAI);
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

describe("reporting a conversation", () => {
  it("goes with its reason, and says when one is already open", async () => {
    const { result } = render(useReportConversation);
    const send = (details: string) =>
      act(() =>
        result.current.mutateAsync({
          channelId: "d-kai",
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
    expect(conversationReportProblem({ statusCode: 409 })).toContain(
      "They haven't written anything here.",
    );
    expect(conversationReportProblem({ statusCode: 404 })).toContain(
      "can't be reported anymore",
    );
  });
});
