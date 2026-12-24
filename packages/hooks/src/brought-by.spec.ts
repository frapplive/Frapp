import { afterEach, describe, expect, it, vi } from "vitest";
import { broughtBy, forgetBroughtBy } from "./brought-by";

describe("broughtBy", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the chapter whose link was opened, and forgets it", () => {
    const page = { cookie: "a=1; frapp_brought_by=alpha-at-state" };
    vi.stubGlobal("document", page);
    expect(broughtBy()).toBe("alpha-at-state");
    forgetBroughtBy();
    expect(page.cookie).toBe("frapp_brought_by=; Path=/; Max-Age=0");
  });

  it("is nobody without one, for one no chapter could have, and on the phone", () => {
    vi.stubGlobal("document", { cookie: "a=1" });
    expect(broughtBy()).toBeNull();
    vi.stubGlobal("document", { cookie: "frapp_brought_by=%3Cscript%3E" });
    expect(broughtBy()).toBeNull();
    vi.stubGlobal("document", undefined);
    expect(broughtBy()).toBeNull();
  });
});
