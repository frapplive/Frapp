/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SEARCH_WORDS, SIDE_PANE_WORDS } from "@repo/validation";
import { useConversationSearch } from "./use-conversation-search";
import type { SearchFilters } from "./use-search";

/**
 * Search inside a conversation, shared by web's pane and the phone's screen,
 * whose own specs draw it. These hold what stands under the filters for each
 * answer, and what is asked for.
 */
const search = vi.hoisted(() => ({
  asked: [] as { query: string; filters: SearchFilters | undefined }[],
  answer: {} as Record<string, unknown>,
}));
vi.mock("./use-search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-search")>()),
  useSearch: (query: string, filters?: SearchFilters) => {
    search.asked.push({ query, filters });
    return search.answer;
  },
}));
vi.mock("./shared-conversations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./shared-conversations")>()),
  useAllChannels: () => ({
    data: [
      { id: "c1", name: "Brothers", type: "PUBLIC" },
      { id: "c2", name: "Cabinet", type: "PUBLIC" },
      { id: "d1", name: "", type: "DM", member_ids: ["u1", "u2"] },
    ],
  }),
}));
const named = vi.hoisted(() => (byId: Record<string, string>) => ({
  byId,
  nameFor: (id: string) => byId[id] ?? null,
  avatarFor: (id: string) => `/${id}.png`,
  avatarTintFor: (id: string) => `tint of ${id}`,
}));
const people = vi.hoisted(() => ({
  chapter: { u1: "Sam Lee", u2: "Ana Diaz" } as Record<string, string>,
  /** Who the open conversation's own people are, when it is between chapters. */
  here: null as Record<string, string> | null,
}));
vi.mock("./use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-members")>()),
  useMemberDisplayNames: () => named(people.here ?? people.chapter),
  useChapterDisplayNames: () => named(people.chapter),
}));
const wait = vi.hoisted(() => ({
  held: null as string | null,
  tooMany: false,
}));
vi.mock("./search-pace", () => ({ useSearchHeld: () => wait.tooMany }));
vi.mock("./use-debounced-value", () => ({
  useDebouncedValue: <T,>(value: T) => (wait.held ?? value) as T,
}));

const message = (id: string, channelId: unknown, sender: string | null) => ({
  id,
  channel_id: channelId,
  sender_id: sender,
  author_name: sender ? null : "Old bot",
  content: `words of ${id}`,
  created_at: "2026-11-15T19:02:00Z",
  attachment_count: 0,
});
const refetch = vi.fn();
const answered = (messages: unknown, timedOut: string[] = []) => ({
  data: { payload: { messages }, timedOutSources: timedOut },
  isFetching: false,
  isError: false,
  error: null,
  refetch,
});
const open = () =>
  renderHook(() => useConversationSearch({ channelId: "c1", viewerId: "u1" }))
    .result;
const typed = (words = "dues") => {
  const result = open();
  act(() => result.current.setQuery(words));
  return result;
};

beforeEach(() => {
  vi.clearAllMocks();
  wait.held = null;
  wait.tooMany = false;
  search.asked = [];
  search.answer = answered([]);
});

it("is as it was left for one gone back to, and empty for any other", () => {
  const show = (channelId: string, comingBack?: boolean) =>
    renderHook(() =>
      useConversationSearch({ channelId, viewerId: "u1", comingBack }),
    ).result;
  const left = show("c1");
  act(() => left.current.setQuery("dues"));
  act(() => left.current.toggleHere());
  act(() => left.current.from.onChange("u2"));
  const { current } = show("c1", true);
  expect([current.query, current.here, current.from.value]).toEqual([
    "dues",
    false,
    "u2",
  ]);
  expect(show("c2", true).current.query).toBe("");
  // The phone's screen says nothing of it, and starts again each time.
  expect(show("c1").current.query).toBe("");
});

