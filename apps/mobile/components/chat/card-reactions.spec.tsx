/** @vitest-environment jsdom */
import React from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { act } from "react";
import { Keyboard } from "react-native";
import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { reactionActionType } from "@repo/chat-core/types";
import { FrappThemeProvider } from "@/lib/theme";

/**
 * How a chat card reaches the actions sheet from its reactions (#3416).
 * `ReactionRow` draws the `+` only for a caller that passes `onLongPress`,
 * and a chip forwards its long press through the same prop, so every card
 * kind depends on `ChatCardShell` passing the row's actions there. The
 * announcement card stands in for the rest: they all take the shell whole.
 */

vi.mock("@/lib/chapter-branding", async () => {
  const { chapterBrandingMock, MUTED_GOLD_BRANDING } =
    await import("@/test/chapter-branding");
  return chapterBrandingMock(MUTED_GOLD_BRANDING);
});

import { AnnouncementCard } from "./announcement-card";
import { ADD_REACTION_A11Y_LABEL } from "./message-item";
import {
  SEE_WHO_REACTED_A11Y_LABEL,
  SeeReactionsContext,
  type SeeReactions,
} from "@/lib/chat/see-reactions";

const VIEWER = "viewer-1";
const OTHER = "other-1";

function message(): ChatMessage {
  return {
    id: "msg-1",
    channel_id: "chan-1",
    sender_id: OTHER,
    author_name: null,
    author_avatar_path: null,
    author_external_id: null,
    content: "Chapter at 8",
    kind: "announcement",
    payload: null,
    reply_to_id: null,
    is_pinned: false,
    pinned_at: null,
    edited_at: null,
    is_deleted: false,
    created_at: "2026-11-04T18:00:00.000Z",
    client_message_id: "client-1",
    attachment_count: 0,
    sender_blocked: false,
    _blockEvaluated: true,
    reactions: { [reactionActionType("🔥")]: [OTHER] },
    actions: [],
    _status: "confirmed",
  } as unknown as ChatMessage;
}

function mount(seeReactions: SeeReactions | null = null) {
  const onOpenActions = vi.fn();
  const onReact = vi.fn();
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <SeeReactionsContext.Provider value={seeReactions}>
          <AnnouncementCard
            message={message()}
            viewerId={VIEWER}
            isConfirmed
            onRetry={vi.fn()}
            onDiscard={vi.fn()}
            onReact={onReact}
            onUnreact={vi.fn()}
            onOpenActions={onOpenActions}
            body="Chapter at 8"
          />
        </SeeReactionsContext.Provider>
      </FrappThemeProvider>,
    );
  });
  return { tree, onOpenActions, onReact };
}

const pressable = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );

describe("a card's reactions", () => {
  it("follows them with a + that opens the message actions", () => {
    const { tree, onOpenActions } = mount();
    const add = pressable(tree, ADD_REACTION_A11Y_LABEL);

    act(() => add.props.onPress());
    expect(onOpenActions).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it("opens the message actions on a long press of a reaction chip, not a toggle", () => {
    const { tree, onOpenActions, onReact } = mount();
    const chip = pressable(tree, "🔥, 1");

    act(() => chip.props.onLongPress());
    expect(onOpenActions).toHaveBeenCalledTimes(1);
    expect(onReact).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it("opens who reacted on that chip's emoji where the screen hosts the sheet (#6635)", () => {
    const seeReactions = vi.fn();
    const { tree, onOpenActions, onReact } = mount(seeReactions);
    const chip = pressable(tree, "🔥, 1");

    act(() => chip.props.onLongPress());
    expect(seeReactions).toHaveBeenCalledWith(
      "msg-1",
      reactionActionType("🔥"),
    );
    expect(onOpenActions).not.toHaveBeenCalled();
    expect(onReact).not.toHaveBeenCalled();

    // A tap still toggles, and a screen reader gets both.
    act(() => chip.props.onPress());
    expect(onReact).toHaveBeenCalledWith("msg-1", "🔥");
    expect(chip.props.accessibilityActions).toContainEqual({
      name: "seeWhoReacted",
      label: SEE_WHO_REACTED_A11Y_LABEL,
    });
    act(() =>
      chip.props.onAccessibilityAction({
        nativeEvent: { actionName: "seeWhoReacted" },
      }),
    );
    expect(seeReactions).toHaveBeenCalledTimes(2);
    act(() =>
      chip.props.onAccessibilityAction({
        nativeEvent: { actionName: "activate" },
      }),
    );
    expect(onReact).toHaveBeenCalledTimes(2);
    act(() => tree.unmount());
  });
});

describe("a tap on a card's body", () => {
  it("puts the keyboard away, as a tap on a plain message does (#3461)", () => {
    const { tree, onOpenActions } = mount();
    // The shell's Pressable: the one that owns the card's long press, not a
    // reaction chip's.
    const body = tree.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.onLongPress === onOpenActions &&
        node.props.accessibilityLabel === undefined,
    );
    vi.mocked(Keyboard.dismiss).mockClear();

    act(() => body.props.onPress());
    expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
    expect(onOpenActions).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });
});
