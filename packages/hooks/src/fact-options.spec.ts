import { describe, expect, it } from "vitest";
import { factKey, factOptions } from "./fact-options";

describe("factOptions", () => {
  it("folds spellings of one place into one option under the most used", () => {
    expect(
      factOptions(["Austin", "austin ", "St. Louis", "St Louis", "Austin"]),
    ).toEqual([
      { value: "austin", label: "Austin" },
      { value: "st louis", label: "St. Louis" },
    ]);
  });

  it("skips blank and missing values, and sorts by label", () => {
    expect(
      factOptions(["Globex", "", null, undefined, "  ", "acme"]).map(
        (option) => option.label,
      ),
    ).toEqual(["acme", "Globex"]);
    expect(factKey("--")).toBeNull();
  });
});
