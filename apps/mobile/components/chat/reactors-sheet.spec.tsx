/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type { BlockState } from "@repo/chat-core/blocks";
import { reactionActionType, type ChatMessage } from "@repo/chat-core/types";
import { FrappThemeProvider } from "@/lib/theme";
import * as expoRouter from "expo-router";
import { wedgingModal } from "@/test/wedging-sheet";
import { useReactorsSheet } from "./reactors-sheet";

const { __blur: blur, __refocus: refocus } = expoRouter as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

/**
 * Who reacted (#6635): the sheet a reaction chip's long-press opens on its
 * emoji.
 */

vi.mock("@/lib/chapter-branding", async () => {
  const { chapterBrandingMock, MUTED_GOLD_BRANDING } =
    await import("@/test/chapter-branding");
  return chapterBrandingMock(MUTED_GOLD_BRANDING);
});

const VIEWER = "viewer";
const NAMES: Record<string, string> = {
  viewer: "Pat Viewer",
  ana: "Ana Brother",
  ben: "Ben Brother",
  blocked: "Blocked Member",
};
const thumbs = reactionActionType("👍");
const party = reactionActionType("🎉");

function message(reactions: Record<string, string[]>): ChatMessage {
  return {
    id: "msg-1",
    channel_id: "chan-1",
    sender_id: "ana",
    content: "Chapter at 8",
    is_deleted: false,
    reactions,
  } as unknown as ChatMessage;
}

const blockState: BlockState = {
  status: "ready",
  ids: new Set(["blocked"]),
  unblocked: new Set(),
  cleared: new Set(),
};

type Opener = (messageId: string, actionType: string) => void;

function mount(
  reactions: Record<string, string[]>,
  onOpenProfile: (userId: string) => void = vi.fn(),
) {
  let open!: Opener;
  let current: ChatMessage | undefined = message(reactions);
  const modal = wedgingModal();
  function Host() {
    const reactors = useReactorsSheet({
      scope: "chan-1",
      messageFor: () => current,
      blockState,
      viewerId: VIEWER,
      nameFor: (id) => NAMES[id] ?? null,
      avatarFor: () => null,
      onOpenProfile,
    });
    open = reactors.open;
    return <>{reactors.sheet}</>;
  }
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <Host />
      </FrappThemeProvider>,
      {
        createNodeMock: (element) =>
          element.type === "BottomSheetModal" ? modal : null,
      },
    );
  });
  const sheetProps = () =>
    tree.root.find((node) => (node.type as unknown) === "BottomSheetModal")
      .props as {
      onAnimate: (from: number, to: number) => void;
      onDismiss: () => void;
    };
  return {
    tree,
    modal,
    closed: () => act(() => sheetProps().onDismiss()),
    open: (actionType: string) => {
      act(() => open("msg-1", actionType));
      // gorhom reports the sheet up once it starts opening.
      act(() => sheetProps().onAnimate(-1, 0));
    },
    update: (next: Record<string, string[]> | null) => {
      current = next ? message(next) : undefined;
      act(() =>
        tree.update(
          <FrappThemeProvider>
            <Host />
          </FrappThemeProvider>,
        ),
      );
    },
  };
}

const tabs = (tree: ReactTestRenderer) =>
  tree.root
    .findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "tab",
    )
    .map((node) => ({
      label: node.props.accessibilityLabel as string,
      selected: !!node.props.accessibilityState?.selected,
      press: () => act(() => node.props.onPress()),
    }));

const rowLabels = (tree: ReactTestRenderer) =>
  tree.root
    .findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        typeof node.props.testID === "string" &&
        node.props.testID.startsWith("reactor-row-"),
    )
    .map((node) => node.props.accessibilityLabel as string);

describe("the who-reacted sheet", () => {
  it("opens on the long-pressed chip's tab, with All first and a tab per emoji", () => {
    const { tree, open } = mount({
      [thumbs]: ["ana", VIEWER],
      [party]: ["ben"],
    });
    open(party);

    expect(tabs(tree).map(({ label, selected }) => [label, selected])).toEqual([
      ["All, 3", false],
      ["👍, 2", false],
      ["🎉, 1", true],
    ]);
    expect(rowLabels(tree)).toEqual(["Ben Brother"]);
  });

  it("lists You first, and what each member reacted with on All", () => {
    const { tree, open } = mount({
      [thumbs]: ["ana", VIEWER],
      [party]: ["ana"],
    });
    open(thumbs);

    expect(rowLabels(tree)).toEqual(["You", "Ana Brother"]);
    tabs(tree)[0]!.press();
    expect(rowLabels(tree)).toEqual(["You, 👍", "Ana Brother, 👍 🎉"]);
  });

  it("never lists a blocked member, and its counts match the chips", () => {
    const { tree, open } = mount({
      [thumbs]: ["ana", "blocked"],
      [party]: ["blocked"],
    });
    open(thumbs);

    expect(tabs(tree).map(({ label }) => label)).toEqual(["All, 1", "👍, 1"]);
    expect(JSON.stringify(tree.toJSON())).not.toContain("Blocked Member");
  });

  it("follows the chips live, falling back to All when a tab empties", () => {
    const { tree, open, update } = mount({
      [thumbs]: ["ana"],
      [party]: ["ben"],
    });
    open(party);
    update({ [thumbs]: ["ana", "ben"] });

    expect(tabs(tree).map(({ label, selected }) => [label, selected])).toEqual([
      ["All, 2", true],
      ["👍, 2", false],
    ]);
  });

  it("opens a member's profile from their row", () => {
    const onOpenProfile = vi.fn();
    const { tree, open } = mount({ [thumbs]: ["ana"] }, onOpenProfile);
    open(thumbs);

    const row = tree.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.testID === "reactor-row-ana",
    );
    act(() => row.props.onPress());
    expect(onOpenProfile).toHaveBeenCalledWith("ana");
  });

  it("closes when the last reaction goes, or the message does", () => {
    const { modal, open, update, closed } = mount({ [thumbs]: ["ana"] });
    open(thumbs);
    expect(modal.present).toHaveBeenCalledTimes(1);

    update({});
    expect(modal.dismiss).toHaveBeenCalledTimes(1);
    closed();

    update({ [thumbs]: ["ana"] });
    open(thumbs);
    update(null);
    expect(modal.dismiss).toHaveBeenCalledTimes(2);
  });

  it("closes on a blur, and comes back after a profile opened from a row", () => {
    const onOpenProfile = vi.fn();
    const { tree, modal, open } = mount({ [thumbs]: ["ana"] }, onOpenProfile);

    open(thumbs);
    act(() => blur());
    expect(modal.dismiss).toHaveBeenCalledTimes(1);
    act(() => refocus());
    expect(modal.present).toHaveBeenCalledTimes(1);

    open(thumbs);
    const row = tree.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.testID === "reactor-row-ana",
    );
    act(() => row.props.onPress());
    act(() => blur());
    act(() => refocus());
    expect(onOpenProfile).toHaveBeenCalledWith("ana");
    expect(modal.present).toHaveBeenCalledTimes(3);
  });
});
