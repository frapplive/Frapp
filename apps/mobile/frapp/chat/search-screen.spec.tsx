import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchFilters } from "@repo/hooks";

/**
 * A search inside a conversation on the phone (#6993): web's `SearchPane`
 * (`apps/web/frapp/chat/search-pane.spec.tsx`) as a pushed screen. The
 * search itself is `useSearch` and its API, specified where they live;
 * these pin what the screen asks for and draws, in web's words, and where a
 * result leads.
 */
type Answer = {
  data?: { payload: { messages: unknown[] }; timedOutSources: string[] };
  isFetching: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
};
const search = vi.hoisted(() => ({
  asked: [] as { query: string; filters: SearchFilters | undefined }[],
  answer: {} as Answer,
  held: false,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
// The search is `useConversationSearch`'s, so each read is answered where it
// imports it from.
vi.mock("@repo/hooks/use-search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-search")>()),
  useSearch: (query: string, filters?: SearchFilters) => {
    search.asked.push({ query, filters });
    return search.answer;
  },
}));
vi.mock("@repo/hooks/search-pace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/search-pace")>()),
  useSearchHeld: () => search.held,
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannels: () => ({
    data: [
      { id: "c1", name: "Brothers", type: "TEXT" },
      { id: "c2", name: "Cabinet", type: "TEXT" },
    ],
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
const names = vi.hoisted(() => () => ({
  byId: { u1: "Elias Brandt", u2: "Ravi Shah" },
  nameFor: (id: string) =>
    ({ u1: "Elias Brandt", u2: "Ravi Shah" })[id] ?? null,
  avatarFor: () => null,
  avatarTintFor: () => null,
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: names,
  useChapterDisplayNames: names,
}));
vi.mock("@repo/hooks/shared-conversations", async (importOriginal) => {
  const { nothingShared } =
    await import("@repo/hooks/shared-conversation-fixtures");
  return {
    ...(await importOriginal<
      typeof import("@repo/hooks/shared-conversations")
    >()),
    ...nothingShared(await import("@repo/hooks/use-chat")),
  };
});
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  ...(await (
    await import("@/test/between-chapters")
  ).betweenChaptersHooks(await import("@repo/hooks/use-chat"))),
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
  useViewerUserId: () => "u1",
}));
// What is typed is asked for at once here; the wait is the hook's own.
vi.mock("@repo/hooks/use-debounced-value", () => ({
  useDebouncedValue: <T,>(value: T) => value,
}));

