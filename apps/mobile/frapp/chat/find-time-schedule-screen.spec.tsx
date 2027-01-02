import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { useRouter } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  findTimeSchedule,
  handFindTimeSchedule,
  handedFindTimeSchedule,
  type FindTimeSchedule,
} from "@repo/chat-core/find-time-schedule";
import { MAKE_FIND_TIME_EVENT_FAILED } from "@repo/chat-core/find-times";
import { chatMessagesKey, type ChatMessage } from "@repo/chat-core/types";
import { FrappClientProvider } from "@repo/hooks";
import { emptyAttendanceDraft } from "@repo/validation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";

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
  SCHEDULE_FIND_TIME_FAILURE: "Couldn't link the event to Find a time.",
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
vi.mock("@repo/ui/phone/toast", () => ({
  errorToast: ({ line }: { line: string }) => data.toasts.push(line),
  toast: ({ line }: { line: string }) => data.toasts.push(line),
  toastLine: (title: string, reason: string) => `${title}. ${reason}`,
}));

import { useOpenFindTimeSchedule } from "./find-time-schedule";
import { useJumpRequests } from "./jump-request";
import { ScheduledNewEventScreen } from "./find-time-schedule-screen";

const GET = vi.fn();
let queries: QueryClient;
/** The app's client and cache, which Make the event and its form read. */
const App = ({ children }: { children: ReactNode }) => (
  <FrappClientProvider
    client={
      { GET } as unknown as ComponentProps<typeof FrappClientProvider>["client"]
    }
    chapterId={null}
    userId="viewer-1"
  >
    <QueryClientProvider client={queries}>{children}</QueryClientProvider>
  </FrappClientProvider>
);
const CHANNEL = { type: "GROUP_DM", who_can_see: null };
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
/** The conversation the card is in, under the form. */
const toNewest = vi.fn();
function Under() {
  useJumpRequests("brothers", vi.fn(), toNewest, true);
  return null;
}

beforeEach(() => {
  data.ctx = { tag: "ctx" };
  data.toasts = [];
  data.screen = null;
  data.link.mockReset();
  data.link.mockResolvedValue(undefined);
  data.track.mockReset();
  onLeave.mockReset();
  onMade.mockReset();
  toNewest.mockReset();
  GET.mockReset();
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  schedule = findTimeSchedule(CARD, "o1", emptyAttendanceDraft())!;
  handFindTimeSchedule(schedule);
  act(() => {
    tree = create(
      <App>
        <Under />
        <ScheduledNewEventScreen
          schedule={schedule}
          onLeave={onLeave}
          onMade={onMade}
        />
      </App>,
    );
  });
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
  handFindTimeSchedule(null);
});

describe("Make the event on a card", () => {
  const open = (
    optionId: string,
    readers: string[] | null = ["viewer-1", "u2"],
  ) => {
    const made: ReturnType<typeof useOpenFindTimeSchedule>[] = [];
    function Probe() {
      made.push(
        useOpenFindTimeSchedule(
          { id: "brothers", ...CHANNEL } as Parameters<
            typeof useOpenFindTimeSchedule
          >[0],
          readers,
        ),
      );
      return null;
    }
    act(() => {
      tree?.unmount();
      tree = create(
        <App>
          <Probe />
        </App>,
      );
    });
    act(() => made.at(-1)!(CARD, optionId));
  };

  it("pushes New event filled in from the card's time", () => {
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    handFindTimeSchedule(null);
    open("o1");
    expect(push.mock.calls).toEqual([
      ["/event-new?schedule=find-time%3Am1%3Ao1"],
    ]);
    // The template and the link ride beside the address.
    const handed = handedFindTimeSchedule("find-time:m1:o1");
    expect(handed?.template.draft.name).toBe("Exec retreat");
    // For the people in the group, and nobody else (#9181).
    expect(handed?.template.draft.attendance).toMatchObject({
      everyone: "not_invited",
      people: { "viewer-1": "optional", u2: "optional" },
    });
    expect(handed?.link).toEqual({
      channelId: "brothers",
      messageId: "m1",
      optionId: "o1",
      threadRootId: null,
    });
  });

  it("says so and goes nowhere when it can't read who is here", async () => {
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    GET.mockResolvedValue({ error: new Error("down") });
    open("o1", null);
    await act(async () => undefined);
    expect(push).not.toHaveBeenCalled();
    expect(data.toasts).toEqual([
      expect.stringContaining(MAKE_FIND_TIME_EVENT_FAILED),
    ]);
  });

  it("stays the same as the channel's row changes, so no message draws again for it", () => {
    const seen: unknown[] = [];
    function Probe({ unread }: { unread: number }) {
      const channel = { id: "brothers", ...CHANNEL, unread_count: unread };
      seen.push(
        useOpenFindTimeSchedule(
          channel as unknown as Parameters<typeof useOpenFindTimeSchedule>[0],
          [`u${unread}`],
        ),
      );
      return null;
    }
    act(() => {
      tree?.unmount();
      tree = create(
        <App>
          <Probe unread={0} />
        </App>,
      );
    });
    act(() =>
      tree!.update(
        <App>
          <Probe unread={1} />
        </App>,
      ),
    );
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(seen[0]);
  });

  it("goes nowhere for a time the card doesn't have", () => {
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    open("gone");
    expect(push).not.toHaveBeenCalled();
  });
});

