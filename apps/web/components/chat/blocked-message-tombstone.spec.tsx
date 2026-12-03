import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatDensity } from "@repo/chat-core/density";
import {
  resetChatDensityForTests,
  setChatDensity,
} from "@/lib/chat/chat-density";
import { BlockedMessageTombstone } from "./blocked-message-tombstone";

function rowFor(showHeader: boolean) {
  const { container, unmount } = render(
    <BlockedMessageTombstone
      senderName="Alice Chen"
      canUnblock
      onUnblock={vi.fn()}
      reload={null}
      onReload={vi.fn()}
      showHeader={showHeader}
    />,
  );
  const tokens = (
    container.querySelector('[data-blocked="true"]') as HTMLElement
  ).className.split(/\s+/);
  unmount();
  return tokens;
}

// The tombstone stands in a run beside real rows, so it starts one as they do
// in each density (§11 § Density, `message-row-measures.ts`, #6642).
describe("BlockedMessageTombstone run spacing", () => {
  afterEach(() => {
    act(() => setChatDensity("cozy"));
    window.localStorage.clear();
    resetChatDensityForTests();
  });

  it.each<[ChatDensity, string]>([
    ["cozy", "pt-5"],
    ["compact", "pt-2"],
    ["bubbles", "pt-4"],
  ])("starts a run in %s as a message row does (%s)", (density, pt) => {
    act(() => setChatDensity(density));
    expect(rowFor(true)).toContain(pt);
    expect(rowFor(false)).toContain("pt-0.5");
  });
});