import { useRouter } from "expo-router";
import { SEARCH_MIN_QUERY_LENGTH } from "@repo/hooks/use-search";
import { AccessibilityInfo } from "react-native";
import { SEARCH_WORDS, SIDE_PANE_WORDS } from "@repo/validation";
import { resetJumpRequests, useJumpRequests } from "@/frapp/chat/jump-request";
import { SearchScreen } from "@/frapp/chat/search-screen";
import { channelPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { flatStyle } from "@/test/flat-style";

function hit(id: string, channelId: string, sender: string, content: string) {
  return {
    id,
    channel_id: channelId,
    sender_id: sender,
    content,
    created_at: "2026-11-15T19:02:00Z",
    attachment_count: 0,
  };
}

function answer(messages: unknown[], timedOut = false): Answer {
  return {
    data: {
      payload: { messages },
      timedOutSources: timedOut ? ["messages"] : [],
    },
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  };
}

const last = () => search.asked.at(-1);

describe("a search inside a conversation on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    search.asked = [];
    search.answer = answer([]);
    search.held = false;
    resetJumpRequests();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <SearchScreen channelId="c1" />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const type = async (words: string) => {
    const field = tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === SIDE_PANE_WORDS.searchPlaceholder,
    );
    await act(async () => field.props.onChangeText(words));
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const pressLabel = async (label: string) => {
    const node = pressables().find(
      (each) => each.props.accessibilityLabel === label,
    );
    if (!node) throw new Error(`No button "${label}"`);
    await act(async () => node.props.onPress());
  };
  const pressText = async (words: string) => {
    const node = pressables().find((each) =>
      screenText({ root: each } as unknown as ReactTestRenderer).includes(
        words,
      ),
    );
    if (!node) throw new Error(`Nothing to press with "${words}"`);
    await act(async () => node.props.onPress());
  };

  it("says what would start a search before there is one", async () => {
    await draw();
    expect(screenText(tree!)).toContain(
      SIDE_PANE_WORDS.searchHint(SEARCH_MIN_QUERY_LENGTH),
    );
  });

  it("starts inside this conversation, and turning the chip off searches everywhere", async () => {
    await draw();
    await type("dues");
    expect(last()).toEqual({ query: "dues", filters: { channelId: "c1" } });
    await pressLabel(SIDE_PANE_WORDS.searchIn("Brothers", false));
    expect(last()).toEqual({ query: "dues", filters: {} });
  });

  it("counts what it found and names another conversation's result", async () => {
    search.answer = answer([
      hit("m1", "c1", "u2", "Dues are due Friday"),
      hit("m2", "c2", "u1", "Cabinet talked dues"),
    ]);
    await draw();
    await type("dues");
    const text = screenText(tree!);
    expect(text).toContain(SIDE_PANE_WORDS.resultCount(2));
    expect(text).toContain("Ravi Shah");
    expect(text).toContain(SIDE_PANE_WORDS.resultIn("Cabinet", false));
    // This conversation's own result names no place: "in # Brothers" is
    // only the chip's.
    expect(
      text
        .split("\n")
        .filter((line) => line === SIDE_PANE_WORDS.resultIn("Brothers", false)),
    ).toHaveLength(1);
  });

  it("goes back to this conversation's message, asking it to jump", async () => {
    search.answer = answer([hit("m1", "c1", "u2", "Dues are due Friday")]);
    const jumped: string[] = [];
    function Listener() {
      useJumpRequests("c1", (id) => jumped.push(id), true);
      return null;
    }
    await draw();
    await type("dues");
    await pressText("Friday");
    expect(useRouter().back).toHaveBeenCalledTimes(1);
    await act(async () => {
      create(<Listener />);
    });
    expect(jumped).toEqual(["m1"]);
  });

  it("opens another conversation at its message, in this screen's place", async () => {
    search.answer = answer([hit("m2", "c2", "u1", "Cabinet talked dues")]);
    await draw();
    await type("dues");
    await pressText("Cabinet talked");
    expect(useRouter().replace).toHaveBeenCalledWith(channelPath("c2", "m2"));
    expect(useRouter().back).not.toHaveBeenCalled();
  });

  it("says nothing matched, and never that when the search stopped early", async () => {
    await draw();
    await type("dues");
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.noResults);
    search.answer = answer([], true);
    await type("dues ");
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.searchTimedOut);
    expect(screenText(tree!)).not.toContain(SIDE_PANE_WORDS.noResults);
  });

  it("says a search failed, with a way to try again", async () => {
    const refetch = vi.fn();
    search.answer = {
      isFetching: false,
      isError: true,
      error: { status: 503 },
      refetch,
    };
    await draw();
    await type("dues");
    expect(screenText(tree!)).toContain(SIDE_PANE_WORDS.searchFailed);
  });

  it("puts the From pick on the pill in web's words, and asks for that sender", async () => {
    await draw();
    const from = tree!.root.find(
      (node) =>
        node.props.label === SIDE_PANE_WORDS.from &&
        typeof node.props.onChange === "function" &&
        Array.isArray(node.props.options),
    );
    await act(async () => from.props.onChange("u2"));
    expect(screenText(tree!)).toContain(
      SIDE_PANE_WORDS.fromPicked("Ravi Shah"),
    );
    await type("dues");
    expect(last()?.filters).toEqual({ channelId: "c1", fromUserId: "u2" });
  });

  it("says the Date filter by its name until a range is picked", async () => {
    await draw();
    expect(
      pressables().some(
        (node) =>
          node.props.accessibilityLabel ===
          `${SIDE_PANE_WORDS.date}, ${SIDE_PANE_WORDS.date}`,
      ),
    ).toBe(true);
  });

  it("lights the searched words in a result", async () => {
    search.answer = answer([hit("m1", "c1", "u2", "Dues are due Friday")]);
    await draw();
    await type("due");
    const marks = tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          (() => {
            const style = flatStyle(node.props.style) as Record<
              string,
              unknown
            >;
            return "backgroundColor" in style && "borderRadius" in style;
          })(),
      )
      .map((node) => node.props.children);
    expect(marks).toEqual(["Due", "due"]);
  });

  it("tries a failed search again from its card", async () => {
    const refetch = vi.fn();
    search.answer = {
      isFetching: false,
      isError: true,
      error: { status: 503 },
      refetch,
    };
    await draw();
    await type("dues");
    const retry = pressables().find((node) =>
      screenText({ root: node } as unknown as ReactTestRenderer).includes(
        "Try again",
      ),
    );
    expect(retry).toBeDefined();
    await act(async () => retry!.props.onPress());
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("says that it asks again after too many searches, to a screen reader too", async () => {
    const announce = vi.spyOn(AccessibilityInfo, "announceForAccessibility");
    search.held = true;
    search.answer = {
      isFetching: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };
    await draw();
    await type("dues");
    expect(screenText(tree!)).toContain(SEARCH_WORDS.tooMany);
    expect(announce).toHaveBeenCalledWith(SEARCH_WORDS.tooMany);
  });
});
