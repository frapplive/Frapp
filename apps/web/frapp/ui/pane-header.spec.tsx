import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { emojiSources, notoPath } from "@/tests/emoji";
import { PaneHeader } from "./pane-header";

/**
 * The quiet line beside or under a page's title (`meta`) carries a person's
 * name in a direct conversation, so its emoji draw as Noto's (#6796).
 */
afterEach(cleanup);

describe("a pane header's meta line", () => {
  it.each([
    ["beside the title", false],
    ["under the title", true],
  ])("draws emoji %s as Noto's, keeping the characters", (_where, stacked) => {
    render(<PaneHeader title="Thread" meta="Sam 🏈" stacked={stacked} />);
    const line = screen.getByText(/^Sam/, { selector: "p" });
    expect(line).toHaveTextContent("Sam 🏈");
    expect(emojiSources(line)).toEqual([notoPath("🏈")]);
  });
});
