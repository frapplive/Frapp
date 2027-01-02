import { act, render, waitFor } from "@testing-library/react";
import { useContext } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { MovePageContext, type MovePage } from "@repo/hooks/still-here";
import { CONVERSATION_MENU_WORDS } from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { setAddress } from "@/tests/address-search-params";
import { followHistory, moveTo, readScreen } from "../shell/screen-history";
import { ConversationSide } from "./conversation-side";
import { rememberFormRow } from "./form-rows";
import type { SidePane } from "./side-pane";

/** What each pane is handed of the conversation; what it draws is its own spec's. */
const seen = vi.hoisted(() => ({
  props: {} as Record<string, unknown>,
  toast: vi.fn(),
  errorToast: vi.fn(),
  go: vi.fn(),
  opened: vi.fn(),
  taken: null as string | null,
  takenOf: null as object | null,
  movePage: null as MovePage | null,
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
vi.mock("./create-pane", async () => {
  const { useEffect } = await import("react");
  return {
    CreatePane: (props: Record<string, unknown>) => {
      useEffect(() => seen.opened(), []);
      return standIn(props);
    },
  };
});
vi.mock("./form-pages", () => ({
  FormPagePane: (props: Record<string, unknown>) => {
    seen.movePage = useContext(MovePageContext);
    return standIn(props);
  },
}));
vi.mock("./meeting-pane", () => ({ MeetingPane: standIn }));
vi.mock("./details-pane", () => ({ DetailsPane: standIn }));
vi.mock("../events/event-form", () => ({ NewEventPane: standIn }));
vi.mock("@repo/hooks/use-find-time-schedule", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/use-find-time-schedule")
  >()),
  useFindTimeTaken: (link: object) => {
    seen.takenOf = link;
    return seen.taken;
  },
}));
vi.mock("@repo/ui/web/page-move", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/page-move")>()),
  useOpen: () => seen.go,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/web/toast")>()),
  toast: seen.toast,
  errorToast: seen.errorToast,
}));

const message = (id: string, over: Partial<ChatMessage> = {}) =>
  ({ id, is_pinned: false, is_deleted: false, ...over }) as ChatMessage;
const LIVE = message("m1");
const chat = {
  messages: [LIVE, message("m2", { is_pinned: true })],
  scheduleFindTime: vi.fn(async () => undefined),
  setPinned: vi.fn(async () => undefined),
  trackEventCard: vi.fn(),
  postEvent: vi.fn(async () => ({ ok: true })),
  postTask: vi.fn(async () => ({ ok: true })),
};
const panes = { close: vi.fn(), closeSide: vi.fn() };
const onGo = vi.fn();
const onPosting = vi.fn();

const drawn = (side: SidePane, type = "PUBLIC", seeded = 0) => (
  <ConversationSide
    drawn={{ pane: side, place: "beside", back: null, top: true }}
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
    seeded={seeded}
    editingCard={null}
    stageCard={vi.fn()}
    onPosting={onPosting}
    onGo={onGo}
    onOpenMember={vi.fn()}
    openMemberId={null}
  />
);
function draw(side: SidePane, type?: string) {
  seen.props = {};
  render(drawn(side, type));
  return seen.props;
}

beforeEach(() => {
  vi.clearAllMocks();
  seen.taken = null;
});

