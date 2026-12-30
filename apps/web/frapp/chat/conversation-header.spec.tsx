import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHANNEL_VIEW_WORDS, CONVERSATION_MENU_WORDS } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import type { Face } from "@repo/ui/web/face";
import { groupRow, outsideRow } from "@/tests/outside-row";
import { ConversationHeader } from "./conversation-header";
import type { ConversationPanes } from "./use-conversation-panes";

const faces = vi.hoisted(() => ({
  names: [] as string[],
  letters: [] as (string | null | undefined)[],
}));
const width = vi.hoisted(() => ({ current: 1000 }));
const presence = vi.hoisted(() => ({ lineOf: vi.fn(), statusOf: vi.fn() }));
vi.mock("@repo/ui/web/face", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/face")>()),
  Face: ({ name, chapter }: ComponentProps<typeof Face>) => {
    faces.names.push(name ?? "");
    faces.letters.push(chapter?.mark_text);
    return null;
  },
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "me",
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => `Person ${id}`,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: width.current }),
}));
vi.mock("@/lib/providers/chapter-presence-provider", () => ({
  useChapterPresenceContext: () => ({
    isReady: true,
    ...presence,
  }),
}));

const panes = {
  toggle: vi.fn(),
  showMembers: vi.fn(),
  closeMembers: vi.fn(),
};

function draw(
  channel: Partial<ChatChannel>,
  over: {
    side?: string;
    memberCount?: number | null;
    onOpenPerson?: (anchor: HTMLElement) => void;
  } = {},
) {
  const direct = channel.type !== "PUBLIC";
  return render(
    <ConversationHeader
      channel={{ id: "c1", ...channel } as ChatChannel}
      title="general"
      heading={direct ? "general" : "# general"}
      direct={direct}
      viewerId="me"
      memberCount={over.memberCount ?? null}
      meeting={null}
      entries={[]}
      onOpenPerson={over.onOpenPerson}
      panes={
        {
          ...panes,
          side: over.side ? { kind: over.side } : null,
        } as unknown as ConversationPanes
      }
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  faces.names = [];
  faces.letters = [];
  width.current = 1000;
  presence.statusOf.mockReturnValue("online");
  presence.lineOf.mockImplementation((id: string) => `${id} is online`);
});

