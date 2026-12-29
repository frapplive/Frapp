import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";

const state = vi.hoisted(() => ({
  blocked: new Set<string>(),
  /** What the answer says of each, for someone the roster can't name. */
  people: [] as {
    user_id: string;
    name: string;
    avatar_url: string | null;
    chapter_name: string | null;
  }[],
  /** People at other chapters, blocked on the suggestions board (#8869). */
  others: [] as { id: string; created_at: string }[],
  unblockOther: vi.fn(),
  status: "ready" as "ready" | "loading" | "unavailable",
  gifs: { enabled: true, ready: true, pending: false, failed: false },
  receipts: { enabled: false, ready: true, pending: false, failed: false },
  setGifs: vi.fn(),
  setReceipts: vi.fn(),
  unblock: vi.fn(),
  retry: vi.fn(),
  paused: false,
  settingsFailed: false,
  refetchSettings: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());
const refreshMaskedCopies = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/chat-core/blocks", () => ({ refreshMaskedCopies }));
// The Unblock ask reads these at their own paths (`@repo/hooks/ask-first`);
// `use-frapp-client` is a .tsx module the package's `./*` export doesn't map.
vi.mock(
  "../../../../packages/hooks/src/use-frapp-client",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useFrappClient: () => ({}),
  }),
);
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-safety")>()),
  useUnblockMember: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUnblockEverywhere: () => ({
    mutateAsync: state.unblock,
    isPending: false,
  }),
  useBlockedUserIds: () => ({
    ids: state.blocked,
    people: state.people,
    unblocked: new Set(),
    isPaused: state.paused,
    status: state.status,
    retry: state.retry,
    isRetrying: false,
  }),
}));
vi.mock("@repo/hooks/use-suggestions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-suggestions")>()),
  useSuggestionBlocks: () => ({ data: state.others }),
  useUnblockSuggestionPerson: () => ({ mutateAsync: state.unblockOther }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => ({ data: { kind: "chapter" } }),
}));
const names = vi.hoisted(() => () => ({
  nameFor: (id: string) =>
    ({ u1: "Devin Okafor", u2: "Sam Whitlock" })[id] ?? null,
  avatarFor: () => null,
  avatarTintFor: () => null,
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: names,
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useAutoplayGifsSetting: () => ({
      ...state.gifs,
      setEnabled: state.setGifs,
    }),
    useReadReceiptsSetting: () => ({
      ...state.receipts,
      setEnabled: state.setReceipts,
    }),
    useUserSettings: () => ({
      data: state.settingsFailed ? undefined : {},
      isError: state.settingsFailed,
      refetch: state.refetchSettings,
    }),
    useMemberDisplayNames: names,
    useUnblockMember: () => ({
      mutateAsync: state.unblock,
      isPending: false,
    }),
    useFrappClient: () => ({}),
  };
});

import { CHAT_DENSITY_STORAGE_KEY } from "@repo/chat-core/density";
import { resetChatDensityForTests } from "@/lib/chat/chat-density";
import { ChatPage } from "./chat-page";

