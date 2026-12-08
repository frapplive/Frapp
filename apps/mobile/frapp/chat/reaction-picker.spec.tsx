import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";

const recorded = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/chat/emoji-choices", () => ({
  recordEmojiUse: (emoji: string) => recorded.push(emoji),
}));
// The sheet itself is `emoji-picker.tsx`'s (#6978); what is checked here is
// what a pick from it does.
vi.mock("./emoji-picker", async () => {
  const { createElement } = await import("react");
  return {
    EmojiPicker: (props: Record<string, unknown>) =>
      createElement("EmojiPicker", props),
  };
});

import { useReactionPicker } from "./reaction-picker";

const message = (reactions: Record<string, string[]>): ChatMessage =>
  ({ id: "m1", reactions, _status: "confirmed" }) as unknown as ChatMessage;

let tree: ReactTestRenderer | null = null;
const toggleReaction = vi.fn();

// The hook's `open`, handed out on a stand-in element so the test can press it.
function Host({ messages }: { messages: ChatMessage[] }) {
  const picker = useReactionPicker({
    messages,
    viewerId: "u2",
    toggleReaction,
  });
  return (
    <>
      {createElement("Opener", { open: picker.open })}
      {picker.node}
    </>
  );
}

const open = (id: string) =>
  act(() =>
    (
      tree!.root.find((node) => (node.type as unknown) === "Opener").props
        .open as (id: string) => void
    )(id),
  );

const sheet = () =>
  tree!.root.findAll((node) => (node.type as unknown) === "EmojiPicker")[0]!;

function draw(messages: ChatMessage[]) {
  act(() => {
    tree = create(<Host messages={messages} />);
  });
}

describe("the reaction picker (#6967)", () => {
  beforeEach(() => {
    recorded.length = 0;
    toggleReaction.mockReset();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = null;
  });

  it("opens on a message and closes", () => {
    draw([message({})]);
    expect(sheet().props.open).toBe(false);
    open("m1");
    expect(sheet().props.open).toBe(true);
    act(() => (sheet().props.onClose as () => void)());
    expect(sheet().props.open).toBe(false);
  });

  it("stays shut for a message that isn't loaded", () => {
    draw([message({})]);
    open("gone");
    expect(sheet().props.open).toBe(false);
  });

  it("closes when its message is deleted while it is open", () => {
    draw([message({})]);
    open("m1");
    expect(sheet().props.open).toBe(true);
    act(() =>
      tree!.update(
        <Host
          messages={[
            { ...message({}), is_deleted: true } as unknown as ChatMessage,
          ]}
        />,
      ),
    );
    expect(sheet().props.open).toBe(false);
  });

  it("joins the chip already there in its spelling, and counts an add as a use", () => {
    // The chip holds the bare heart; the picker hands the spelling with
    // the variation selector.
    const row = message({ "reaction:❤": ["u1"] });
    draw([row]);
    open("m1");
    act(() => (sheet().props.onPick as (emoji: string) => void)("❤️"));
    expect(toggleReaction).toHaveBeenCalledWith(row, "❤");
    expect(recorded).toEqual(["❤"]);
  });

  it("takes the member's own back without counting it as a use", () => {
    const row = message({ "reaction:👍": ["u2"] });
    draw([row]);
    open("m1");
    act(() => (sheet().props.onPick as (emoji: string) => void)("👍"));
    expect(toggleReaction).toHaveBeenCalledWith(row, "👍");
    expect(recorded).toEqual([]);
  });
});