describe("ConversationSide", () => {
  it("hands a thread and a form the conversation's live copy", () => {
    expect(draw({ kind: "thread", rootId: "m1" }).heldRoot).toBe(LIVE);
    expect(draw({ kind: "thread", rootId: "gone" }).heldRoot).toBeNull();
    const pressed = message("m1");
    rememberFormRow(pressed);
    expect(draw({ kind: "form", messageId: "m1" })).toMatchObject({
      live: LIVE,
      pressed,
    });
  });

  it("takes a form off the steps back to it once it is sent, wherever the member is", async () => {
    const stop = followHistory();
    const go = (to: string) => moveTo(to, { key: null, mode: "push" });
    setAddress("/chat?channel=c1");
    go("/chat?channel=c1&pane=form&item=m1");
    draw({ kind: "form", messageId: "m1" });
    go("/chat?channel=c2");
    const move = vi.fn();
    act(() => seen.movePage!(move, { current: false }));
    expect(move).not.toHaveBeenCalled();
    expect(readScreen().address).toBe("/chat?channel=c2");
    window.history.back();
    await waitFor(() => expect(readScreen().address).toBe("/chat?channel=c1"));
    stop();
  });

  it("unpins from the list, and Undo pins it again", async () => {
    const { onUnpin } = draw({ kind: "pinned" }) as {
      onUnpin: (id: string) => void;
    };
    onUnpin("m2");
    expect(chat.setPinned).toHaveBeenLastCalledWith("m2", false);
    await vi.waitFor(() => expect(seen.toast).toHaveBeenCalledTimes(1));
    seen.toast.mock.calls[0]?.[0].action.onAction();
    expect(chat.setPinned).toHaveBeenLastCalledWith("m2", true);
  });

  it("posts what the plus makes into this conversation", () => {
    const { posts } = draw({ kind: "task" }) as {
      posts: Record<"event" | "task", (input: object) => unknown>;
    };
    const made = { title: "Order pizza" };
    posts.task(made);
    expect(chat.postTask).toHaveBeenCalledWith("c1", made);
    posts.event(made);
    expect(chat.postEvent).toHaveBeenCalledWith("c1", made);
    expect(onPosting).toHaveBeenCalledTimes(2);
  });

  it("says a Schedule's event is being posted here", () => {
    const { template } = draw({
      kind: "schedule",
      schedule: { template: { key: "k" }, link: {} } as never,
    }) as { template: { track: (channelId: string, name: string) => void } };
    expect(onPosting).not.toHaveBeenCalled();
    template.track("c1", "Formal");
    expect(chat.trackEventCard).toHaveBeenCalledWith("c1", "Formal");
    expect(onPosting).toHaveBeenCalledTimes(1);
  });

  it("opens the form afresh for a second typed command, which fills it again", () => {
    const { rerender } = render(drawn({ kind: "task" }));
    rerender(drawn({ kind: "task" }));
    expect(seen.opened).toHaveBeenCalledTimes(1);
    rerender(drawn({ kind: "task" }, "PUBLIC", 1));
    expect(seen.opened).toHaveBeenCalledTimes(2);
  });

  it("calls a group's members its people", () => {
    expect(draw({ kind: "members" }).title).toBeUndefined();
    expect(draw({ kind: "members" }, "GROUP_DM").title).toBe(
      CONVERSATION_MENU_WORDS.people,
    );
  });

  it("goes to a search hit here, or opens the conversation it is in as its result", () => {
    const open = draw({ kind: "search" }).onOpen as (hit: object) => void;
    open({ channelId: "c1", messageId: "m2" });
    expect(onGo).toHaveBeenCalledWith("m2");
    expect(seen.go).not.toHaveBeenCalled();
    open({ channelId: "c2", messageId: "m9" });
    expect(seen.go).toHaveBeenCalledTimes(1);
    expect(seen.go).toHaveBeenCalledWith(
      "/chat?channel=c2&message=m9",
      "result",
    );
  });

  it("links the event a Schedule made, and says when it stands alone", () => {
    const link = { messageId: "m1", optionId: "o1" };
    const { onClose, settle } = draw({
      kind: "schedule",
      schedule: { template: { key: "k" }, link } as never,
    }) as {
      onClose: () => void;
      settle: (id: string | null, name: string) => void;
    };
    settle("e1", "Formal");
    expect(panes.close).not.toHaveBeenCalled();
    onClose();
    expect(panes.close).toHaveBeenCalledTimes(1);
    expect(chat.scheduleFindTime).toHaveBeenCalledWith({
      ...link,
      eventId: "e1",
    });
    expect(seen.errorToast).not.toHaveBeenCalled();
    settle(null, "Formal");
    expect(seen.errorToast).toHaveBeenCalledTimes(1);
    // The create's own answer was lost: it has said so already.
    settle(null, "");
    expect(seen.errorToast).toHaveBeenCalledTimes(1);
    expect(chat.scheduleFindTime).toHaveBeenCalledTimes(1);
  });

  it("holds the form once its card has an event, so there is never a second (#9181)", () => {
    const link = { messageId: "m1", optionId: "o1" };
    const side = {
      kind: "schedule",
      schedule: { template: { key: "k" }, link } as never,
    } as const;
    expect(draw(side).template).toMatchObject({ hold: null });
    seen.taken = "This event is already made";
    expect(draw(side).template).toMatchObject({ hold: seen.taken });
    expect(seen.takenOf).toBe(link);
  });
});
