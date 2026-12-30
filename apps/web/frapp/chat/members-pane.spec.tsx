import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sharedConversationFixture,
  sharedListFixture,
  sharedPersonFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  CONVERSATION_MENU_WORDS,
  SIDE_PANE_WORDS,
  closeLabel,
} from "@repo/validation";
import { MembersPane, SharedMembersPane } from "./members-pane";
import { emojiSources, notoPath } from "@/tests/emoji";
import { groupRow } from "@/tests/outside-row";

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
  useChapterRoster: () => ({ data: shared.roster }),
}));
const shared = vi.hoisted(() => ({
  data: undefined as
    { chapters: unknown[]; people: { user_id: string }[] } | undefined,
  isError: false,
  refetch: vi.fn(),
  roster: [] as { user_id: string }[],
}));
vi.mock("@repo/hooks/conversation-people", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/conversation-people")>()),
  // The conversation the pane is drawn beside.
  useConversationPeople: () =>
    shared.data
      ? {
          personById: new Map(
            shared.data.people.map((person) => [person.user_id, person]),
          ),
          type: "COUNCIL_JOB",
          viewerId: "me",
        }
      : null,
  useSharedPeople: () => ({
    data: shared.data,
    isError: shared.isError,
    error: null,
    refetch: shared.refetch,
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

describe("the members of a channel between chapters", () => {
  const council = sharedListFixture([]).councils[0]!;
  const presidents = {
    ...sharedConversationFixture("p"),
    council,
    display_order: 0,
  };
  const pane = (props: { onOpenMember?: () => void } = {}) =>
    render(
      <SharedMembersPane channel={presidents} onClose={vi.fn()} {...props} />,
    );
  beforeEach(() => {
    shared.isError = false;
    shared.roster = [{ user_id: "mine" }];
    shared.data = {
      chapters: [
        {
          id: "chapter-1",
          name: "Alpha Test",
          mark_text: "AT",
          color: "#1F4E79",
        },
        { id: council.id, name: council.name, mark_text: "IFC", color: null },
      ],
      people: [
        sharedPersonFixture("theirs", { name: "Riley Example" }),
        sharedPersonFixture("mine", { name: "Quinn Example" }),
        sharedPersonFixture("cal", {
          name: "Cal Example",
          chapter_id: council.id,
          council: true,
          title: "VP Judicial",
        }),
      ],
    };
  });

  it("puts the council first with titles, then the chapters with their letters", () => {
    pane();
    const [first, second] = screen.getAllByRole("region").slice(-2);
    expect(first).toHaveAccessibleName("Council");
    expect(within(first!).getByText("VP Judicial")).toBeInTheDocument();
    expect(second).toHaveAccessibleName("Presidents");
    expect(within(second!).getAllByText("Alpha Test")).toHaveLength(2);
    expect(within(second!).getAllByText("AT")).toHaveLength(2);
  });

  it("opens a card for each of them, at another chapter too, but not for someone who has left", async () => {
    const onOpenMember = vi.fn();
    shared.data!.people.push(
      sharedPersonFixture("alone", {
        name: "Alex Example",
        chapter_id: null,
      }),
    );
    pane({ onOpenMember });
    expect(screen.queryByRole("button", { name: /Alex/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Riley/ }));
    await userEvent.click(screen.getByRole("button", { name: /Quinn/ }));
    expect(onOpenMember.mock.calls.map(([userId]) => userId)).toEqual([
      "theirs",
      "mine",
    ]);
  });

  it("says it is loading, or that it didn't load", () => {
    shared.data = undefined;
    pane();
    expect(
      screen.getByRole("status", { name: SIDE_PANE_WORDS.membersLoading }),
    ).toBeInTheDocument();
    cleanup();
    shared.isError = true;
    pane();
    expect(screen.getByText(SIDE_PANE_WORDS.membersFailed)).toBeInTheDocument();
  });
});

describe("the people of a group between chapters", () => {
  const group = groupRow("g");
  const pane = () =>
    render(<SharedMembersPane channel={group} onClose={vi.fn()} />);
  beforeEach(() => {
    shared.isError = false;
    shared.data = {
      chapters: group.chapters,
      people: [
        sharedPersonFixture("me", { name: "Quinn Example", title: null }),
        sharedPersonFixture("reid", { name: "Reid Miller" }),
        sharedPersonFixture("kai", {
          name: "Kai Reyes",
          chapter_id: "delta",
          title: "Social chair",
        }),
      ],
    };
  });

  it("stands under each chapter, the member's own first, with what each does", () => {
    pane();
    expect(
      screen.getByRole("heading", { name: CONVERSATION_MENU_WORDS.people }),
    ).toBeInTheDocument();
    const [mine, theirs] = screen.getAllByRole("region").slice(-2);
    expect(mine).toHaveAccessibleName("Alpha Test");
    expect(within(mine!).getAllByRole("listitem")).toHaveLength(2);
    expect(theirs).toHaveAccessibleName("Delta Nu Rho");
    expect(within(theirs!).getByText("Kai Reyes")).toBeInTheDocument();
    expect(within(theirs!).getByText("Social chair")).toBeInTheDocument();
  });

  it("holds a row for each of them, under as many headings, while they load", () => {
    shared.data = undefined;
    pane();
    const [mine, theirs, more] = screen.getByRole("status", {
      name: SIDE_PANE_WORDS.membersLoading,
    }).children;
    // The heading, then the rows.
    expect(mine!.children).toHaveLength(3);
    expect(theirs!.children).toHaveLength(2);
    expect(more).toBeUndefined();
  });
});
