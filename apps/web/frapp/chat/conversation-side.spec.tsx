import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { CONVERSATION_MENU_WORDS } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { ConversationSide } from "./conversation-side";
import type { SidePane } from "./side-pane";

/** What each pane is handed of the conversation; what it draws is its own spec's. */
const seen = vi.hoisted(() => ({
  props: {} as Record<string, unknown>,
  errorToast: vi.fn(),
  go: vi.fn(),
}));
const standIn = vi.hoisted(() => (props: Record<string, unknown>) => {
  seen.props = props;
  return null;
});
vi.mock("./thread-pane", () => ({ ThreadPane: standIn }));
vi.mock("./members-pane", () => ({ MembersPane: standIn }));
vi.mock("./search-pane", () => ({ SearchPane: standIn }));
vi.mock("./links-pane", () => ({ LinksPane: standIn }));
vi.mock("./pinned-pane", () => ({ PinnedPane: standIn }));
vi.mock("./create-pane", () => ({ CreatePane: standIn }));
vi.mock("./form-pages", () => ({ FormPagePane: standIn }));
vi.mock("./meeting-pane", () => ({ MeetingPane: standIn }));
vi.mock("./details-pane", () => ({ DetailsPane: standIn }));
vi.mock("../events/event-form", () => ({ NewEventPane: standIn }));
vi.mock("../shell/open-channel", () => ({
  useGoToConversation: () => seen.go,
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ui/toast")>()),
  errorToast: seen.errorToast,
}));

const message = (id: string, over: Partial<ChatMessage> = {}) =>
  ({ id, is_pinned: false, is_deleted: false, ...over }) as ChatMessage;
const LIVE = message("m1");
const chat = {
  messages: [
    LIVE,
    message("m2", { is_pinned: true }),
    message("m3", { is_pinned: true, is_deleted: true }),
    message("m4", { is_pinned: true }),
  ],
  scheduleFindTime: vi.fn(async () => undefined),
};
const panes = { backTo: () => undefined, close: vi.fn() };
const onGo = vi.fn();

function draw(side: SidePane, type = "PUBLIC") {
  seen.props = {};
  render(
    <ConversationSide
      side={side}
      panes={panes as never}
      channel={{ id: "c1", type } as ChatChannel}
      title="general"
      heading="# general"
      direct={type !== "PUBLIC"}
      viewerId="me"
      permissions={[]}
      canManage={false}
      isAuditLog={false}
      chat={chat as never}
      tools={{} as never}
      meeting={null}
      seeded={0}
      editingCard={null}
      stageCard={vi.fn()}
      onGo={onGo}
      onOpenMember={vi.fn()}
      openMemberId={null}
    />,
  );
  return seen.props;
}

beforeEach(() => vi.clearAllMocks());

describe("ConversationSide", () => {
  it("hands a thread and a form the conversation's live copy", () => {
    expect(draw({ kind: "thread", rootId: "m1" }).heldRoot).toBe(LIVE);
    expect(draw({ kind: "thread", rootId: "gone" }).heldRoot).toBeNull();
    const pressed = message("m1");
    expect(
      draw({ kind: "form", message: pressed, view: "answer" as never }),
    ).toMatchObject({ live: LIVE, pressed });
  });

  it("tells the pinned list which loaded messages are pinned and still there", () => {
    expect(draw({ kind: "pinned" }).loadedPins).toBe("m2,m4");
  });

  it("calls a group's members its people", () => {
    expect(draw({ kind: "members" }).title).toBeUndefined();
    expect(draw({ kind: "members" }, "GROUP_DM").title).toBe(
      CONVERSATION_MENU_WORDS.people,
    );
  });

  it("goes to a search hit here, or to the conversation it is in", () => {
    const open = draw({ kind: "search" }).onOpen as (hit: object) => void;
    open({ channelId: "c1", messageId: "m2" });
    expect(onGo).toHaveBeenCalledWith("m2");
    expect(seen.go).not.toHaveBeenCalled();
    open({ channelId: "c2", messageId: "m9" });
    expect(seen.go).toHaveBeenCalledTimes(1);
    expect(seen.go.mock.calls[0]?.[0]).toContain("m9");
  });

  it("links the event a Schedule made, and says when it stands alone", () => {
    const link = { messageId: "m1", optionId: "o1" };
    const { onCreated } = draw({
      kind: "schedule",
      schedule: { template: { key: "k" }, link } as never,
    }) as { onCreated: (id: string | null, name: string) => void };
    onCreated("e1", "Formal");
    expect(panes.close).toHaveBeenCalledTimes(1);
    expect(chat.scheduleFindTime).toHaveBeenCalledWith({
      ...link,
      eventId: "e1",
    });
    expect(seen.errorToast).not.toHaveBeenCalled();
    onCreated(null, "Formal");
    expect(seen.errorToast).toHaveBeenCalledTimes(1);
    // The create's own answer was lost: it has said so already.
    onCreated(null, "");
    expect(seen.errorToast).toHaveBeenCalledTimes(1);
    expect(chat.scheduleFindTime).toHaveBeenCalledTimes(1);
  });
});
