/** @vitest-environment jsdom */
import React from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

// These screens paint with the chapter accent (`useChapterBranding`), which
// reads the current chapter through the client provider these specs don't
// mount. A purple chapter's values, deliberately not house gold; the hook
// itself has its own spec.
vi.mock("@/lib/chapter-branding", async () => {
  const { chapterBrandingMock, PURPLE_BRANDING } =
    await import("@/test/chapter-branding");
  return chapterBrandingMock(PURPLE_BRANDING);
});
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";
import { AuditGlyph, LockGlyph } from "./card-glyphs";
import { ChannelStart } from "./channel-start";

/**
 * The mobile channel start's mark: one conversation, one mark, the same one
 * its channel-list row draws (`channel-row.tsx`).
 */

function render(props: React.ComponentProps<typeof ChannelStart>) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <ChannelStart {...props} />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

describe("ChannelStart mark", () => {
  it("draws a # for a plain channel", () => {
    const tree = render({
      type: "PUBLIC",
      channelName: "general",
      displayName: "general",
    });
    expect(tree.root.findAllByType(AuditGlyph)).toHaveLength(0);
    expect(screenText(tree).split("\n")[0]).toBe("#");
  });

  it("draws the audit shield for #chapter-audit", () => {
    const tree = render({
      type: "PUBLIC",
      channelName: "chapter-audit",
      displayName: "chapter-audit",
    });
    expect(tree.root.findAllByType(AuditGlyph)).toHaveLength(1);
    expect(screenText(tree)).not.toMatch(/^#$/m);
  });

  it("draws the lock its chat-home row draws for a private or role-gated channel (#4134)", () => {
    for (const type of ["PRIVATE", "ROLE_GATED"]) {
      const tree = render({ type, channelName: "exec", displayName: "exec" });
      expect(tree.root.findAllByType(LockGlyph)).toHaveLength(1);
      expect(screenText(tree)).not.toMatch(/^#$/m);
    }
  });

  it("draws a DM's initials from the other member's name, not the channel's", () => {
    const tree = render({
      type: "DM",
      channelName: "dm-7f3a",
      displayName: "Sam Lee",
    });
    const lines = screenText(tree).split("\n");
    expect(lines[0]).toBe("SL");
    expect(lines).toContain(
      "This is the start of your conversation with Sam Lee.",
    );
  });

  it("draws initials for a group DM too", () => {
    const tree = render({
      type: "GROUP_DM",
      channelName: "gdm-1",
      displayName: "Sam, Alex",
    });
    expect(screenText(tree).split("\n")[0]).toBe("SA");
  });

  it("reads an unknown type as a plain channel", () => {
    const tree = render({
      type: "SOMETHING_NEW",
      channelName: "lounge",
      displayName: "lounge",
    });
    const lines = screenText(tree).split("\n");
    expect(lines[0]).toBe("#");
    expect(lines).toContain("This is the start of #lounge.");
  });
});

/**
 * The door into a channel's settings (#6031), as web's channel start has
 * one: given only to a viewer who can manage channels, never on a DM.
 */
describe("ChannelStart Edit channel", () => {
  function pressButton(tree: ReactTestRenderer, label: string) {
    const button = tree.root.find(
      (node) =>
        node.props.accessibilityRole === "button" &&
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    );
    act(() => button.props.onPress());
  }

  it("offers nothing without onEdit", () => {
    const tree = render({
      type: "PUBLIC",
      channelName: "general",
      displayName: "general",
      description: "Chapter news",
    });
    expect(screenText(tree)).not.toContain("Edit channel");
  });

  it("offers Edit channel when the channel has a description", () => {
    const onEdit = vi.fn();
    const tree = render({
      type: "PUBLIC",
      channelName: "general",
      displayName: "general",
      description: "Chapter news",
      onEdit,
    });
    pressButton(tree, "Edit channel");
    expect(onEdit).toHaveBeenCalledWith({ focusDescription: false });
  });

  it("offers Add a description, focused on that field, when it has none", () => {
    const onEdit = vi.fn();
    const tree = render({
      type: "PUBLIC",
      channelName: "general",
      displayName: "general",
      description: null,
      onEdit,
    });
    pressButton(tree, "Add a description");
    expect(onEdit).toHaveBeenCalledWith({ focusDescription: true });
  });

  it("never offers it on a direct message", () => {
    const tree = render({
      type: "DM",
      channelName: "dm-1",
      displayName: "Casey Doe",
      onEdit: vi.fn(),
    });
    const text = screenText(tree);
    expect(text).not.toContain("Edit channel");
    expect(text).not.toContain("Add a description");
  });
});
