import { describe, expect, it } from "vitest";
import { typedCode } from "./typed-code";

describe("typedCode", () => {
  it("takes the digits out of whatever came in, and no more than fit", () => {
    expect(typedCode("4", "", 6)).toBe("4");
    expect(typedCode("48", "482", 6)).toBe("48");
    expect(typedCode("Your code: 482 913 7", "", 6)).toBe("482913");
  });

  it("lets a pasted code take the place of digits already there", () => {
    expect(typedCode("4Your code is 222222", "4", 6)).toBe("222222");
    // The last one is still there after a dropped connection.
    expect(typedCode("482913222222", "482913", 6)).toBe("222222");
    // Pasted over a selection instead of after it.
    expect(typedCode("222222", "22", 6)).toBe("222222");
  });

  it("says nothing new came in, unless the whole code came again", () => {
    expect(typedCode("no digits", "", 6)).toBeNull();
    expect(typedCode("4829137", "482913", 6)).toBeNull();
    expect(typedCode("482913482913", "482913", 6)).toBe("482913");
  });
});
