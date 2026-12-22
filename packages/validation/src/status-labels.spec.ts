import { describe, expect, it } from "vitest";
import { STATUS_LABELS } from "./status-labels";

describe("status labels", () => {
  it("never renders a token", () => {
    for (const vocabulary of Object.values(STATUS_LABELS)) {
      for (const label of Object.values(vocabulary)) {
        expect(label).not.toMatch(/[A-Z]{2,}|_/);
        expect(label).toMatch(/^[A-Z][a-z]/);
      }
    }
  });
});
