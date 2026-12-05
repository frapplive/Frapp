import { describe, expect, it } from "vitest";
import { TOAST_UNDO_WORD, toastSpokenLine } from "./component-words";

describe("what a screen reader hears when a toast appears", () => {
  it("is the line alone when the toast offers nothing", () => {
    expect(toastSpokenLine("Moved to Minutes")).toBe("Moved to Minutes");
    expect(toastSpokenLine("Deleted", "  ")).toBe("Deleted");
  });

  it("says the action is there, after the line", () => {
    expect(toastSpokenLine("Deleted", TOAST_UNDO_WORD)).toBe(
      "Deleted. Undo available.",
    );
  });

  it("adds no second full stop to a line that already ends its sentence", () => {
    expect(
      toastSpokenLine(
        "Couldn't load the preview. Check your connection.",
        "Try again",
      ),
    ).toBe(
      "Couldn't load the preview. Check your connection. Try again available.",
    );
    expect(toastSpokenLine("Send it again?", "Send")).toBe(
      "Send it again? Send available.",
    );
  });
});
