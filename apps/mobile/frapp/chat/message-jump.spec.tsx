import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  JUMP_HELD_COPY,
  JUMP_MAX_OLDER_PAGES,
  JUMP_SEEKING_COPY,
  UNREACHABLE_COPY,
} from "@repo/chat-core/jump";
import { normalizeRow, type ChatMessage } from "@repo/chat-core/types";
import { JUMP_LIT_FOR, useMessageJump } from "@/frapp/chat/message-jump";

/**
 * Going to one message on the phone (#6993), the cases of web's
 * `apps/web/frapp/chat/message-jump.spec.tsx`. The rules are `nextJumpMove`
 * (`@repo/chat-core/jump`, specified there); these pin what the
 * conversation does with them: the reads, the words, the landing the
 * timeline scrolls to and lights, and the route's one-shot mark, which the
 * phone takes off through `consumeNamed`.
 */
const address = { consumed: [] as string[] };

function message(id: string, overrides: Partial<ChatMessage> = {}) {
  return {
    ...normalizeRow({
      id,
      channel_id: "c1",
      sender_id: "u2",
      content: id,
      created_at: "2026-11-28T19:02:00Z",
    } as Parameters<typeof normalizeRow>[0]),
    ...overrides,
  };
}

type Input = Parameters<typeof useMessageJump>[0];
type Result = ReturnType<typeof useMessageJump>;

const consumeNamed = (value: string) => void address.consumed.push(value);

function input(overrides: Partial<Input> = {}): Input {
  const messages = overrides.messages ?? [message("m1"), message("m2")];
  return {
    named: null,
    ready: true,
    messages,
    drawnIds: new Set(messages.map((entry) => entry.id)),
    isLoading: false,
    loadError: false,
    hasOlder: true,
    isLoadingOlder: false,
    olderError: false,
    loadOlder: vi.fn(async () => "loaded"),
    loadNewer: vi.fn(async () => 0),
    consumeNamed,
    ...overrides,
  };
}

/** The phone's stand-in for testing-library's `renderHook`. */
let renderer: ReactTestRenderer | undefined;
function renderHook(
  hook: (props: Input) => Result,
  { initialProps }: { initialProps: Input },
) {
  const result = { current: undefined as unknown as Result };
  function Probe({ props }: { props: Input }) {
    result.current = hook(props);
    return null;
  }
  act(() => {
    renderer = create(<Probe props={initialProps} />);
  });
  return {
    result,
    rerender: (props: Input) =>
      act(() => renderer!.update(<Probe props={props} />)),
  };
}

beforeEach(() => {
  address.consumed = [];
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  vi.useRealTimers();
});

/** Lets a read's promise settle and its state land. */
const settle = () => act(async () => void (await Promise.resolve()));

