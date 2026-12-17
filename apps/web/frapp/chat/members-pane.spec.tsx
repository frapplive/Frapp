import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SIDE_PANE_WORDS, closeLabel } from "@repo/validation";
import { MembersPane } from "./members-pane";
import { emojiSources, notoPath } from "@/tests/emoji";

/**
 * The members beside a channel (#6450's second slice, R6Chat). The grouping
 * itself is `groupChannelMembersByTier`, specified where it lives; these pin
 * what the pane draws from it.
 */
type Member = {
  user_id: string;
  role_rank: number | null;
  title: string | null;
  tier_id: string | null;
  tier_name: string | null;
  tier_rank: number | null;
};
const members = vi.hoisted(() => ({ data: [] as Member[] | undefined }));
const names = vi.hoisted(() => ({ override: {} as Record<string, string> }));
const presence = vi.hoisted(() => ({
  isReady: true,
  away: new Set<string>(),
}));

// The shared grouping hook (`useChannelMemberGroups`) reads these from their
// own modules.
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useChannelMembers: () => ({
    data: members.data,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    byId: Object.fromEntries(
      (members.data ?? []).map((m) => [
        m.user_id,
        names.override[m.user_id] ?? `Name ${m.user_id}`,
      ]),
    ),
    avatarFor: () => null,
    avatarTintFor: () => null,
    roleColorFor: (id: string) => (id === "a" ? "#E5484D" : null),
  }),
}));
vi.mock("@/lib/providers/chapter-presence-provider", () => ({
  useChapterPresenceContext: () => ({
    isReady: presence.isReady,
    statusOf: (id: string) => (presence.away.has(id) ? "idle" : "online"),
  }),
}));

afterEach(() => {
  cleanup();
  presence.isReady = true;
  presence.away.clear();
  names.override = {};
});

function member(id: string, officer: boolean): Member {
  return officer
    ? {
        user_id: id,
        role_rank: 1,
        title: "President",
        tier_id: "t1",
        tier_name: "Exec board",
        tier_rank: 1,
      }
    : {
        user_id: id,
        role_rank: null,
        title: null,
        tier_id: null,
        tier_name: null,
        tier_rank: null,
      };
}

describe("the members pane", () => {
  it("groups readers by tier with their count, and an officer's title under their name", () => {
    members.data = [member("a", true), member("b", false)];
    render(<MembersPane channelId="c1" onClose={vi.fn()} />);
    const exec = screen.getByRole("region", { name: "Exec board" });
    expect(within(exec).getByText("Name a")).toBeInTheDocument();
    expect(within(exec).getByText("President")).toBeInTheDocument();
    expect(within(exec).getByText("1")).toBeInTheDocument();
    // Two readers fit on screen: no search field.
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByPlaceholderText(/Search/)).toBeNull();
  });

  it("offers a search past twelve readers, and says when no one matches", async () => {
    members.data = Array.from({ length: 13 }, (_, index) =>
      member(`m${index}`, false),
    );
    render(<MembersPane channelId="c1" onClose={vi.fn()} />);
    const field = screen.getByPlaceholderText(
      SIDE_PANE_WORDS.searchMembers(13),
    );
    await userEvent.type(field, "zzz");
    expect(screen.getByText(SIDE_PANE_WORDS.noMemberMatch)).toBeInTheDocument();
  });

  it("closes with its X", async () => {
    members.data = [member("a", true)];
    const onClose = vi.fn();
    render(<MembersPane channelId="c1" onClose={onClose} />);
    await userEvent.click(
      screen.getByRole("button", { name: closeLabel(SIDE_PANE_WORDS.members) }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("dims an away member's face and says the word, never before presence loads (#6680)", () => {
    members.data = [member("a", true), member("b", false)];
    presence.away.add("b");
    render(<MembersPane channelId="c1" onClose={vi.fn()} />);
    expect(
      screen.getByRole("img", { name: "Name b, Idle" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Name a" })).toBeInTheDocument();
    cleanup();
    presence.isReady = false;
    render(<MembersPane channelId="c1" onClose={vi.fn()} />);
    expect(screen.getByRole("img", { name: "Name b" })).toBeInTheDocument();
  });

  it("opens a member's profile beside the list, and marks whose is open", async () => {
    members.data = [member("a", true), member("b", false)];
    const onOpenMember = vi.fn();
    const { rerender } = render(
      <MembersPane
        channelId="c1"
        onClose={vi.fn()}
        onOpenMember={onOpenMember}
      />,
    );
    const row = screen.getByRole("button", { name: /Name a/ });
    expect(row).toHaveAttribute("aria-haspopup", "dialog");
    await userEvent.click(row);
    expect(onOpenMember).toHaveBeenCalledWith("a", row);
    rerender(
      <MembersPane
        channelId="c1"
        onClose={vi.fn()}
        onOpenMember={onOpenMember}
        openId="a"
      />,
    );
    expect(screen.getByRole("button", { name: /Name a/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("button", { name: /Name b/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("draws an officer's title in their role's colour", () => {
    members.data = [member("a", true)];
    render(<MembersPane channelId="c1" onClose={vi.fn()} />);
    expect(screen.getByText("President")).toHaveStyle({ color: "#E5484D" });
  });

  it("draws the list's shape while it loads", () => {
    members.data = undefined;
    render(<MembersPane channelId="c1" onClose={vi.fn()} />);
    expect(
      screen.getByLabelText(SIDE_PANE_WORDS.membersLoading),
    ).toBeInTheDocument();
  });
});

describe("emoji in people's names (#6796)", () => {
  it("draws a member's name in Noto, keeping the characters", () => {
    const sam = `Sam ${String.fromCodePoint(0x1f3c8)}`;
    members.data = [member("a", false)];
    names.override = { a: sam };
    render(<MembersPane channelId="c1" onClose={vi.fn()} />);
    const name = screen.getByText(/^Sam/, { selector: "p" });
    expect(name).toHaveTextContent(sam);
    expect(emojiSources(name)).toEqual([notoPath("🏈")]);
  });
});
