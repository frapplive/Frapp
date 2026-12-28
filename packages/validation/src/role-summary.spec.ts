import { describe, expect, it } from "vitest";
import { peopleCountLabel } from "./role-summary";

describe("peopleCountLabel", () => {
  it("counts people", () => {
    expect(peopleCountLabel(0)).toBe("No one");
    expect(peopleCountLabel(1)).toBe("1 person");
    expect(peopleCountLabel(4)).toBe("4 people");
  });
});
