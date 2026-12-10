import { describe, expect, it } from "vitest";
import { classMemberCounts } from "./pledge-class-roster";

describe("classMemberCounts (#6029)", () => {
  it("counts each class's members, skipping members in no class", () => {
    const counts = classMemberCounts([
      { pledge_class_id: "alpha" },
      { pledge_class_id: "alpha" },
      { pledge_class_id: "beta" },
      { pledge_class_id: null },
      {},
    ]);
    expect(counts.get("alpha")).toBe(2);
    expect(counts.get("beta")).toBe(1);
    expect(counts.has("gamma")).toBe(false);
  });
});
