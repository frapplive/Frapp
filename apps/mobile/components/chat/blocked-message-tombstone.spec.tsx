import React, { act } from "react";
import { StyleSheet } from "react-native";
import { create } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatDensity } from "@repo/chat-core/density";
import {
  resetChatDensityForTests,
  setChatDensity,
} from "@/lib/chat/chat-density";
import { FrappThemeProvider } from "@/lib/theme";

// `useChapterBranding` needs a chapter client this file has no reason to
// provide; `chapter-branding.spec.tsx` owns that behavior.
vi.mock("@/lib/chapter-branding", async () => {
  const { chapterBrandingMock, MUTED_GOLD_BRANDING } =
    await import("@/test/chapter-branding");
  return chapterBrandingMock(MUTED_GOLD_BRANDING);
});

import { BlockedMessageTombstone } from "./blocked-message-tombstone";

function rowPaddingTop(startsRun: boolean): unknown {
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <BlockedMessageTombstone
          senderName="Casey"
          canUnblock
          onUnblock={vi.fn()}
          startsRun={startsRun}
        />
      </FrappThemeProvider>,
    );
  });
  // The tombstone's outermost View is its row.
  const row = tree.root.findAll(
    (node) =>
      (node.type as unknown) === "View" &&
      typeof node.props.style !== "function",
  )[0]!;
  const paddingTop = StyleSheet.flatten(row.props.style)?.paddingTop;
  act(() => tree.unmount());
  return paddingTop;
}

// It stands in a run beside real rows, so it starts one as they do in each
// density (§11 § Density, `lib/chat/message-row-measures.ts`, #6642).
describe("BlockedMessageTombstone run spacing", () => {
  afterEach(() => {
    act(() => setChatDensity("cozy"));
    resetChatDensityForTests();
  });

  it.each<[ChatDensity, number]>([
    ["cozy", 20],
    ["compact", 8],
    ["bubbles", 16],
  ])("starts a run in %s as a message row does (%d)", (density, gap) => {
    act(() => setChatDensity(density));
    expect(rowPaddingTop(true)).toBe(gap);
    expect(rowPaddingTop(false)).toBe(2);
  });
});
