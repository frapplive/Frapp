import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackHandler, Dimensions, Text } from "react-native";
import { useSharedValue } from "react-native-reanimated";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/lib/chat/emoji-choices", () => ({ useQuickReactions: () => [] }));
vi.mock("./screen-channel", () => ({
  useConversationRoom: () => ({ top: 118, bottom: 60 }),
}));

import { CONTROL_WORDS, MESSAGE_MENU_WORDS } from "@repo/validation";
import { flatStyle } from "@/test/flat-style";
import type { Box } from "@repo/ui/phone/popover";
import { FrappUi } from "../ui/provider";
import { HELD_AIR, HELD_GAP } from "./held-place";
import { HeldConversation, MessageMenu } from "./message-menu";

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const MENU = 300;
const onClose = vi.fn();
const reactions = { mine: () => false, onReact: vi.fn(), onMore: vi.fn() };

function Held({ message, reacts }: { message: Box; reacts: boolean }) {
  const shift = useSharedValue(0);
  return (
    <MessageMenu
      message={message}
      shift={shift}
      tiles={[]}
      entries={[{ label: "Reply", icon: "reply", onSelect: vi.fn() }]}
      reactions={reacts ? reactions : null}
      onClose={onClose}
    />
  );
}

const menu = () =>
  tree!.root.find(
    (node) =>
      typeof node.type === "string" && node.props.accessibilityRole === "menu",
  );
const topOf = (node: { props: { style?: unknown } }) =>
  (flatStyle(node.props.style) as { top: number }).top;

/** A message held, once its menu has said how tall it is. */
async function hold(at: { y: number; height: number }, reacts = true) {
  onClose.mockClear();
  vi.mocked(BackHandler.addEventListener).mockClear();
  await act(async () => {
    tree = create(
      <FrappUi>
        <Held message={{ x: 0, width: 402, ...at }} reacts={reacts} />
      </FrappUi>,
    );
  });
  act(() =>
    menu().props.onLayout({ nativeEvent: { layout: { height: MENU } } }),
  );
}

describe("a held message's menu (#9165)", () => {
  it("opens right under the message, where it was being read", async () => {
    await hold({ y: 250, height: 60 });
    expect(topOf(menu())).toBe(250 + 60 + HELD_AIR + HELD_GAP);
  });

  it("near the foot, moves the message up until its menu fits under it", async () => {
    const { height } = Dimensions.get("window");
    await hold({ y: height - 120, height: 60 });
    const top = topOf(menu());
    expect(top).toBeLessThan(height - 120);
    expect(top + MENU).toBeLessThanOrEqual(height);
  });

  it("reads one that was under the conversation's name from below it", async () => {
    await hold({ y: 60, height: 80 }, false);
    expect(topOf(menu())).toBe(118 + HELD_AIR + 80 + HELD_AIR + HELD_GAP);
  });

  it("closes on a tap outside, on Android's back and on a screen reader's escape", async () => {
    await hold({ y: 250, height: 60 });
    const outside = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === CONTROL_WORDS.close,
    );
    act(() => outside.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    const back = vi.mocked(BackHandler.addEventListener).mock.calls.at(-1)![1];
    act(() => void back({} as never));
    expect(onClose).toHaveBeenCalledTimes(2);
    const layer = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props.onAccessibilityEscape === "function",
    );
    act(() => layer.props.onAccessibilityEscape());
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(menu().props.accessibilityLabel).toBe(MESSAGE_MENU_WORDS.menuLabel);
  });
});

describe("the conversation behind it", () => {
  function Conversation({ held, words }: { held: boolean; words: string }) {
    const shift = useSharedValue(0);
    return (
      <HeldConversation shift={shift} held={held}>
        <Text>{words}</Text>
      </HeldConversation>
    );
  }
  const said = () => tree!.root.findByType(Text).props.children;
  const show = (held: boolean, words: string) =>
    act(() => {
      const ui = <Conversation held={held} words={words} />;
      if (tree) tree.update(ui);
      else tree = create(ui);
    });

  // A message that arrived pushed the held one out from under its menu.
  it("stays as it was while a message is held, and catches up after", () => {
    show(false, "two messages");
    show(true, "two messages");
    show(true, "three messages");
    expect(said()).toBe("two messages");
    show(false, "three messages");
    expect(said()).toBe("three messages");
  });
});