const screen = () =>
  data.screen as {
    template: {
      key: string;
      channelId: string | null;
      draft: { name: string };
      track: (channelId: string, name: string) => unknown;
      hold: string | null;
    };
    onClose: () => void;
    onCreated: (eventId: string | null) => void;
    settle: (eventId: string | null, name: string) => void;
  };
/** What New event does with the event it made. */
const made = (eventId: string | null) => {
  screen().onCreated(eventId);
  screen().settle(eventId, "Exec retreat");
};
const flush = () => act(async () => undefined);

/**
 * Find a time's Make the event on the phone (#7590): New event opened filled in
 * from the card's time, whose event posts its card in the card's
 * conversation and is linked to the card once made.
 */
describe("New event from a Find a time's Make the event", () => {
  it("opens filled in from the time, under the card's key, posting its card there", () => {
    expect(screen().template.key).toBe("find-time:m1:o1");
    expect(screen().template.channelId).toBe("brothers");
    expect(screen().template.draft.name).toBe("Exec retreat");
    expect(toNewest).not.toHaveBeenCalled();
    screen().template.track("brothers", "Exec retreat");
    // The conversation it came from goes to it, as to anything sent there.
    expect(toNewest).toHaveBeenCalledOnce();
    expect(data.track).toHaveBeenCalledWith(
      { tag: "ctx" },
      "brothers",
      "Exec retreat",
    );
  });

  it("holds once its card has an event, so there is never a second (#9181)", async () => {
    expect(screen().template.hold).toBeNull();
    act(() => {
      queries.setQueryData(chatMessagesKey("brothers"), {
        byId: {
          m1: {
            ...CARD,
            payload: {
              ...(CARD.payload as object),
              scheduled_option_id: "o1",
              event_id: "e1",
            },
          },
        },
        order: ["m1"],
      });
    });
    await flush();
    expect(screen().template.hold).toBe("This event is already made");
  });

  it("links the made event to the card's time, then opens the event", async () => {
    act(() => made("e9"));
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
    act(() => made("e9"));
    await flush();
    expect(data.toasts).toEqual(["Couldn't link the event to Find a time."]);
    expect(onMade).toHaveBeenCalledWith("e9");
  });

  it("says where an event whose id was lost is, and leaves", async () => {
    act(() => made(null));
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
        <App>
          <ScheduledNewEventScreen
            schedule={schedule}
            onLeave={onLeave}
            onMade={onMade}
          />
        </App>,
      );
    });
    expect(screen().template.channelId).toBeNull();
    act(() => made("e9"));
    await flush();
    expect(data.link).not.toHaveBeenCalled();
    expect(data.toasts).toEqual(["Couldn't link the event to Find a time."]);
  });
});