describe("ConversationHeader", () => {
  it("counts who reads a channel once that is known", () => {
    const line = CHANNEL_VIEW_WORDS.memberCount(24);
    const { unmount } = draw({ type: "PUBLIC" });
    expect(screen.getByRole("heading", { name: "# general" })).toBeTruthy();
    expect(screen.queryByText(line)).toBeNull();
    unmount();
    draw({ type: "PUBLIC" }, { memberCount: 24 });
    expect(screen.getByText(line)).toBeTruthy();
  });

  it("shows a group's first three others and counts everyone", () => {
    draw({ type: "GROUP_DM", member_ids: ["me", "u2", "u3", "u4", "u5"] });
    expect(faces.names).toEqual(["Person u2", "Person u3", "Person u4"]);
    expect(
      screen.getByText(CONVERSATION_MENU_WORDS.peopleCount(5)),
    ).toBeTruthy();
  });

  it("shows whether the other person is online", () => {
    draw({ type: "DM", member_ids: ["me", "u2"] });
    expect(faces.names).toEqual(["general"]);
    expect(screen.getByText("u2 is online")).toBeTruthy();
  });

  it("says what someone at another chapter does and where, never asking who is online", () => {
    // They can be a member here too, whom presence would answer for.
    draw(outsideRow("d1"));
    expect(screen.getByText("President, Delta Nu Rho")).toBeTruthy();
    expect(faces.letters).toEqual(["ΔΝΡ"]);
    expect(presence.lineOf).not.toHaveBeenCalled();
    expect(presence.statusOf).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Pinned" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Members" })).toBeNull();
  });

  it("says the chapter alone for someone out of office", () => {
    const { person } = outsideRow("d1");
    draw(outsideRow("d1", { person: { ...person, title: null } }));
    expect(screen.getByText("Delta Nu Rho")).toBeTruthy();
  });

  it("shows a group between chapters by its people's own names, counting the member", () => {
    draw(groupRow("g1"));
    expect(faces.names).toEqual(["Kai Reyes", "Reid Miller"]);
    // Everyone's message wears their chapter, so the header's faces don't.
    expect(faces.letters).toEqual([undefined, undefined]);
    expect(screen.getByText("3 people, 2 chapters")).toBeTruthy();
    expect(presence.lineOf).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Pinned" })).toBeNull();
  });

  it("counts a group's people alone with a council in it, and the member alone once everyone has left", () => {
    const { chapters } = groupRow("g1");
    const { unmount } = draw(
      groupRow("g1", {
        chapters: chapters.map((chapter, index) =>
          index === 0 ? chapter : { ...chapter, kind: "council" as const },
        ),
      }),
    );
    expect(screen.getByText("3 people")).toBeTruthy();
    unmount();
    faces.names = [];
    draw(
      groupRow("g1", {
        people: [],
        member_ids: [],
        chapters: chapters.slice(0, 1),
        closed: "gone",
      }),
    );
    expect(faces.names).toEqual([]);
    expect(screen.getByText("1 person")).toBeTruthy();
  });

  it("starts a group everyone has left on the edge, and names it as any other", () => {
    const header = (over: Parameters<typeof groupRow>[1]) => {
      const { container } = draw(groupRow("g1", over));
      const [first] = container.querySelector("header")!.children;
      const name = screen.getByRole("heading", { name: "general" });
      cleanup();
      return { startsOnName: first!.contains(name), look: name.className };
    };
    const full = header({});
    const left = header({ people: [], member_ids: [], closed: "gone" });
    expect(full.startsOnName).toBe(false);
    expect(left).toEqual({ startsOnName: true, look: full.look });
  });

  it("keeps two of a group's faces where the name has little room", () => {
    width.current = 380;
    draw({ type: "GROUP_DM", member_ids: ["me", "u2", "u3", "u4"] });
    expect(faces.names).toEqual(["Person u2", "Person u3"]);
  });

  it("opens their card from their name or their face, where one opens", () => {
    const onOpenPerson = vi.fn();
    const { unmount } = draw(outsideRow("d1"), { onOpenPerson });
    const name = screen.getByRole("button", { name: "general" });
    const [face] = screen.getAllByRole("button", { hidden: true });
    fireEvent.click(name);
    fireEvent.click(face!);
    expect(onOpenPerson.mock.calls).toEqual([[name], [face]]);
    expect(screen.getByRole("heading", { name: "general" })).toBeTruthy();
    unmount();
    draw(outsideRow("d1"));
    expect(screen.queryByRole("button", { name: "general" })).toBeNull();
  });

  it("presses the symbol of the pane that is open, and toggles each", () => {
    draw({ type: "PUBLIC" }, { side: "pinned" });
    const pressed = (name: string) =>
      screen.getByRole("button", { name }).getAttribute("aria-pressed");
    expect(["Search", "Pinned", "Members"].map(pressed)).toEqual([
      "false",
      "true",
      "false",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    fireEvent.click(screen.getByRole("button", { name: "Pinned" }));
    expect(panes.toggle.mock.calls).toEqual([["search"], ["pinned"]]);
    fireEvent.click(screen.getByRole("button", { name: "Members" }));
    expect(panes.showMembers).toHaveBeenCalledTimes(1);
  });

  it("closes Members when they are the pane that is open", () => {
    draw({ type: "PUBLIC" }, { side: "members" });
    fireEvent.click(screen.getByRole("button", { name: "Members" }));
    expect(panes.closeMembers).toHaveBeenCalledTimes(1);
    expect(panes.showMembers).not.toHaveBeenCalled();
  });
});
