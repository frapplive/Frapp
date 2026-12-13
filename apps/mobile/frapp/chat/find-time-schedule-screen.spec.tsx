import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  findTimeSchedule,
  handFindTimeSchedule,
  handedFindTimeSchedule,
  type FindTimeSchedule,
} from "@repo/chat-core/find-time-schedule";
import type { ChatMessage } from "@repo/chat-core/types";

const data = vi.hoisted(() => ({
  ctx: { tag: "ctx" } as Record<string, unknown> | null,
  toasts: [] as string[],
  screen: null as null | Record<string, unknown>,
  link: vi.fn<(ctx: unknown, args: unknown) => Promise<void>>(),
  track: vi.fn(),
}));

vi.mock("@/lib/chat/use-chat-runtime", () => ({
  useChatActionContext: () => ({ ctx: data.ctx, viewerId: "viewer-1" }),
}));
vi.mock("@/lib/chat/use-chat-channel", () => ({
  SCHEDULE_FIND_TIME_FAILURE:
    "Couldn't link the event to Find a time. Try again.",
  withFailureMessage: async (
    run: (onError: () => void) => Promise<void>,
    fallback: string,
  ) => {
    try {
      await run(() => undefined);
    } catch {
      const { MemberFacingError: Refusal } =
        await import("@repo/hooks/error-copy");
      throw new Refusal(fallback);
    }
  },
}));
vi.mock("@repo/chat-core/chat-client", () => ({
  scheduleFindTime: data.link,
}));
vi.mock("@repo/chat-core/dispatch", () => ({ trackEventCard: data.track }));
vi.mock("../events/event-form-screen", () => ({
  NewEventScreen: (props: Record<string, unknown>) => {
    data.screen = props;
    return null;
  },
}));
vi.mock("../ui/toast", () => ({
  toast: ({ line }: { line: string }) => data.toasts.push(line),
  toastLine: (title: string, reason: string) => `${title}. ${reason}`,
}));

import { ScheduledNewEventScreen } from "./find-time-schedule-screen";

const CARD = {
  id: "m1",
  channel_id: "brothers",
  thread_root_id: null,
  kind: "find_time",
  payload: {
    title: "Exec retreat",
    duration_minutes: 90,
    options: [
      { id: "o1", starts_at: new Date(2026, 11, 4, 19, 0).toISOString() },
    ],
  },
} as unknown as ChatMessage;

let tree: ReactTestRenderer | null = null;
let schedule: FindTimeSchedule;
const onLeave = vi.fn();
const onMade = vi.fn();

beforeEach(() => {
  data.ctx = { tag: "ctx" };
  data.toasts = [];
  data.screen = null;
  data.link.mockReset();
  data.link.mockResolvedValue(undefined);
  data.track.mockReset();
  onLeave.mockReset();
  onMade.mockReset();
  schedule = findTimeSchedule(CARD, "o1")!;
  handFindTimeSchedule(schedule);
  act(() => {
    tree = create(
      <ScheduledNewEventScreen
        schedule={schedule}
        onLeave={onLeave}
        onMade={onMade}
      />,
    );
  });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
  handFindTimeSchedule(null);
});

const screen = () =>
  data.screen as {
    template: {
      key: string;
      channelId: string | null;
      draft: { name: string };
      track: (channelId: string, name: string) => unknown;
    };
    onClose: () => void;
    onCreated: (eventId: string | null, name: string) => void;
  };
const flush = () => act(async () => undefined);

/**
 * Find a time's Schedule on the phone (#7590): New event opened filled in
 * from the card's time, whose event posts its card in the card's
 * conversation and is linked to the card once made.
 */
describe("New event from a Find a time's Schedule", () => {
  it("opens filled in from the time, under the card's key, posting its card there", () => {
    expect(screen().template.key).toBe("find-time:m1:o1");
    expect(screen().template.channelId).toBe("brothers");
    expect(screen().template.draft.name).toBe("Exec retreat");
    screen().template.track("brothers", "Exec retreat");
    expect(data.track).toHaveBeenCalledWith(
      { tag: "ctx" },
      "brothers",
      "Exec retreat",
    );
  });

  it("links the made event to the card's time, then opens the event", async () => {
    act(() => screen().onCreated("e9", "Exec retreat"));
    await flush();
    expect(data.link).toHaveBeenCalledWith(
      expect.objectContaining({ tag: "ctx" }),
      {
        channelId: "brothers",
        messageId: "m1",
        optionId: "o1",
        threadRootId: null,
        eventId: "e9",
      },
    );
    expect(onMade).toHaveBeenCalledWith("e9");
    expect(data.toasts).toEqual([]);
    // The hand-off is let go once it is used.
    expect(handedFindTimeSchedule("find-time:m1:o1")).toBeNull();
  });

  it("says when the link was refused, in today's words", async () => {
    data.link.mockRejectedValue(new Error("refused"));
    act(() => screen().onCreated("e9", "Exec retreat"));
    await flush();
    expect(data.toasts).toEqual([
      "Couldn't link the event. Couldn't link the event to Find a time. Try again.",
    ]);
    expect(onMade).toHaveBeenCalledWith("e9");
  });

  it("says where an event whose id was lost is, and leaves", async () => {
    act(() => screen().onCreated(null, "Exec retreat"));
    await flush();
    expect(data.link).not.toHaveBeenCalled();
    expect(data.toasts).toEqual([
      "Couldn't link the event. Exec retreat is on the calendar, but Find a time couldn't link to it.",
    ]);
    expect(onLeave).toHaveBeenCalled();
  });

  it("lets the hand-off go on Cancel", () => {
    act(() => screen().onClose());
    expect(onLeave).toHaveBeenCalled();
    expect(handedFindTimeSchedule("find-time:m1:o1")).toBeNull();
  });

  it("posts no card, and links nothing, once signed out", async () => {
    act(() => tree?.unmount());
    data.ctx = null;
    act(() => {
      tree = create(
        <ScheduledNewEventScreen
          schedule={schedule}
          onLeave={onLeave}
          onMade={onMade}
        />,
      );
    });
    expect(screen().template.channelId).toBeNull();
    act(() => screen().onCreated("e9", "Exec retreat"));
    await flush();
    expect(data.link).not.toHaveBeenCalled();
    expect(data.toasts).toEqual([
      "Couldn't link the event. Couldn't link the event to Find a time. Try again.",
    ]);
  });
});
