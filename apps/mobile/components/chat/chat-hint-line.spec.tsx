import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import {
  FrappClientProvider,
  resetChatHintsForTest,
  seedChatHintForTest,
} from "@repo/hooks";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";

const client = vi.hoisted(() => ({ POST: vi.fn(async () => ({ data: {} })) }));

// The card's own behaviour is Ask's, covered in `ask-proposal.spec.tsx`.
vi.mock("@/components/ask/ask-proposal", async () => {
  const { Text } = await import("react-native");
  return {
    AskAnswerCards: ({ ids }: { ids: readonly string[] }) => (
      <Text testID="hint-card">{ids.join(",")}</Text>
    ),
  };
});
vi.mock("@/components/ai/report-ai-sheet", () => ({
  useAiReport: () => ({
    offered: true,
    isReported: () => false,
    report: vi.fn(),
    reportSheet: null,
  }),
}));

import { ChatHintLine } from "./chat-hint-line";

afterEach(() => {
  resetChatHintsForTest();
  client.POST.mockClear();
});

const TOMORROW_9PM = (() => {
  const at = new Date();
  at.setDate(at.getDate() + 1);
  at.setHours(21, 0, 0, 0);
  return at.toISOString();
})();

const proposed = {
  status: "proposed" as const,
  suggestion: {
    id: "s1",
    new_event: { name: "Cabinet Meeting", start_time: TOMORROW_9PM },
  } as never,
};

function render(stale = false): ReactTestRenderer {
  let rendered!: ReactTestRenderer;
  act(() => {
    rendered = create(
      <FrappClientProvider client={client as never} chapterId="chapter-1">
        <FrappThemeProvider>
          <ChatHintLine messageId="m1" stale={stale} />
        </FrappThemeProvider>
      </FrappClientProvider>,
    );
  });
  return rendered;
}

/** The control a label names: by its accessible name, or the words it draws. */
const pressable = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll(
    (node) =>
      typeof node.props.onPress === "function" &&
      (node.props.accessibilityLabel === label ||
        node.findAll((child) => child.props.children === label).length > 0),
  )[0]!;

describe("ChatHintLine (phone)", () => {
  it("draws nothing under a message with no hint", () => {
    const tree = render();

    expect(tree.toJSON()).toBeNull();
  });

  it("draws nothing once the message is deleted or edited", () => {
    seedChatHintForTest("m1", proposed);

    expect(render(true).toJSON()).toBeNull();
  });

  it("says the event is not on the calendar, in web's words", () => {
    seedChatHintForTest("m1", proposed);
    const tree = render();

    expect(screenText(tree)).toContain(
      "No Cabinet Meeting on the calendar tomorrow at 9 PM",
    );
    expect(screenText(tree)).toContain("Make it an event");
  });

  it("draws Ask's card in its place when asked", () => {
    seedChatHintForTest("m1", proposed);
    const tree = render();

    act(() => pressable(tree, "Make it an event").props.onPress());

    expect(tree.root.findByProps({ testID: "hint-card" })).toBeTruthy();
  });

  it("dismissing takes the line away and dismisses the waiting card", () => {
    seedChatHintForTest("m1", proposed);
    const tree = render();

    act(() => pressable(tree, "Dismiss hint").props.onPress());

    expect(tree.toJSON()).toBeNull();
    expect(client.POST).toHaveBeenCalledWith(
      "/v1/ai/suggestions/{id}/dismiss",
      { params: { path: { id: "s1" } }, body: {} },
    );
  });

  it("opens the weekly card when offered, and dismisses the one-time card (#6300)", () => {
    seedChatHintForTest("m1", {
      ...proposed,
      weekly: {
        id: "s2",
        new_event: { name: "Cabinet Meeting", start_time: TOMORROW_9PM },
      } as never,
    });
    const tree = render();

    act(() => pressable(tree, "Make it weekly").props.onPress());

    expect(tree.root.findByProps({ testID: "hint-card" }).props.children).toBe(
      "s2",
    );
    expect(client.POST).toHaveBeenCalledWith(
      "/v1/ai/suggestions/{id}/dismiss",
      { params: { path: { id: "s1" } }, body: {} },
    );
  });

  it("offers a to-do as a task (#6301)", () => {
    seedChatHintForTest("m1", {
      status: "proposed",
      suggestion: {
        id: "t1",
        kind: "task",
        task: { title: "Book the bus", due_date: null, due_at: null },
      } as never,
    });
    const tree = render();

    expect(screenText(tree)).toContain("To-do: Book the bus");
    act(() => pressable(tree, "Make it a task").props.onPress());

    expect(tree.root.findByProps({ testID: "hint-card" }).props.children).toBe(
      "t1",
    );
  });

  it("opens an event already on the calendar", () => {
    const router = useRouter();
    seedChatHintForTest("m1", {
      status: "on_calendar",
      event: {
        id: "e1",
        name: "Cabinet Meeting",
        start_time: TOMORROW_9PM,
        end_time: TOMORROW_9PM,
      },
    });
    const tree = render();

    expect(screenText(tree)).toContain(
      "Cabinet Meeting is on the calendar tomorrow at 9 PM",
    );
    act(() => pressable(tree, "Open").props.onPress());

    expect(JSON.stringify(vi.mocked(router.push).mock.calls)).toContain("e1");
  });
});
