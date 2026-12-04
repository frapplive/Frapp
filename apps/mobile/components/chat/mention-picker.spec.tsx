/** @vitest-environment jsdom */
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/chapter-branding", async () => {
  const { chapterBrandingMock, PURPLE_BRANDING } =
    await import("@/test/chapter-branding");
  return chapterBrandingMock(PURPLE_BRANDING);
});

import { mentionPickerRows } from "@repo/validation";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";
import { MentionPicker, type MentionRoleRow } from "./mention-picker";

/**
 * A group's row names its kind (#6317): the picker forwards `group_kind` to
 * `mentionRoleHint`, so a major reads "Major", not "Role", as web's badge
 * does.
 */
function render(roles: MentionRoleRow[], query: string) {
  const suggestions = mentionPickerRows([], roles, query, { ask: false });
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <MentionPicker suggestions={suggestions} onPick={vi.fn()} />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

describe("MentionPicker: a group's kind (#6317)", () => {
  it("names a pledge class, class year and major by their kind", () => {
    const tree = render(
      [
        {
          role_id: "p",
          name: "Alpha",
          mentionable: true,
          kind: "group",
          group_kind: "pledge_class",
        },
        {
          role_id: "y",
          name: "Class of 2027",
          mentionable: true,
          kind: "group",
          group_kind: "class_year",
        },
        {
          role_id: "m",
          name: "Economics",
          mentionable: true,
          kind: "group",
          group_kind: "major",
        },
      ],
      "",
    );
    const text = screenText(tree);
    expect(text).toContain("Pledge class");
    expect(text).toContain("Class year");
    expect(text).toContain("Major");
    expect(
      tree.root.findAll(
        (node) =>
          node.props.accessibilityLabel ===
          "Mention everyone in the Economics major",
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe("MentionPicker: a role's colour and reach (#6744)", () => {
  it("paints the glyph in the role's colour and says its tier and who it notifies", () => {
    const tree = render(
      [
        {
          role_id: "s",
          name: "Secretary",
          mentionable: true,
          kind: "role",
          color: null,
          hue: "#5CC8F0",
          tier: "Exec board",
          member_count: 1,
        },
      ],
      "sec",
    );
    expect(screenText(tree)).toContain("Exec board · 1 person");
    const glyph = tree.root.findByProps({ testID: "mention-role-glyph" });
    const painted = glyph.findAll((node) => node.props.color === "#5CC8F0");
    expect(painted.length).toBeGreaterThan(0);
    expect(
      tree.root.findAll(
        (node) =>
          node.props.accessibilityLabel ===
          "Mention everyone in the Secretary role, 1 person",
      ).length,
    ).toBeGreaterThan(0);
  });
});
