import { describe, expect, it } from "vitest";

import { face } from "./pages.js";
import { account, person } from "./who.js";

/** The one who-chip every page draws (#6876). Every name here is made up. */

describe("who-chip", () => {
  it("draws a person as a circle and escapes the name", () => {
    expect(person("a<b")).toBe(`<span class="who">${face("a<b")}<span class="el">a&lt;b</span></span>`);
  });

  it("draws an account as a rounded square, with the caller's extra class", () => {
    expect(account("Burner Account", " x-on")).toBe(`<span class="who x-on">${face("Burner Account", true, true)}<span class="el">Burner Account</span></span>`);
  });
});
