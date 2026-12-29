// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  search: {
    data: undefined as unknown,
    isError: false,
    isFetching: false,
    error: null as unknown,
    refetch: vi.fn(),
  },
  filesFailed: false,
  settled: true,
  held: false,
  council: false,
}));

const CHANNELS = [
  { id: "ch1", name: "general", category: "Chapter" },
  { id: "ch2", name: "banquet-planning", category: "Events" },
];

vi.mock("./use-channel-jump", () => ({
  useChannelJump: () => ({
    channels: CHANNELS,
    findChannels: CHANNELS,
    recent: [CHANNELS[0]],
    unread: [CHANNELS[0], CHANNELS[1]],
    categoryOf: () => undefined,
    countsFor: (id: string) =>
      id === "ch1"
        ? { unreadCount: 7, mentionCount: 2 }
        : { unreadCount: 3, mentionCount: 0 },
  }),
}));
vi.mock("./use-debounced-value", () => ({
  useDebouncedValue: (value: string) => (state.settled ? value : ""),
}));
vi.mock("./use-search", () => ({
  SEARCH_MIN_QUERY_LENGTH: 3,
  useSearch: () => state.search,
}));
vi.mock("./search-pace", () => ({ useSearchHeld: () => state.held }));
vi.mock("./resources-view", () => ({
  useFindDocuments: (_query: string, enabled: boolean) => ({
    documents: undefined,
    loading: false,
    failed: enabled && state.filesFailed,
    error: null,
    retrying: false,
    retry: () => undefined,
  }),
}));
vi.mock("./use-settings-pages", () => ({
  useSettingsPages: (platform: "web" | "phone") => ({
    context: {
      newSettings: true,
      platform,
      permissions: ["*"],
      aiAvailable: true,
      isModuleEnabled: () => true,
      council: state.council,
    },
  }),
}));

import { SEARCH_WORDS, SIDE_PANE_WORDS } from "@repo/validation";
import { SETTINGS_PHONE_LINKS } from "./settings-pages";
import { useFind } from "./use-find";

const ACCESS = {
  permissions: ["members:view"],
  enabledModules: {},
  kind: "chapter",
} as const;

function render(
  words: string,
  over: Partial<Parameters<typeof useFind>[0]> = {},
) {
  const view = renderHook(() =>
    useFind({
      app: "web",
      access: ACCESS,
      recentIds: [],
      debounceMs: 0,
      ...over,
    }),
  );
  act(() => view.result.current.setTyped(words));
  return view;
}
const typing = (...args: Parameters<typeof render>) => render(...args).result;

