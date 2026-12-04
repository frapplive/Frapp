/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import type { ScheduledMessage } from "@repo/hooks";
import { FrappThemeProvider } from "@/lib/theme";
import { drawnText, screenText } from "@/test/screen-text";

vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({ accent: "#CB9FFF" }),
}));

const rows: { current: ScheduledMessage[] } = { current: [] };
const sendNow = vi.fn();
const remove = vi.fn();
const update = vi.fn();

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useScheduledMessages: () => ({
    data: rows.current,
    isPending: false,
    isError: false,
  }),
  useSendScheduledMessageNow: () => ({ mutate: sendNow, isPending: false }),
  useDeleteScheduledMessage: () => ({ mutate: remove, isPending: false }),
  useUpdateScheduledMessage: () => ({ mutate: update, isPending: false }),
  useMemberDisplayNames: () => ({
    byId: { "u-alice": "Alice Chen" },
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useChapterRoster: () => ({
    data: [{ user_id: "u-alice", display_name: "Alice Chen" }],
  }),
  useMentionRoles: () => ({
    data: [{ role_id: "r-pledges", name: "Pledges", mentionable: true }],
  }),
  useMentionPickerSources: () => ({
    members: [{ user_id: "u-alice", display_name: "Alice Chen" }],
    roles: [{ role_id: "r-pledges", name: "Pledges", mentionable: true }],
  }),
}));

import {
  ScheduledMessagesSheet,
  ScheduledRows,
} from "./scheduled-messages-sheet";
import { expectHostDismissGuarded } from "@/test/wedging-sheet";

function message(overrides: Partial<ScheduledMessage>): ScheduledMessage {
  const at = new Date();
  at.setDate(at.getDate() + 2);
  at.setHours(9, 0, 0, 0);
  return {
    id: "s1",
    channel_id: "c1",
    content: "Chapter is at 8",
    mention_picks: null,
    attachments: [],
    reply_to_id: null,
    thread_root_id: null,
    send_at: at.toISOString(),
    status: "pending",
    failure_reason: null,
    created_at: at.toISOString(),
    updated_at: at.toISOString(),
    ...overrides,
  };
}

const setSelection = vi.fn();

function render(list: ScheduledMessage[]) {
  rows.current = list;
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <ScheduledRows channelId="c1" />
      </FrappThemeProvider>,
      {
        // The edit's field, so the `@` list can move the caret after a pick.
        createNodeMock: (el) =>
          (el.type as unknown) === "BottomSheetTextInput"
            ? { setSelection }
            : null,
      },
    );
  });
  return tree;
}

const button = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll(
    (node) => node.type === ("Pressable" as never) && drawnText(node) === label,
  )[0];

