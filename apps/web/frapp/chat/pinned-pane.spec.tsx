import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MESSAGE_MENU_WORDS,
  SIDE_PANE_WORDS,
  moreLabel,
  EMPTY_PLACES,
  SYSTEM_SENDER_ID,
} from "@repo/validation";
import { PinnedPane } from "./pinned-pane";
import { SYSTEM_AVATAR_SRC } from "./row-people";
import { emojiSources, notoPath } from "@/tests/emoji";

/**
 * The pinned list beside a channel (#6450's third slice, R15Messages): every
 * pin the channel has, whole, with a way to its message, and Unpin for
 * whoever may pin.
 */
const pins = vi.hoisted(() => ({
  data: undefined as unknown[] | undefined,
  isError: false,
  refetch: vi.fn(),
}));
const viewer = vi.hoisted(() => ({
  id: "me" as string | null,
  blocks: {
    status: "ready" as string,
    ids: new Set<string>(),
    unblocked: new Set<string>(),
  },
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  usePinnedMessages: () => ({
    data: pins.data,
    isError: pins.isError,
    error: pins.isError ? { status: 503 } : null,
    refetch: pins.refetch,
  }),
  useAuthorAvatars: () => ({ data: undefined }),
  useChannels: () => ({ data: [{ id: "c2", name: "parking", type: "TEXT" }] }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useChapterRoster: () => ({ data: undefined }),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => `Person ${id}`,
    // One member goes by a nickname in chat (#8231).
    chatNameFor: (id: string) => (id === "u9" ? "Jordo" : `Person ${id}`),
    avatarFor: () => null,
    avatarTintFor: () => null,
    roleColorFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => viewer.id,
}));
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-safety")>()),
  useBlockedUserIds: () => viewer.blocks,
}));
vi.mock("@repo/hooks/use-chat-background", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-background")>()),
  useHolidayFlair: () => false,
  useHanukkahCandles: () => 0,
}));
vi.mock("@repo/hooks/mention-chips", () => ({
  useMentionChips: () => () => false,
}));

function pin(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    channel_id: "c1",
    sender_id: "u2",
    content: `pinned ${id}`,
    created_at: "2026-11-22T19:02:00Z",
    is_pinned: true,
    pinned_at: "2026-11-23T08:00:00Z",
    attachment_count: 0,
    ...overrides,
  };
}

const FORWARDED = {
  message_id: "m0",
  channel_id: "c2",
  sender_id: "u5",
  content: "Lot B is full",
  created_at: "2026-11-20T12:00:00Z",
  attachment_count: 0,
  gif: null,
  deleted: false,
};

const withClient = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
);

function pane(props: Partial<Parameters<typeof PinnedPane>[0]> = {}) {
  const handlers = { onGo: vi.fn(), onUnpin: vi.fn(), onClose: vi.fn() };
  const view = render(
    <PinnedPane channelId="c1" canManage={false} {...handlers} {...props} />,
    { wrapper: withClient },
  );
  return { ...handlers, ...view };
}

// A date is said without its year only in that year.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 30, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  pins.data = [];
  pins.isError = false;
  pins.refetch = vi.fn();
  viewer.id = "me";
  viewer.blocks = {
    status: "ready",
    ids: new Set(),
    unblocked: new Set(),
  };
});
afterEach(cleanup);

