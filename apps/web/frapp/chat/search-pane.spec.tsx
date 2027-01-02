import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEARCH_MIN_QUERY_LENGTH, type SearchFilters } from "@repo/hooks";
import { SEARCH_WORDS, SIDE_PANE_WORDS, closeLabel } from "@repo/validation";
import { useSearchParams } from "@repo/ui/web/page-move";
import { goBack, inShell } from "@/tests/in-shell";
import { SearchPane } from "./search-pane";
import { emojiSources, notoPath } from "@/tests/emoji";
import { InSidePane } from "@/tests/in-side-pane";

/**
 * Search inside a conversation (#6450's third slice, R15Messages). The
 * search itself is `useSearch` and its API, specified where they live;
 * these pin what the pane asks for and what it draws for each answer.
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
      { id: "c1", name: "Brothers", type: "PUBLIC" },
      { id: "c2", name: "Cabinet", type: "PUBLIC" },
    ],
  }),
}));
const names = vi.hoisted(() => () => ({
  byId: { u1: "Elias Brandt", u2: "Ravi Shah", u3: "Sam 🏈" },
  nameFor: (id: string) =>
    ({ u1: "Elias Brandt", u2: "Ravi Shah", u3: "Sam 🏈" })[id] ?? null,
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
// What is typed is asked for at once here; the wait is the hook's own.
vi.mock("@repo/hooks/use-debounced-value", () => ({
  useDebouncedValue: <T,>(value: T) => value,
}));
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@/lib/chat/viewer-id", () => ({ useChatViewerId: () => "u1" }));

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

function pane(onOpen = vi.fn(), onClose = vi.fn()) {
  render(
    <InSidePane onClose={onClose}>
      <SearchPane
        channelId="c1"
        name="Brothers"
        direct={false}
        onOpen={onOpen}
      />
    </InSidePane>,
  );
  return { onOpen, onClose };
}

const last = () => search.asked.at(-1);

beforeEach(() => {
  search.asked = [];
  search.answer = answer([]);
  search.held = false;
});
afterEach(cleanup);

describe("the search pane", () => {
  it("says what would start a search before there is one", () => {
    pane();
    expect(
      screen.getByText(SIDE_PANE_WORDS.searchHint(SEARCH_MIN_QUERY_LENGTH)),
    ).toBeInTheDocument();
  });

  it("starts inside this conversation, and turning the chip off searches everywhere", async () => {
    pane();
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.searchPlaceholder),
      "formal",
    );
    expect(last()).toEqual({ query: "formal", filters: { channelId: "c1" } });
    const chip = screen.getByRole("button", {
      name: SIDE_PANE_WORDS.searchIn("Brothers", false),
    });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(chip);
    expect(last()).toEqual({ query: "formal", filters: {} });
    // Still there to turn back on.
    expect(chip).toHaveAttribute("aria-pressed", "false");
  });

  it("counts what it found, lights the words, and names another conversation", async () => {
    search.answer = answer([
      hit("m1", "c1", "u1", "Formal is april 11. vote passed"),
      hit("m2", "c2", "u2", "formal venue wants a headcount"),
    ]);
    pane();
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.searchPlaceholder),
      "formal",
    );
    // Drawn over the list, and said once by the status line.
    expect(screen.getByRole("status")).toHaveTextContent(
      SIDE_PANE_WORDS.resultCount(2),
    );
    expect(screen.getAllByText(SIDE_PANE_WORDS.resultCount(2))).toHaveLength(2);
    const marks = [...document.querySelectorAll("mark")].map(
      (mark) => mark.textContent,
    );
    expect(marks).toEqual(["Formal", "formal"]);
    // Only the hit outside this conversation says where it is.
    expect(
      screen.getByText(SIDE_PANE_WORDS.resultIn("Cabinet", false)),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("list")).queryByText(
        SIDE_PANE_WORDS.resultIn("Brothers", false),
      ),
    ).toBeNull();
  });

  it("opens the result that is pressed, with its conversation", async () => {
    search.answer = answer([hit("m2", "c2", "u2", "formal venue")]);
    const { onOpen } = pane();
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.searchPlaceholder),
      "formal",
    );
    await userEvent.click(screen.getByRole("button", { name: /Ravi Shah/ }));
    expect(onOpen).toHaveBeenCalledWith({ channelId: "c2", messageId: "m2" });
  });

  it("says nothing matched, and never that when the search stopped early", async () => {
    pane();
    const field = screen.getByPlaceholderText(
      SIDE_PANE_WORDS.searchPlaceholder,
    );
    await userEvent.type(field, "formal");
    expect(screen.getByText(SIDE_PANE_WORDS.noResults)).toBeInTheDocument();
    cleanup();
    search.answer = answer([], true);
    pane();
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.searchPlaceholder),
      "formal",
    );
    expect(
      screen.getByText(SIDE_PANE_WORDS.searchTimedOut),
    ).toBeInTheDocument();
    expect(screen.queryByText(SIDE_PANE_WORDS.noResults)).toBeNull();
    // Nobody finished looking, so no count is said.
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("says a search failed, with a way to try again", async () => {
    const refetch = vi.fn();
    search.answer = {
      isFetching: false,
      isError: true,
      error: { status: 503 },
      refetch,
    };
    pane();
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.searchPlaceholder),
      "formal",
    );
    expect(screen.getByText(SIDE_PANE_WORDS.searchFailed)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("draws the list's shape while it searches", async () => {
    search.answer = {
      isFetching: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };
    pane();
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.searchPlaceholder),
      "formal",
    );
    expect(
      screen.getByLabelText(SIDE_PANE_WORDS.searching),
    ).toBeInTheDocument();
  });

  it("says that it asks again after too many searches, to a screen reader too", async () => {
    search.held = true;
    search.answer = {
      isFetching: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };
    pane();
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.searchPlaceholder),
      "formal",
    );
    expect(screen.getByRole("status")).toHaveTextContent(SEARCH_WORDS.tooMany);
    // And on screen, in place of the list's shape.
    expect(screen.getAllByText(SEARCH_WORDS.tooMany)).toHaveLength(2);
    expect(screen.queryByLabelText(SIDE_PANE_WORDS.searching)).toBeNull();
  });

  it("closes with its X, and with Escape once the field is empty", async () => {
    const { onClose } = pane();
    await userEvent.click(
      screen.getByRole("button", { name: closeLabel(SIDE_PANE_WORDS.search) }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    const field = screen.getByPlaceholderText(
      SIDE_PANE_WORDS.searchPlaceholder,
    );
    await userEvent.type(field, "formal{Escape}");
    // The first Escape is the text's.
    expect(field).toHaveValue("");
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

it("has its words and filters again when it is gone back to, and starts again when it is pressed for", async () => {
  /** The conversation, which has its search where its address says so. */
  const Chat = () =>
    useSearchParams().has("pane") ? (
      <SearchPane
        channelId="c1"
        name="Brothers"
        direct={false}
        onOpen={vi.fn()}
      />
    ) : null;
  inShell({
    at: "/chat?channel=c1",
    draw: ({ address }) => (address.startsWith("/chat") ? <Chat /> : null),
    sidebar: (go) => (
      <>
        <button onClick={() => go("/chat?channel=c1&pane=search")}>
          open search
        </button>
        <button onClick={() => go("/documents")}>elsewhere</button>
      </>
    ),
  });
  const field = () =>
    screen.getByPlaceholderText(SIDE_PANE_WORDS.searchPlaceholder);
  const chip = () =>
    screen.getByRole("button", {
      name: SIDE_PANE_WORDS.searchIn("Brothers", false),
    });
  await userEvent.click(screen.getByText("open search"));
  await userEvent.type(field(), "formal");
  await userEvent.click(chip());
  await userEvent.click(screen.getByText("elsewhere"));
  await goBack();
  expect(field()).toHaveValue("formal");
  expect(chip()).toHaveAttribute("aria-pressed", "false");
  await goBack();
  await userEvent.click(screen.getByText("open search"));
  expect(field()).toHaveValue("");
  expect(chip()).toHaveAttribute("aria-pressed", "true");
});

describe("emoji in people's names (#6796)", () => {
  it("draws a hit's author in Noto, keeping the characters", async () => {
    search.answer = answer([hit("m3", "c1", "u3", "formal venue")]);
    pane();
    await userEvent.type(
      screen.getByPlaceholderText(SIDE_PANE_WORDS.searchPlaceholder),
      "formal",
    );
    const author = screen.getByText(/^Sam/, { selector: "span" });
    expect(author).toHaveTextContent("Sam 🏈");
    expect(emojiSources(author)).toEqual([notoPath("🏈")]);
  });
});
