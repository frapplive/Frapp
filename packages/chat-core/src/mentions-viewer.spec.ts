import { describe, expect, test } from "vitest";
import { mentionsViewer } from "./mentions-viewer";

describe("mentionsViewer", () => {
  test("is true when the server listed the viewer", () => {
    expect(
      mentionsViewer({ mentions: ["v", "w"], is_deleted: false }, "v"),
    ).toBe(true);
  });
  test("is false for another member, no viewer, or a deleted message", () => {
    expect(mentionsViewer({ mentions: ["w"], is_deleted: false }, "v")).toBe(
      false,
    );
    expect(mentionsViewer({ mentions: ["v"], is_deleted: false }, null)).toBe(
      false,
    );
    expect(mentionsViewer({ mentions: ["v"], is_deleted: true }, "v")).toBe(
      false,
    );
  });
});