describe("the pinned pane", () => {
  it("draws each pin whole, with who wrote it and when it was pinned, and counts them", () => {
    pins.data = [pin("a"), pin("b")];
    pane();
    const first = screen.getAllByRole("article")[0]!;
    expect(within(first).getByText("Person u2")).toBeInTheDocument();
    expect(within(first).getByText("pinned a")).toBeInTheDocument();
    expect(
      within(first).getByText(SIDE_PANE_WORDS.pinnedOn("November 23")),
    ).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("draws what a pin with no words is: a forwarded copy, or a card's line", () => {
    pins.data = [
      pin("a", { content: "", forwarded_from: FORWARDED }),
      pin("b", {
        content: "",
        kind: "poll",
        payload: { question: "Which hall?" },
      }),
    ];
    pane();
    const [copy, poll] = screen.getAllByRole("article");
    expect(copy).toHaveTextContent("Forwarded");
    expect(copy).toHaveTextContent("Person u5");
    expect(copy).toHaveTextContent("in #parking");
    expect(copy).toHaveTextContent("Lot B is full");
    expect(poll).toHaveTextContent("Poll");
  });

  it("names who pinned it, you included, and draws today's line when no one is known (#7220)", () => {
    pins.data = [
      pin("a", { pinned_by: "u3" }),
      pin("b", { pinned_by: "me" }),
      pin("c", { pinned_by: null }),
    ];
    pane();
    const [byThem, byYou, byNobody] = screen.getAllByRole("article");
    expect(
      within(byThem!).getByText(
        SIDE_PANE_WORDS.pinnedByOn("Person u3", "November 23"),
      ),
    ).toBeInTheDocument();
    expect(
      within(byYou!).getByText(
        SIDE_PANE_WORDS.pinnedByOn("you", "November 23"),
      ),
    ).toBeInTheDocument();
    expect(
      within(byNobody!).getByText(SIDE_PANE_WORDS.pinnedOn("November 23")),
    ).toBeInTheDocument();
  });

  it("names people as the conversation does, by their nickname (#8231)", () => {
    pins.data = [
      pin("a", {
        sender_id: "u9",
        pinned_by: "u9",
        forwarded_from: { ...FORWARDED, sender_id: "u9" },
      }),
    ];
    pane();
    expect(screen.getAllByText("Jordo")).toHaveLength(2);
    expect(
      screen.getByText(SIDE_PANE_WORDS.pinnedByOn("Jordo", "November 23")),
    ).toBeInTheDocument();
  });

  it("draws Frapp's crest on a post the system wrote (#6133)", () => {
    pins.data = [pin("a", { sender_id: SYSTEM_SENDER_ID })];
    pane();
    expect(
      screen.getByRole("article").querySelector("img")?.getAttribute("src"),
    ).toBe(SYSTEM_AVATAR_SRC);
  });

  it("never names a pinner the viewer blocked, nor one the block list can't vouch for yet", () => {
    pins.data = [pin("a", { pinned_by: "u3" })];
    viewer.blocks = {
      status: "ready",
      ids: new Set(["u3"]),
      unblocked: new Set(),
    };
    pane();
    expect(
      screen.getByText(SIDE_PANE_WORDS.pinnedOn("November 23")),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Person u3/)).toBeNull();
    cleanup();
    viewer.blocks = {
      status: "loading",
      ids: new Set(),
      unblocked: new Set(),
    };
    pane();
    expect(
      screen.getByText(SIDE_PANE_WORDS.pinnedOn("November 23")),
    ).toBeInTheDocument();
  });

  it("gives a member who can't unpin no menu: the arrow and a press on the pin go to its message (#7899)", async () => {
    pins.data = [pin("a")];
    const { onGo } = pane();
    // A menu of one is no menu (Paul, 12-14).
    expect(
      screen.queryByRole("button", {
        name: moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")),
      }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", {
        name: SIDE_PANE_WORDS.goToPinOf("Person u2"),
      }),
    );
    expect(onGo).toHaveBeenCalledWith("a");
    onGo.mockClear();
    await userEvent.click(screen.getByRole("article"));
    expect(onGo).toHaveBeenCalledWith("a");
  });

  it("gives an officer the menu, Go to message and Unpin, and a press on the pin does nothing", async () => {
    pins.data = [pin("a")];
    const { onGo } = pane({ canManage: true });
    await userEvent.click(screen.getByRole("article"));
    expect(onGo).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", {
        name: moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")),
      }),
    );
    expect(
      screen.getAllByRole("menuitem").map((row) => row.textContent),
    ).toEqual([SIDE_PANE_WORDS.goToMessage, MESSAGE_MENU_WORDS.unpin]);
    await userEvent.click(
      screen.getByRole("menuitem", { name: SIDE_PANE_WORDS.goToMessage }),
    );
    expect(onGo).toHaveBeenCalledWith("a");
  });

  it("unpins for someone who can pin", async () => {
    pins.data = [pin("a")];
    const { onUnpin } = pane({ canManage: true });
    await userEvent.click(
      screen.getByRole("button", {
        name: moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")),
      }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.unpin }),
    );
    expect(onUnpin).toHaveBeenCalledWith("a");
  });

  it("still lets an officer unpin in the audit log, where nobody can pin (#7042)", async () => {
    pins.data = [pin("a", { is_pinned: true })];
    const { onUnpin } = pane({ canManage: true, isAuditLog: true });
    await userEvent.click(
      screen.getByRole("button", {
        name: moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")),
      }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: MESSAGE_MENU_WORDS.unpin }),
    );
    expect(onUnpin).toHaveBeenCalledWith("a");
  });

  it("gives a member no Unpin in the audit log", () => {
    pins.data = [pin("a", { is_pinned: true })];
    pane({ canManage: false, isAuditLog: true });
    expect(
      screen.queryByRole("button", {
        name: moreLabel(SIDE_PANE_WORDS.pinOf("Person u2")),
      }),
    ).toBeNull();
  });

  it("leaves out a blocked member's pin and a deleted one, and counts only the first", () => {
    pins.data = [
      pin("a"),
      pin("b", { sender_blocked: true }),
      pin("c", { is_deleted: true }),
    ];
    pane();
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByText(SIDE_PANE_WORDS.pinsHidden(1))).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_PLACES.pinned.line)).toBeNull();
  });

  it("says nothing is pinned yet in one line", () => {
    pane();
    expect(screen.getByText(EMPTY_PLACES.pinned.line)).toBeInTheDocument();
  });

  it("draws the list's shape while it loads, and says when it didn't", () => {
    pins.data = undefined;
    pane();
    expect(
      screen.getByLabelText(SIDE_PANE_WORDS.pinnedLoading),
    ).toBeInTheDocument();
    cleanup();
    pins.isError = true;
    pane();
    expect(screen.getByText(SIDE_PANE_WORDS.pinnedFailed)).toBeInTheDocument();
  });
});

describe("emoji in people's names (#6796)", () => {
  it("draws a pin's author in Noto, keeping the characters", () => {
    // The mocked name is "Person <id>", so this sender reads "Person 🏈".
    pins.data = [pin("a", { sender_id: "🏈" })];
    pane();
    const article = screen.getByRole("article");
    const author = within(article).getByText(/^Person/);
    expect(author).toHaveTextContent("Person 🏈");
    expect(emojiSources(author)).toEqual([notoPath("🏈")]);
  });
});