describe("useFind", () => {
  beforeEach(() => {
    state.search = {
      data: undefined,
      isError: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
    };
    state.filesFailed = false;
    state.settled = true;
    state.held = false;
  });

  it("lists the channels before anything is typed, with mentions counted first", () => {
    const find = typing("#").current;
    expect(find.idle).toBe(true);
    expect(find.recent.map(({ id }) => id)).toEqual(["ch1"]);
    expect(find.unread.map(({ id }) => find.newIn(id))).toEqual([2, 3]);
    expect(find.lookedIn).toBeNull();
  });

  it("narrows the channels on a letter or two, and a miss there names only channels", () => {
    const find = typing("ba").current;
    expect(find.idle).toBe(false);
    expect(find.recent).toEqual([]);
    expect(find.lettersMatches.map(({ id }) => id)).toEqual(["ch2"]);
    expect(find.lookedIn).toBeNull();
    expect(typing("zq").current.lookedIn).toBe("Looked in channels");
  });

  it("narrows to one kind, and to all again on the same one", () => {
    state.search.data = {
      payload: { events: [{ id: "e1", name: "Spring banquet" }] },
    };
    const result = typing("banquet");
    const found = () =>
      result.current.kinds
        .filter(({ rows }) => rows.length > 0)
        .map(({ group }) => group);
    expect(found()).toEqual(["Channels", "Events"]);
    act(() => result.current.toggle("Events"));
    expect(found()).toEqual(["Events"]);
    act(() => result.current.toggle("Events"));
    expect(found()).toEqual(["Channels", "Events"]);
  });

  it("is still a miss on a kind that isn't looked through yet", () => {
    const result = typing("zq");
    act(() => result.current.toggle("Events"));
    expect(result.current.lookedIn).toBe("");
  });

  it("is still looking, never a miss, while the words are on their way", () => {
    state.settled = false;
    const find = typing("zzzz").current;
    expect(find.waiting).toBe(SEARCH_WORDS.searching);
    expect(find.lookedIn).toBeNull();
  });

  it("says that it asks again after too many searches, over what was found too, and is no failure", () => {
    state.held = true;
    state.search.isFetching = true;
    for (const [words, overRows] of [
      ["zzzz", false],
      ["banquet", true],
    ] as const) {
      const find = typing(words).current;
      expect(find.waiting).toBe(SEARCH_WORDS.tooMany);
      expect(find.overRows).toBe(overRows);
      expect(find.failure).toBeNull();
      expect(find.lookedIn).toBeNull();
    }
    state.search.isFetching = false;
    state.search.data = { payload: {} };
    expect(typing("zzzz").current.waiting).toBeNull();
  });

  it("asks the server nothing for channels and settings, so neither waits on it", () => {
    state.held = true;
    state.search.isFetching = true;
    const find = typing("zzzz");
    for (const kind of ["Channels", "Settings"] as const) {
      act(() => find.current.toggle(kind));
      expect(find.current.waiting).toBeNull();
      expect(find.current.lookedIn).toBe(`Looked in ${kind.toLowerCase()}`);
    }
    act(() => find.current.toggle("Messages"));
    expect(find.current.waiting).toBe(SEARCH_WORDS.tooMany);
    expect(find.current.lookedIn).toBeNull();
  });

  it("says what failed, never a miss, and still says it beside what was found", () => {
    state.search.isError = true;
    state.search.error = new Error("no");
    state.filesFailed = true;
    const find = typing("zzzz").current;
    expect(find.failure?.error).toBe(state.search.error);
    expect(find.filesFailure).not.toBeNull();
    expect(find.lookedIn).toBeNull();
    find.failure?.retry();
    expect(state.search.refetch).toHaveBeenCalledTimes(1);
    const found = typing("banquet");
    expect(found.current.failure).not.toBeNull();
    expect(found.current.filesFailure).not.toBeNull();
    // Channels are matched here, so nothing about them is missing.
    act(() => found.current.toggle("Channels"));
    expect(found.current.failure).toBeNull();
    expect(found.current.filesFailure).toBeNull();
  });

  it("keeps the failure up while Try again runs, whatever was found (#8591)", () => {
    const error = new Error("no");
    Object.assign(state.search, { isError: true, error });
    for (const words of ["zzzz", "banquet"]) {
      const { result, rerender } = render(words);
      act(() => result.current.failure?.retry());
      // A read with nothing on hand forgets its failure as it asks again.
      Object.assign(state.search, {
        isError: false,
        error: null,
        isFetching: true,
      });
      rerender();
      expect(result.current.failure).toMatchObject({ error, retrying: true });
      expect(result.current.waiting).toBeNull();
      act(() => result.current.setTyped(`${words} x`));
      expect(result.current.failure).toBeNull();
      Object.assign(state.search, { isError: true, error, isFetching: false });
    }
  });

  it("says when part of the search ran out of time, never a miss, and tries again (#8591)", () => {
    state.search.data = { payload: {}, timedOutSources: ["members"] };
    const missed = typing("zzzz");
    expect(missed.current.lookedIn).toBeNull();
    expect(missed.current.failure?.error).toBeUndefined();
    expect(missed.current.failure?.line).toBe(SIDE_PANE_WORDS.searchTimedOut);
    missed.current.failure?.retry();
    expect(state.search.refetch).toHaveBeenCalledTimes(1);
    // Its button dims in place: the answer on hand stays while it asks again.
    state.search.isFetching = true;
    const again = typing("zzzz").current;
    expect(again.failure?.retrying).toBe(true);
    expect(again.waiting).toBeNull();
    state.search.isFetching = false;
    // Events were looked through to the end, so a miss there is a miss.
    act(() => missed.current.toggle("Events"));
    expect(missed.current.failure).toBeNull();
    expect(missed.current.lookedIn).toBe("Looked in events");
    expect(typing("banquet").current.failure?.line).toBe(
      SEARCH_WORDS.someMissing,
    );
  });

  it("says nothing of a part this member can't find anyway", () => {
    state.search.data = { payload: {}, timedOutSources: ["backwork"] };
    expect(typing("zzzz").current.failure).toBeNull();
  });

  it("finds a settings page by its name on the phone, and the rows beside your settings", () => {
    const settings = (typed: string) =>
      typing(typed, { app: "phone", links: SETTINGS_PHONE_LINKS.ios })
        .current.kinds.find(({ group }) => group === "Settings")
        ?.rows.map(({ label }) => label);
    expect(settings("theme")).toContain("Appearance");
    expect(settings("privacy policy")).toContain("Terms and privacy");
    expect(settings("release notes")).toContain("What's new");
    expect(settings("app store")).toContain("Rate Frapp");
  });

  it("finds a council only its channels, and on the phone your own settings", () => {
    state.council = true;
    const access = { ...ACCESS, kind: "council" } as const;
    const kinds = (find: ReturnType<typeof useFind>) =>
      find.kinds.map(({ group }) => group);
    expect(kinds(typing("zzzz", { access }).current)).toEqual(["Channels"]);
    const phone = typing("account", { access, app: "phone" }).current;
    expect(kinds(phone)).toEqual(["Channels", "Settings"]);
    expect(phone.kinds[1]?.rows.map(({ id }) => id)).toContain(
      "setting-delete-account",
    );
    // A chapter's own are refused to a council.
    expect(
      typing("chapter name", { access, app: "phone" }).current.kinds[1]?.rows,
    ).toEqual([]);
    state.council = false;
  });
});