describe("ScheduledRows (#4956)", () => {
  it("says so when nothing is scheduled", () => {
    expect(screenText(render([]))).toContain("Nothing scheduled here.");
  });

  it("lists a pending message with when it goes, Send now and Delete", () => {
    const tree = render([message({})]);
    expect(screenText(tree)).toContain("Chapter is at 8");
    expect(screenText(tree)).toMatch(/at 9:00/);
    act(() => button(tree, "Send now")!.props.onPress());
    expect(sendNow.mock.calls[0]![0]).toBe("s1");
    act(() => button(tree, "Delete")!.props.onPress());
    expect(remove.mock.calls[0]![0]).toBe("s1");
  });

  it("says why a failed one didn't send, and offers no Send now", () => {
    const tree = render([
      message({ status: "failed", failure_reason: "no_access" }),
    ]);
    expect(screenText(tree)).toContain(
      "Not sent: you can no longer post here.",
    );
    expect(button(tree, "Send now")).toBeUndefined();
  });

  it("saves a failed one with new text and no time, so it goes at once", () => {
    update.mockClear();
    const tree = render([
      message({
        status: "failed",
        failure_reason: "send_failed",
        content: "@Jane chapter is at 8",
        mention_picks: [{ user_id: "u-jane", label: "Jane" }],
      }),
    ]);
    act(() => button(tree, "Edit")!.props.onPress());
    expect(screenText(tree)).toContain("It sends as soon as you save.");
    const input = tree.root.find(
      (node) => (node.type as unknown) === "BottomSheetTextInput",
    );
    act(() => input.props.onChangeText("@Jane chapter is at 9"));
    act(() => button(tree, "Save")!.props.onPress());
    expect(update.mock.calls[0]![0]).toEqual({
      id: "s1",
      content: "@Jane chapter is at 9",
      mentionPicks: [{ user_id: "u-jane", label: "Jane" }],
    });
  });

  describe("the edit's @ list (#6644)", () => {
    const input = (tree: ReactTestRenderer) =>
      tree.root.find(
        (node) => (node.type as unknown) === "BottomSheetTextInput",
      );
    const row = (tree: ReactTestRenderer, label: string) =>
      tree.root.findAll(
        (node) =>
          node.props.accessibilityLabel === label &&
          typeof node.props.onPress === "function",
      )[0];

    it("offers members and roles, and saves a pick ahead of the stored ones", () => {
      update.mockClear();
      setSelection.mockClear();
      const tree = render([
        message({
          content: "@Jane chapter is at 8",
          mention_picks: [{ user_id: "u-jane", label: "Jane" }],
        }),
      ]);
      act(() => button(tree, "Edit")!.props.onPress());
      act(() => input(tree).props.onFocus());
      act(() => input(tree).props.onChangeText("@Jane chapter is at 8, @"));
      expect(row(tree, "Mention Alice Chen")).toBeDefined();
      expect(row(tree, "Mention everyone in the Pledges role")).toBeDefined();
      act(() => input(tree).props.onChangeText("@Jane chapter is at 8, @ali"));
      act(() => row(tree, "Mention Alice Chen")!.props.onPress());
      const text = "@Jane chapter is at 8, @Alice Chen ";
      expect(input(tree).props.value).toBe(text);
      // The caret goes after the pick.
      expect(setSelection).toHaveBeenLastCalledWith(text.length, text.length);
      act(() => button(tree, "Save")!.props.onPress());
      expect(update.mock.calls[0]![0]).toEqual({
        id: "s1",
        content: text,
        mentionPicks: [
          { user_id: "u-alice", label: "Alice Chen" },
          { user_id: "u-jane", label: "Jane" },
        ],
      });
    });

    it("opens no list on starting an edit whose text ends in a handle", () => {
      const tree = render([message({ content: "Bring snacks @ali" })]);
      act(() => button(tree, "Edit")!.props.onPress());
      act(() => input(tree).props.onFocus());
      expect(row(tree, "Mention Alice Chen")).toBeUndefined();
    });

    it("reads the handle at the caret, mid-text, and closes on blur", () => {
      const tree = render([message({ content: "chapter is at 8" })]);
      act(() => button(tree, "Edit")!.props.onPress());
      act(() => input(tree).props.onFocus());
      act(() => input(tree).props.onChangeText("@ali chapter is at 8"));
      act(() =>
        input(tree).props.onSelectionChange({
          nativeEvent: { selection: { start: 4, end: 4 } },
        }),
      );
      act(() => row(tree, "Mention Alice Chen")!.props.onPress());
      expect(input(tree).props.value).toBe("@Alice Chen chapter is at 8");
      act(() =>
        input(tree).props.onChangeText("@Alice Chen chapter is at 8 @a"),
      );
      act(() =>
        input(tree).props.onSelectionChange({
          nativeEvent: { selection: { start: 30, end: 30 } },
        }),
      );
      expect(row(tree, "Mention Alice Chen")).toBeDefined();
      act(() => input(tree).props.onBlur());
      expect(row(tree, "Mention Alice Chen")).toBeUndefined();
    });
  });

  it("gives a failed one a new time from the next preset", () => {
    update.mockClear();
    const tree = render([message({ status: "failed" })]);
    act(() => button(tree, "Edit")!.props.onPress());
    act(() => button(tree, "Pick a time")!.props.onPress());
    act(() => button(tree, "Save")!.props.onPress());
    const vars = update.mock.calls[0]![0];
    expect(vars.content).toBeUndefined();
    expect(vars.sendAt.getHours()).toBe(9);
    expect(vars.sendAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("leaves the time alone when only the text changed", () => {
    update.mockClear();
    const tree = render([message({})]);
    act(() => button(tree, "Edit")!.props.onPress());
    const input = tree.root.find(
      (node) => (node.type as unknown) === "BottomSheetTextInput",
    );
    act(() => input.props.onChangeText("Chapter is at 9"));
    act(() => button(tree, "Save")!.props.onPress());
    expect(update.mock.calls[0]![0].sendAt).toBeUndefined();
  });

  it("saves a text fix on a message whose time just passed, in the API's +00:00 form", () => {
    update.mockClear();
    const due = new Date(Date.now() - 30_000);
    const tree = render([
      message({ send_at: due.toISOString().replace(".000Z", "+00:00") }),
    ]);
    act(() => button(tree, "Edit")!.props.onPress());
    const input = tree.root.find(
      (node) => (node.type as unknown) === "BottomSheetTextInput",
    );
    act(() => input.props.onChangeText("Chapter is at 9"));
    expect(button(tree, "Save")!.props.disabled).toBe(false);
    act(() => button(tree, "Save")!.props.onPress());
    expect(update.mock.calls[0]![0].sendAt).toBeUndefined();
  });

  it("won't save an emptied message", () => {
    const tree = render([message({})]);
    act(() => button(tree, "Edit")!.props.onPress());
    const input = tree.root.find(
      (node) => (node.type as unknown) === "BottomSheetTextInput",
    );
    act(() => input.props.onChangeText("   "));
    expect(button(tree, "Save")!.props.disabled).toBe(true);
  });
});

describe("ScheduledMessagesSheet — dismissed by its host while closed (#5059)", () => {
  it("never reaches the modal unless it is up, so the list still opens", () => {
    rows.current = [];
    expectHostDismissGuarded((ref) => (
      <FrappThemeProvider>
        <ScheduledMessagesSheet ref={ref} channelId="c1" />
      </FrappThemeProvider>
    ));
  });
});