describe("what stands under the filters", () => {
  it("is the hint until there is something to search for", () => {
    const { current } = typed("du");
    expect(current.shows).toBe("hint");
    expect(current.line).toBe(SIDE_PANE_WORDS.searchHint(3));
    expect(current.counted).toBe("");
  });

  it("is the search while what was typed waits, and while the first answer is out", () => {
    const result = typed();
    wait.held = "dues";
    act(() => result.current.setQuery("dues for"));
    expect(result.current.shows).toBe("searching");
    wait.held = null;
    search.answer = { ...answered([]), data: undefined, isFetching: true };
    const first = typed().current;
    expect([first.shows, first.counted]).toEqual(["searching", ""]);
  });

  it("says that it asks again after too many searches, and is no failure", () => {
    wait.tooMany = true;
    search.answer = { ...answered([]), data: undefined, isFetching: true };
    const { current } = typed();
    expect([current.shows, current.line, current.counted]).toEqual([
      "held",
      SEARCH_WORDS.tooMany,
      // Told to a screen reader too, which nothing else would.
      SEARCH_WORDS.tooMany,
    ]);
    search.answer = answered([message("m1", "c1", "u2")]);
    expect(typed().current.shows).toBe("found");
  });

  it("keeps the list while the same search is asked again", () => {
    search.answer = {
      ...answered([message("m1", "c1", "u2")]),
      isFetching: true,
    };
    const { current } = typed();
    expect([current.shows, current.retrying]).toEqual(["found", true]);
  });

  it("is the failure, with nothing counted, and tries again", () => {
    const error = new Error("down");
    search.answer = {
      ...answered([]),
      data: undefined,
      isError: true,
      error,
    };
    const { current } = typed();
    expect([current.shows, current.error, current.counted]).toEqual([
      "failed",
      error,
      "",
    ]);
    current.retry();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("says nothing matched only when it finished looking", () => {
    const finished = typed().current;
    expect([finished.shows, finished.line, finished.counted]).toEqual([
      "none",
      SIDE_PANE_WORDS.noResults,
      SIDE_PANE_WORDS.resultCount(0),
    ]);
    search.answer = answered([], ["messages"]);
    const stopped = typed().current;
    expect([stopped.shows, stopped.line, stopped.counted]).toEqual([
      "none",
      SIDE_PANE_WORDS.searchTimedOut,
      "",
    ]);
  });

  it("counts what it found, or says it stopped early", () => {
    const found = [message("m1", "c1", "u2")];
    search.answer = answered(found, ["events"]);
    const whole = typed().current;
    expect([whole.line, whole.counted, whole.timedOut]).toEqual([
      SIDE_PANE_WORDS.resultCount(1),
      SIDE_PANE_WORDS.resultCount(1),
      false,
    ]);
    search.answer = answered(found, ["messages"]);
    const part = typed().current;
    expect([part.shows, part.line, part.counted, part.timedOut]).toEqual([
      "found",
      SIDE_PANE_WORDS.searchPartial,
      "",
      true,
    ]);
  });
});

describe("a result", () => {
  it("names who wrote it and where it is, when that is somewhere else", () => {
    search.answer = answered([
      message("m1", "c1", "u2"),
      message("m2", "c2", "u1"),
      message("m3", "d1", null),
      message("m4", "gone", "u2"),
      message("m5", null, "u2"),
    ]);
    const { hits, words } = typed("Dues for").current;
    expect(
      hits.map(({ id, channelId, author, avatar, place }) => [
        id,
        channelId,
        author,
        avatar,
        place,
      ]),
    ).toEqual([
      ["m1", "c1", "Ana Diaz", "/u2.png", null],
      [
        "m2",
        "c2",
        "Sam Lee",
        "/u1.png",
        SIDE_PANE_WORDS.resultIn("Cabinet", false),
      ],
      ["m3", "d1", "Old bot", null, SIDE_PANE_WORDS.resultIn("Ana Diaz", true)],
      ["m4", "gone", "Ana Diaz", "/u2.png", null],
    ]);
    expect(hits[0]).toMatchObject({
      text: "words of m1",
      tint: "tint of u2",
      createdAt: "2026-11-15T19:02:00Z",
    });
    expect(words).toEqual(["dues", "for"]);
  });

  it("is named by who is in its own conversation, else by the server", () => {
    people.here = { u9: "Kai Brooks" };
    search.answer = answered([
      message("m1", "c1", "u9"),
      message("m2", "c2", "u1"),
      { ...message("m3", "c2", "u9"), author_name: "Kai Brooks of Delta" },
    ]);
    const { hits, from } = typed("Dues for").current;
    people.here = null;
    expect(hits.map((hit) => hit.author)).toEqual([
      "Kai Brooks",
      "Sam Lee",
      "Kai Brooks of Delta",
    ]);
    expect(from.options.map((option) => option.label)).toEqual([
      SIDE_PANE_WORDS.fromAnyone,
      "Kai Brooks",
    ]);
  });

  it("is none when the answer holds no list", () => {
    search.answer = answered("nothing");
    expect(typed().current.hits).toEqual([]);
  });
});

describe("the filters", () => {
  it("are part of what is asked for", () => {
    const result = typed("  dues ");
    expect(search.asked.at(-1)).toEqual({
      query: "dues",
      filters: { channelId: "c1" },
    });
    act(() => result.current.toggleHere());
    act(() => result.current.from.onChange("u2"));
    expect(result.current.here).toBe(false);
    expect(search.asked.at(-1)?.filters).toEqual({ fromUserId: "u2" });
  });

  it("list people A to Z under From anyone, and say what is picked", () => {
    const { from } = open().current;
    expect(from.options.map((option) => option.label)).toEqual([
      SIDE_PANE_WORDS.fromAnyone,
      "Ana Diaz",
      "Sam Lee",
    ]);
    expect(from.options.slice(0, 2).map(from.says)).toEqual([
      SIDE_PANE_WORDS.from,
      SIDE_PANE_WORDS.fromPicked("Ana Diaz"),
    ]);
  });

  it("ask for two days of your own under Pick dates, each kept on its own", () => {
    const result = open();
    expect(result.current.days).toBeNull();
    const { date } = result.current;
    const own = date.options.find((option) => option.value === "custom")!;
    expect(date.says(own)).toBe(SIDE_PANE_WORDS.pickDates);
    expect(date.says(date.options[0]!)).toBe(SIDE_PANE_WORDS.date);
    act(() => date.onChange("custom"));
    act(() => result.current.days!.setFrom("2026-11-01"));
    act(() => result.current.days!.setTo("2026-11-03"));
    expect(result.current.days).toMatchObject({
      from: "2026-11-01",
      to: "2026-11-03",
    });
    const asked = search.asked.at(-1)!.filters!;
    expect(new Date(asked.after!) < new Date(asked.before!)).toBe(true);
    act(() => result.current.days!.setFrom(null));
    expect(result.current.days).toMatchObject({
      from: null,
      to: "2026-11-03",
    });
    expect(search.asked.at(-1)?.filters?.after).toBeUndefined();
  });
});
