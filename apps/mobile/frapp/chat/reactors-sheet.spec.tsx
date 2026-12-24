import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Who reacted, on the new phone chat (#6627): the sheet a long-press on a
 * reaction chip opens, with legacy's rules (`components/chat/reactors-sheet`,
 * #6635). That the channel and the thread host it is their own specs'.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
// The card a row opens: what it holds is its own spec's.
let card: { userId: string; onClose: () => void; onLeave: () => void } | null =
  null;
vi.mock("@/frapp/directory/member-card", () => ({
  MemberCard: (props: NonNullable<typeof card>) => {
    card = props;
    return null;
  },
}));

import * as router from "expo-router";
import type { BlockState } from "@repo/chat-core/blocks";
import type { ChatMessage } from "@repo/chat-core/types";
import { REACTORS_WORDS } from "@repo/validation";
import { useReactorsSheet } from "@/frapp/chat/reactors-sheet";
import type { PersonFace } from "@/frapp/chat/row-people";
import { MemberSheetProvider } from "@/frapp/directory/member-sheet";
import { FrappUi } from "@/frapp/ui/provider";

const NAMES: Record<string, string> = {
  u1: "Alex Brandt",
  u2: "Sam Ortiz",
  u3: "Jordan Ellis",
  me: "Pat Viewer",
};
const faceOf = (userId: string): PersonFace => ({
  name: NAMES[userId] ?? "Member",
  src: null,
  tint: null,
});
const ready = (blocked: string[] = []): BlockState => ({
  status: "ready",
  ids: new Set(blocked),
  unblocked: new Set(),
  cleared: new Set(),
});

function message(
  id: string,
  reactions: Record<string, string[]>,
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  return { id, reactions, is_deleted: false, ...extra } as ChatMessage;
}

let tree: ReactTestRenderer | undefined;
let openSheet: (messageId: string, actionType: string) => void = () => {};

function Host({
  messages,
  blockState = ready(),
  scope = "ch1",
}: {
  messages: ChatMessage[];
  blockState?: BlockState;
  scope?: string;
}) {
  const reactors = useReactorsSheet({
    scope,
    messages,
    blockState,
    viewerId: "me",
    faceOf,
  });
  useEffect(() => {
    openSheet = reactors.open;
  });
  return reactors.sheet;
}

const draw = async (props: Parameters<typeof Host>[0]) => {
  const ui = (
    <FrappUi>
      <MemberSheetProvider>
        <Host {...props} />
      </MemberSheetProvider>
    </FrappUi>
  );
  await act(async () => {
    if (tree) tree.update(ui);
    else tree = create(ui);
  });
};
const open = async (messageId: string, actionType: string) => {
  await act(async () => openSheet(messageId, actionType));
};
/** The tabs, as their chips say them, and which one is lit. */
const tabs = () =>
  tree!.root
    .findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityState?.selected !== undefined &&
        node.props.accessibilityRole === "button",
    )
    .map((node) => ({
      label: node.props.accessibilityLabel as string,
      on: Boolean(node.props.accessibilityState.selected),
      press: () => node.props.onPress(),
    }));
/** Each listed person, as a screen reader hears the row. */
const people = () =>
  tree!.root
    .findAll(
      (node) =>
        typeof node.props.testID === "string" &&
        node.props.testID.startsWith("reactor-row-"),
    )
    .map(
      (node) =>
        // The row opens the person's page, so it is a button.
        node.find(
          (each) =>
            each.props.accessibilityRole === "button" &&
            typeof each.props.accessibilityLabel === "string",
        ).props.accessibilityLabel as string,
    );
