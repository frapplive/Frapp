/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { useThreadJump } from "./thread-jump";

const reply = (id: string, over: Partial<ChatMessage> = {}) =>
  ({ id, is_deleted: false, _status: "confirmed", ...over }) as ChatMessage;
const loadOlder = vi.fn(async () => ({ error: null as string | null }));
const onSettled = vi.fn();

type Input = Parameters<typeof useThreadJump>[0];
type Over = Omit<Partial<Input>, "thread"> & {
  thread?: Partial<Input["thread"]>;
};
function open({ thread, ...over }: Over = {}) {
  const messages = thread?.messages ?? [reply("r1"), reply("r2")];
  const input = (): Input => ({
    named: null,
    hasRoot: true,
    rows: messages.map((message) => ({ message, visibility: "visible" })),
    failed: false,
    onSettled,
    ...over,
    thread: {
      messages,
      isLoading: false,
      isReadingReplies: false,
      hasOlder: false,
      isLoadingOlder: false,
      metaError: null,
      loadOlder,
      ...thread,
    },
  });
  const props = input();
  return {
    ...renderHook((next: Input) => useThreadJump(next), {
      initialProps: props,
    }),
    input: props,
  };
}
const notice = (view: ReturnType<typeof open>) =>
  view.result.current.jumping.notice?.line ?? null;

beforeEach(() => {
  loadOlder.mockReset();
  loadOlder.mockResolvedValue({ error: null });
  onSettled.mockReset();
});

describe("a jump to a reply in a thread", () => {
  it("lands on a reply that is drawn, and says the link is spent", async () => {
    const view = open({ named: "r2" });
    expect(view.result.current.jumping.landing?.id).toBe("r2");
    await waitFor(() => expect(onSettled).toHaveBeenCalledWith("r2"));
    expect(loadOlder).not.toHaveBeenCalled();
  });

  it("jumps nowhere with nothing named", () => {
    const view = open();
    expect(view.result.current.jumping.landing).toBeNull();
    expect(notice(view)).toBeNull();
  });

  it("pages back for one that isn't loaded, while there is more", async () => {
    open({ named: "r0", thread: { hasOlder: true } });
    await waitFor(() => expect(loadOlder).toHaveBeenCalled());
  });

  it("waits for a page already being read", async () => {
    open({ named: "r0", thread: { hasOlder: true, isLoadingOlder: true } });
    await act(async () => undefined);
    expect(loadOlder).not.toHaveBeenCalled();
  });

  it("gives up when a page fails, and says so to the list too", async () => {
    loadOlder.mockResolvedValue({ error: "Down" });
    const view = open({ named: "r0", thread: { hasOlder: true } });
    await waitFor(() => expect(view.result.current.olderFailed).toBe(true));
    await waitFor(() => expect(onSettled).toHaveBeenCalledWith("r0"));
    expect(loadOlder).toHaveBeenCalledTimes(1);
    expect(view.result.current.jumping.landing).toBeNull();
  });

  it("waits for one the block list hasn't answered for", async () => {
    const view = open({ named: "r2", rows: [], thread: { hasOlder: true } });
    await act(async () => undefined);
    expect(notice(view)).not.toBeNull();
    expect(loadOlder).not.toHaveBeenCalled();
    expect(view.result.current.jumping.landing).toBeNull();
    // It answers: the reply is drawn, and gone to.
    view.rerender({
      ...view.input,
      rows: [{ message: reply("r2"), visibility: "visible" }],
    });
    expect(view.result.current.jumping.landing?.id).toBe("r2");
  });

  it.each([
    ["the first message isn't here", { hasRoot: false }],
    ["the replies are loading", { thread: { isLoading: true } }],
    [
      "the replies are being read again",
      { thread: { isReadingReplies: true } },
    ],
  ] as [string, Over][])("waits while %s", async (_, over) => {
    const view = open({ named: "r2", ...over });
    await act(async () => undefined);
    expect(view.result.current.jumping.landing).toBeNull();
    expect(onSettled).not.toHaveBeenCalled();
  });

  it.each([
    [
      "the thread itself can't be read, even mid-load",
      { hasRoot: false, thread: { metaError: "Gone", isLoading: true } },
    ],
    ["its replies didn't load", { failed: true }],
  ] as [string, Over][])("lets the link go when %s", async (_, over) => {
    const view = open({
      named: "r0",
      ...over,
      thread: { hasOlder: true, messages: [], ...over.thread },
    });
    await waitFor(() => expect(onSettled).toHaveBeenCalledWith("r0"));
    expect(notice(view)).not.toBeNull();
    expect(loadOlder).not.toHaveBeenCalled();
  });

  it("reads a page for a press, and forgets a failure once one lands", async () => {
    loadOlder.mockResolvedValueOnce({ error: "Down" });
    const view = open({ thread: { hasOlder: true } });
    await act(async () => void (await view.result.current.readOlder()));
    expect(view.result.current.olderFailed).toBe(true);
    await act(async () => void (await view.result.current.readOlder()));
    expect(view.result.current.olderFailed).toBe(false);
  });
});
