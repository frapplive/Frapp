import { act, renderHook } from "@testing-library/react";
import type { FindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import { chatMessagesKey, chatThreadRepliesKey } from "@repo/chat-core/types";
import type { ChatMessage } from "@repo/chat-core/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  useFindTimeTaken,
  useMakeFindTimeEvent,
} from "./use-find-time-schedule";

const GET = vi.fn();
const open = vi.fn<(schedule: FindTimeSchedule) => void>();
const failed = vi.fn();

const PAYLOAD = {
  title: "Exec dinner",
  duration_minutes: 60,
  options: [{ id: "o1", starts_at: "2027-01-06T00:00:00.000Z" }],
};
const CARD = {
  id: "m1",
  channel_id: "c1",
  thread_root_id: null,
  payload: PAYLOAD,
} as unknown as ChatMessage;

beforeEach(() => vi.resetAllMocks());

describe("Make the event on a Find a time card", () => {
  const mount = (type: string, readerIds: string[] | null) =>
    renderHook(
      (props: { id: string; readerIds: string[] | null }) =>
        useMakeFindTimeEvent({
          channel: { id: props.id, type },
          readerIds: props.readerIds,
          open,
          failed,
        }),
      {
        initialProps: { id: "c1", readerIds },
        wrapper: createHookWrapper({ client: { GET } }),
      },
    );
  /** Whom the New event it opened is for. */
  const who = () => open.mock.calls[0]![0].template.draft.attendance;

  it("opens New event for the people in the conversation", () => {
    const { result } = mount("GROUP_DM", ["u1", "u2"]);
    act(() => result.current(CARD, "o1"));
    expect(who()).toMatchObject({
      everyone: "not_invited",
      people: { u1: "optional", u2: "optional" },
    });
    expect(GET).not.toHaveBeenCalled();
  });

  it("reads who is here first when a press comes before that is known", async () => {
    GET.mockResolvedValue({ data: [{ user_id: "u1" }, { user_id: "u7" }] });
    const { result } = mount("PRIVATE", null);
    await act(async () => result.current(CARD, "o1"));
    expect(GET).toHaveBeenCalledWith(
      "/v1/channels/{id}/members",
      expect.objectContaining({ params: { path: { id: "c1" } } }),
    );
    expect(who().people).toEqual({ u1: "optional", u7: "optional" });
  });

  it("doesn't wait where nobody has to be named", () => {
    const { result } = mount("PUBLIC", null);
    act(() => result.current(CARD, "o1"));
    expect(who().everyone).toBe("optional");
    expect(GET).not.toHaveBeenCalled();
  });

  it("says so, and opens nothing, when it can't read who is here", async () => {
    GET.mockResolvedValue({ error: new Error("down") });
    const { result } = mount("PRIVATE", null);
    await act(async () => result.current(CARD, "o1"));
    expect(open).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledOnce();
  });

  it("opens nothing over a conversation they have moved to since", async () => {
    let answer!: (value: unknown) => void;
    GET.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const elsewhere = mount("PRIVATE", null);
    act(() => elsewhere.result.current(CARD, "o1"));
    elsewhere.rerender({ id: "c2", readerIds: null });
    await act(async () => answer({ data: [{ user_id: "u1" }] }));

    const gone = mount("PRIVATE", null);
    act(() => gone.result.current(CARD, "o1"));
    gone.unmount();
    await act(async () => answer({ data: [{ user_id: "u1" }] }));
    expect(open).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });

  it("goes nowhere for a time the card doesn't have", () => {
    const { result } = mount("PUBLIC", null);
    act(() => result.current(CARD, "gone"));
    expect(open).not.toHaveBeenCalled();
  });

  it("stays the same as the conversation changes, and reads it as it is now", () => {
    const view = mount("GROUP_DM", ["u1"]);
    const first = view.result.current;
    view.rerender({ id: "c1", readerIds: ["u9"] });
    expect(view.result.current).toBe(first);
    act(() => first(CARD, "o1"));
    expect(who().people).toEqual({ u9: "optional" });
  });
});

describe("the event a card's New event would make twice", () => {
  const link = { channelId: "c1", messageId: "m1", optionId: "o1" };
  const holding = (payload: object) => ({
    byId: { m1: { ...CARD, payload } },
    order: ["m1"],
  });

  it.each([
    [null, chatMessagesKey("c1")],
    ["root", chatThreadRepliesKey("c1", "root")],
  ])("is held once the card has one (thread %s)", (threadRootId, key) => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(key, holding(PAYLOAD));
    const { result } = renderHook(
      () => useFindTimeTaken({ ...link, threadRootId }),
      { wrapper: createHookWrapper({ client: {}, queryClient }) },
    );
    expect(result.current).toBeNull();
    act(() => {
      queryClient.setQueryData(
        key,
        holding({ ...PAYLOAD, scheduled_option_id: "o1", event_id: "e1" }),
      );
    });
    expect(result.current).toBe("This event is already made");
  });
});
