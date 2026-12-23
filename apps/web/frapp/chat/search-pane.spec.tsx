import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEARCH_MIN_QUERY_LENGTH, type SearchFilters } from "@repo/hooks";
import { matchWords } from "@repo/hooks/lit-words";
import { SIDE_PANE_WORDS, closeLabel } from "@repo/validation";
import { lit, SearchPane } from "./search-pane";
import { emojiSources, notoPath } from "@/tests/emoji";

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
}));

vi.mock("@repo/hooks/use-search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-search")>()),
  useSearch: (query: string, filters?: SearchFilters) => {
    search.asked.push({ query, filters });
    return search.answer;
  },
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
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    byId: { u1: "Elias Brandt", u2: "Ravi Shah", u3: "Sam 🏈" },
    nameFor: (id: string) =>
      ({ u1: "Elias Brandt", u2: "Ravi Shah", u3: "Sam 🏈" })[id] ?? null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
// What is typed is asked for at once here; the wait is the hook's own.
vi.mock("@repo/hooks/use-debounced-value", () => ({
  useDebouncedValue: <T,>(value: T) => value,
}));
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
    <SearchPane
      channelId="c1"
      name="Brothers"
      direct={false}
      onOpen={onOpen}
      onClose={onClose}
    />,
  );
  return { onOpen, onClose };
}

const last = () => search.asked.at(-1);

beforeEach(() => {
  search.asked = [];
  search.answer = answer([]);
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

describe("lighting the match", () => {
  it("lights every place a searched word appears, whatever its case", () => {
    render(<p>{lit("Formal deposit for the formal", matchWords("formal"))}</p>);
    expect(
      [...document.querySelectorAll("mark")].map((mark) => mark.textContent),
    ).toEqual(["Formal", "formal"]);
    expect(document.querySelector("p")?.textContent).toBe(
      "Formal deposit for the formal",
    );
  });

  it("takes the longer word where two start at the same place", () => {
    render(<p>{lit("formally", matchWords("form formal"))}</p>);
    expect(document.querySelector("mark")?.textContent).toBe("formal");
  });

  it("leaves the words alone with nothing to light", () => {
    render(<p>{lit("house rules", matchWords("  "))}</p>);
    expect(document.querySelector("mark")).toBeNull();
  });

  it("draws each emoji as Noto's, lit or not, keeping the words (#6735)", () => {
    render(<p>{lit("Formal 🎉 at 7 👍🏽", matchWords("formal 👍🏽"))}</p>);
    expect(emojiSources(document)).toEqual([
      "/emoji/16.0.0/1f389.png",
      "/emoji/16.0.0/1f44d-1f3fd.png",
    ]);
    const marks = [...document.querySelectorAll("mark")];
    expect(marks.map((mark) => mark.textContent)).toEqual(["Formal", "👍🏽"]);
    expect(emojiSources(marks[1]!)).toEqual(["/emoji/16.0.0/1f44d-1f3fd.png"]);
    expect(document.querySelector("p")?.textContent).toBe("Formal 🎉 at 7 👍🏽");
  });

  it("never cuts an emoji: a word inside one lights it whole", () => {
    render(<p>{lit("nice 👍🏽 and 👨‍👩‍👧", matchWords("👍 👨"))}</p>);
    const marks = [...document.querySelectorAll("mark")];
    expect(marks.map((mark) => mark.textContent)).toEqual(["👍🏽", "👨‍👩‍👧"]);
    expect(
      [...document.querySelectorAll("img")].map((img) =>
        img.getAttribute("src"),
      ),
    ).toEqual([
      "/emoji/16.0.0/1f44d-1f3fd.png",
      "/emoji/16.0.0/1f468-200d-1f469-200d-1f467.png",
    ]);
    expect(document.querySelector("p")?.textContent).toBe("nice 👍🏽 and 👨‍👩‍👧");
  });

  it("lights the right letters when lowercasing would lengthen one", () => {
    render(<p>{lit("İlker Şahin said 👍🏽", matchWords("said 👍🏽"))}</p>);
    expect(
      [...document.querySelectorAll("mark")].map((mark) => mark.textContent),
    ).toEqual(["said", "👍🏽"]);
    expect(document.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f44d-1f3fd.png",
    );
  });

  it("draws emoji with nothing to light too", () => {
    render(<p>{lit("house 🏠", matchWords(""))}</p>);
    expect(document.querySelector("img")?.getAttribute("src")).toBe(
      "/emoji/16.0.0/1f3e0.png",
    );
  });
});