/** Settings › Chat in the new look (3F2, #7444; R12You). */
describe("Chat", () => {
  beforeEach(() => {
    state.blocked = new Set(["u2", "u1"]);
    state.others = [];
    state.people = [];
    state.status = "ready";
    state.paused = false;
    state.settingsFailed = false;
    state.gifs = { enabled: true, ready: true, pending: false, failed: false };
    state.receipts = {
      enabled: false,
      ready: true,
      pending: false,
      failed: false,
    };
    for (const fn of [
      state.setGifs,
      state.setReceipts,
      state.unblock,
      state.unblockOther,
      toast,
      refreshMaskedCopies,
    ]) {
      fn.mockReset();
    }
    state.unblock.mockResolvedValue(undefined);
    state.unblockOther.mockResolvedValue(undefined);
    window.localStorage.clear();
    resetChatDensityForTests();
  });

  it("draws each row with what it is set to", () => {
    render(<ChatPage />);
    expect(
      screen.getByRole("button", { name: /Chat density, Cozy/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Play GIFs automatically" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("switch", { name: "Read receipts" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("2 members")).toBeInTheDocument();
  });

  it("saves a switch at once", async () => {
    render(<ChatPage />);
    await userEvent.click(
      screen.getByRole("switch", { name: "Read receipts" }),
    );
    expect(state.setReceipts).toHaveBeenCalledWith(true);
  });

  it("keeps density on this browser", async () => {
    render(<ChatPage />);
    await userEvent.click(
      screen.getByRole("button", { name: /Chat density, Cozy/ }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: /Bubbles/ }),
    );
    expect(window.localStorage.getItem(CHAT_DENSITY_STORAGE_KEY)).toBe(
      "bubbles",
    );
  });

  it("draws no switch until settings answer", () => {
    state.gifs = { ...state.gifs, ready: false };
    render(<ChatPage />);
    expect(
      screen.queryByRole("switch", { name: "Play GIFs automatically" }),
    ).toBeNull();
  });

  it("says a failed save", () => {
    state.receipts = { ...state.receipts, failed: true };
    render(<ChatPage />);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't change read receipts.",
      }),
    );
  });

  it("lists blocked members by name inside the window, and unblocks after asking", async () => {
    render(<ChatPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Blocked members" }),
    );
    const names = screen.getAllByRole("listitem").map((row) => row.textContent);
    // Each row leads with the member's face, then their name.
    expect(names[0]).toMatch(/^DODevin Okafor/);
    expect(names[1]).toMatch(/^SWSam Whitlock/);
    expect(
      screen.getAllByRole("img").map((face) => face.getAttribute("aria-label")),
    ).toEqual(expect.arrayContaining(["Devin Okafor", "Sam Whitlock"]));
    await userEvent.click(
      screen.getAllByRole("button", { name: "Unblock" })[0]!,
    );
    expect(state.unblock).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      Array.from(dialog.querySelectorAll("button")).find(
        (button) => button.textContent === "Unblock",
      )!,
    );
    expect(state.unblock).toHaveBeenCalledWith("u1");
  });

  it("lists someone blocked on the suggestions board without a name, and unblocks them", async () => {
    state.others = [{ id: "b1", created_at: "2026-12-19T12:00:00.000Z" }];
    render(<ChatPage view="blocked" />);
    expect(screen.getByText("Someone at another chapter")).toBeInTheDocument();
    expect(screen.getByText(/^December 19/)).toBeInTheDocument();
    await userEvent.click(
      screen.getAllByRole("button", { name: "Unblock" }).at(-1)!,
    );
    const ask = screen.getByRole("dialog", { name: "Unblock this person?" });
    await userEvent.click(within(ask).getByRole("button", { name: "Unblock" }));
    expect(state.unblockOther).toHaveBeenCalledWith("b1");
    expect(state.unblock).not.toHaveBeenCalled();
  });

  it("counts them with the chapter's own", () => {
    state.others = [{ id: "b1", created_at: "2026-12-19T12:00:00.000Z" }];
    render(<ChatPage />);
    expect(screen.getByText("3 members")).toBeInTheDocument();
  });

  it("says so with nobody blocked", async () => {
    state.blocked = new Set();
    render(<ChatPage />);
    expect(screen.getByText("None")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Blocked members" }),
    );
    expect(screen.getByText(EMPTY_PLACES.blocked.line)).toBeInTheDocument();
  });

  it("offers Try again when the list didn't load", async () => {
    state.blocked = new Set();
    state.status = "unavailable";
    render(<ChatPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Blocked members" }),
    );
    expect(
      screen.getByText("Couldn't load your blocked members"),
    ).toBeInTheDocument();
  });

  it("shows someone from another chapter by name, photo and chapter, and unblocks them", async () => {
    state.blocked = new Set(["u1", "u9"]);
    state.people = [
      {
        user_id: "u1",
        name: "Devin Okafor",
        avatar_url: null,
        chapter_name: "Beta Theta Omega",
      },
      {
        user_id: "u9",
        name: "Riley Shaw",
        avatar_url: "https://files.example/riley.png",
        chapter_name: "Sigma Tau Phi",
      },
    ];
    render(<ChatPage view="blocked" />);
    const [devin, riley] = screen.getAllByRole("listitem");
    // Their chapter shows only when it isn't this one.
    expect(devin).not.toHaveTextContent("Beta Theta Omega");
    expect(riley).toHaveTextContent("Riley ShawSigma Tau Phi");
    expect(riley!.querySelector("img")).toHaveAttribute(
      "src",
      "https://files.example/riley.png",
    );
    await userEvent.click(
      within(riley!).getByRole("button", { name: "Unblock" }),
    );
    const ask = await screen.findByRole("dialog");
    await userEvent.click(within(ask).getByRole("button", { name: "Unblock" }));
    expect(state.unblock).toHaveBeenCalledWith("u9");
  });

  it("names a member the roster can't name as today's list does", async () => {
    state.blocked = new Set(["1a2b3c4d-0000"]);
    render(<ChatPage view="blocked" />);
    expect(screen.getByText(/^Member 1a2b/)).toBeInTheDocument();
  });

  it("offers no retry while the first read waits for the network", () => {
    state.blocked = new Set();
    state.status = "unavailable";
    state.paused = true;
    render(<ChatPage view="blocked" />);
    expect(screen.getByText(/You're offline/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });

  it("offers Try again where the account's settings didn't load", async () => {
    state.settingsFailed = true;
    state.gifs = { ...state.gifs, ready: false };
    state.receipts = { ...state.receipts, ready: false };
    render(<ChatPage />);
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(state.refetchSettings).toHaveBeenCalled();
  });
});