const isOpen = () =>
  tree!.root.findAll((node) => node.props.accessibilityViewIsModal === true)
    .length > 0;

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("who reacted", () => {
  const reacted = message("m1", {
    "reaction:👍": ["u1", "me", "u2"],
    "reaction:🎉": ["u2"],
  });

  it("opens on the chip's own tab, All first, You first", async () => {
    await draw({ messages: [reacted] });
    expect(isOpen()).toBe(false);
    await open("m1", "reaction:👍");
    expect(tabs().map(({ label, on }) => [label, on])).toEqual([
      [REACTORS_WORDS.tab(REACTORS_WORDS.all, 3), false],
      [REACTORS_WORDS.tab("👍", 3), true],
      [REACTORS_WORDS.tab("🎉", 1), false],
    ]);
    expect(people()).toEqual([REACTORS_WORDS.you, "Alex Brandt", "Sam Ortiz"]);
  });

  it("lists on All what each member reacted with", async () => {
    await draw({ messages: [reacted] });
    await open("m1", "reaction:🎉");
    expect(people()).toEqual(["Sam Ortiz"]);
    await act(async () => tabs()[0]!.press());
    expect(people()).toEqual([
      REACTORS_WORDS.row(REACTORS_WORDS.you, "👍"),
      REACTORS_WORDS.row("Alex Brandt", "👍"),
      REACTORS_WORDS.row("Sam Ortiz", "👍 🎉"),
    ]);
  });

  it("never names a blocked member, and counts as the chips do", async () => {
    await draw({ messages: [reacted], blockState: ready(["u2"]) });
    await open("m1", "reaction:👍");
    expect(tabs().map(({ label }) => label)).toEqual([
      REACTORS_WORDS.tab(REACTORS_WORDS.all, 2),
      REACTORS_WORDS.tab("👍", 2),
    ]);
    expect(people()).toEqual([REACTORS_WORDS.you, "Alex Brandt"]);
  });

  it("shows All when the open tab's last reaction goes", async () => {
    await draw({ messages: [reacted] });
    await open("m1", "reaction:🎉");
    await draw({
      messages: [message("m1", { "reaction:👍": ["u1"], "reaction:🎉": [] })],
    });
    expect(tabs().map(({ label, on }) => [label, on])).toEqual([
      [REACTORS_WORDS.tab(REACTORS_WORDS.all, 1), true],
      [REACTORS_WORDS.tab("👍", 1), false],
    ]);
  });

  it("closes when the message is deleted, and stays closed", async () => {
    await draw({ messages: [reacted] });
    await open("m1", "reaction:👍");
    await draw({ messages: [{ ...reacted, is_deleted: true }] });
    expect(isOpen()).toBe(false);
    await draw({ messages: [reacted] });
    expect(isOpen()).toBe(false);
  });

  it("closes when the last reaction goes", async () => {
    await draw({ messages: [reacted] });
    await open("m1", "reaction:👍");
    await draw({ messages: [message("m1", {})] });
    expect(isOpen()).toBe(false);
  });

  it("closes when the conversation changes", async () => {
    await draw({ messages: [reacted] });
    await open("m1", "reaction:👍");
    expect(isOpen()).toBe(true);
    await draw({ messages: [reacted], scope: "ch2" });
    expect(isOpen()).toBe(false);
  });

  it("opens your own row on your Profile tab, as the Directory does (#7546)", async () => {
    vi.mocked(router.useRouter().push).mockClear();
    vi.mocked(router.useRouter().dismissTo).mockClear();
    await draw({ messages: [reacted] });
    await open("m1", "reaction:👍");
    const mine = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "button" &&
        typeof node.props.onPress === "function" &&
        /^You\b/.test(String(node.props.accessibilityLabel)),
    );
    expect(mine.length).toBeGreaterThan(0);
    await act(async () => mine[0]!.props.onPress());
    expect(vi.mocked(router.useRouter().dismissTo)).toHaveBeenCalledWith(
      "/profile",
    );
    expect(vi.mocked(router.useRouter().push)).not.toHaveBeenCalled();
  });

  it("opens a person's card from their row, and comes back on the same tab once it is put away", async () => {
    await draw({ messages: [reacted] });
    await open("m1", "reaction:🎉");
    const row = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "button" &&
        node.props.accessibilityLabel === "Sam Ortiz",
    );
    await act(async () => row.props.onPress());
    expect(card?.userId).toBe("u2");
    expect(isOpen()).toBe(false);
    act(() => card!.onClose());
    expect(isOpen()).toBe(true);
    expect(tabs().find(({ on }) => on)?.label).toBe(
      REACTORS_WORDS.tab("🎉", 1),
    );
  });

  it("stays closed when the card leaves for another screen", async () => {
    await draw({ messages: [reacted] });
    await open("m1", "reaction:🎉");
    const row = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "button" &&
        node.props.accessibilityLabel === "Sam Ortiz",
    );
    await act(async () => row.props.onPress());
    act(() => card!.onLeave());
    expect(isOpen()).toBe(false);
  });

  it("closes from its round glass X, since it only shows who reacted", async () => {
    await draw({ messages: [reacted] });
    await open("m1", "reaction:👍");
    const x = tree!.root.find(
      (node) => node.props.symbol === "close" && node.props.surface === "glass",
    );
    await act(async () => x.props.onPress());
    expect(isOpen()).toBe(false);
  });
});