describe("useMessageJump", () => {
  it("lands on the message the address names, lights it for a moment, and takes the mark off", () => {
    const props = input({ named: "m2" });
    const { result } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    expect(result.current.landing).toEqual({ id: "m2", key: 1 });
    expect(result.current.notice).toBeNull();
    expect(address.consumed).toEqual(["m2"]);
    act(() => void vi.advanceTimersByTime(JUMP_LIT_FOR));
    expect(result.current.landing).toBeNull();
  });

  it("keeps the same landing when a new message arrives, so the timeline scrolls once", () => {
    const props = input({ named: "m2" });
    const { result, rerender } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    const first = result.current.landing;
    const more = [...props.messages, message("m3")];
    rerender({
      ...props,
      messages: more,
      drawnIds: new Set(more.map((entry) => entry.id)),
    });
    expect(result.current.landing).toBe(first);
  });

  it("waits for the member before it reads the rows", () => {
    const props = input({ named: "m2", ready: false });
    const { result, rerender } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    expect(result.current.landing).toBeNull();
    expect(result.current.notice).toBeNull();
    rerender({ ...props, ready: true });
    expect(result.current.landing?.id).toBe("m2");
  });

  it("reads forward first for a message that isn't loaded, then pages back, saying so", async () => {
    // One page at a time: each waits here until the test lets it land.
    const pages: (() => void)[] = [];
    const props = input({
      named: "old",
      loadOlder: vi.fn(
        () => new Promise<void>((resolve) => pages.push(resolve)),
      ),
    });
    const { result, rerender } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    expect(props.loadNewer).toHaveBeenCalledTimes(1);
    expect(props.loadOlder).not.toHaveBeenCalled();
    expect(result.current.notice).toEqual({
      line: JUMP_SEEKING_COPY,
      seeking: true,
    });
    // Still looking: the mark stays, so a reload would look again.
    expect(address.consumed).toEqual([]);
    await settle();
    expect(props.loadOlder).toHaveBeenCalledTimes(1);
    // A page that didn't bring it: the next is asked for.
    pages[0]?.();
    await settle();
    expect(props.loadOlder).toHaveBeenCalledTimes(2);
    // The second page brought it.
    const found = [message("old"), ...props.messages];
    rerender({
      ...props,
      messages: found,
      drawnIds: new Set(found.map((entry) => entry.id)),
    });
    expect(result.current.landing?.id).toBe("old");
    expect(result.current.notice).toBeNull();
    expect(address.consumed).toEqual(["old"]);
  });

  it("stops at the bound and says the message is further back", async () => {
    const props = input({ named: "old" });
    const { result } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    await settle();
    expect(props.loadOlder).toHaveBeenCalledTimes(JUMP_MAX_OLDER_PAGES);
    expect(result.current.notice?.line).toBe(UNREACHABLE_COPY.far);
  });

  it("says the message isn't here once history ran out, and Dismiss gives it up", async () => {
    const props = input({ named: "gone", hasOlder: false });
    const { result } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    await settle();
    expect(result.current.notice).toEqual({
      line: UNREACHABLE_COPY.missing,
      seeking: false,
    });
    expect(address.consumed).toEqual(["gone"]);
    act(() => result.current.dismiss());
    expect(result.current.notice).toBeNull();
  });

  it("says a failed read failed, never that the message is gone", async () => {
    const props = input({
      named: "x",
      hasOlder: false,
      loadNewer: vi.fn(async () => null),
    });
    const { result } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    await settle();
    expect(result.current.notice?.line).toBe(UNREACHABLE_COPY.error);
  });

  it("says a deleted message was deleted rather than paging for it", () => {
    const props = input({
      named: "m1",
      messages: [message("m1", { is_deleted: true }), message("m2")],
      drawnIds: new Set(["m2"]),
    });
    const { result } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    expect(result.current.notice?.line).toBe(UNREACHABLE_COPY.deleted);
    expect(props.loadNewer).not.toHaveBeenCalled();
  });

  it("waits on the block list for a message it holds back, and lands once it lets it through", () => {
    const props = input({ named: "m1", drawnIds: new Set(["m2"]) });
    const { result, rerender } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    expect(result.current.notice?.line).toBe(JUMP_HELD_COPY);
    expect(result.current.landing).toBeNull();
    rerender({ ...props, drawnIds: new Set(["m1", "m2"]) });
    expect(result.current.landing?.id).toBe("m1");
  });

  it("goes to a message asked for from here, and again when asked again", () => {
    const props = input();
    const { result } = renderHook((p: Input) => useMessageJump(p), {
      initialProps: props,
    });
    act(() => result.current.jumpTo("m1"));
    const first = result.current.landing;
    act(() => result.current.jumpTo("m1"));
    // A new key each time, which is what scrolls the timeline again.
    expect(first).toEqual({ id: "m1", key: 1 });
    expect(result.current.landing).toEqual({ id: "m1", key: 2 });
    // Not the route's message: nothing to take off it.
    expect(address.consumed).toEqual([]);
  });
});
