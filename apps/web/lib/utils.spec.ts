import sharedConfig from "@repo/theme/tailwind";
import { describe, expect, it } from "vitest";

import { cn } from "./utils";

/**
 * #2842: tailwind-merge filed every Signet type key under text colour, so a
 * key and a colour in one `cn()` call dropped whichever came first.
 */
describe("cn with the Signet type scale", () => {
  const presetKeys = Object.keys(sharedConfig.theme?.extend?.fontSize ?? {});

  it("registers every type key the shared preset binds", () => {
    // `cn` reads its list from the §7 roles in `signet.ts`; the preset is
    // what actually emits the utilities. A key added to one and not the
    // other is a utility `cn` would silently mis-merge.
    expect(presetKeys.length).toBeGreaterThan(0);
    for (const key of presetKeys) {
      expect(cn("text-muted-foreground", `text-${key}`)).toBe(
        `text-muted-foreground text-${key}`,
      );
      expect(cn(`text-${key}`, "text-primary")).toBe(
        `text-${key} text-primary`,
      );
    }
  });

  it("lets a later size replace an earlier one, as with any size", () => {
    expect(cn("text-sm text-muted-foreground", "text-caption")).toBe(
      "text-muted-foreground text-caption",
    );
    expect(cn("text-caption", "text-[11px]")).toBe("text-[11px]");
  });

  it("keeps the crest's code label at caption size beside its tone", () => {
    expect(
      cn(
        "font-mono text-caption font-semibold tracking-[0.1em]",
        "text-primary",
      ),
    ).toContain("text-caption");
  });
});

/**
 * #6115: the control steps are names too, so `cn` registers them, or a
 * caller's `h-control-row` would sit beside Button's `h-control-small`.
 */
describe("cn with the control size scale", () => {
  const presetSteps = Object.keys(sharedConfig.theme?.extend?.height ?? {});

  it("registers every control step the shared preset binds", () => {
    expect(presetSteps.length).toBeGreaterThan(0);
    for (const step of presetSteps) {
      expect(cn("h-9", `h-${step}`)).toBe(`h-${step}`);
      expect(cn("min-h-8", `min-h-${step}`)).toBe(`min-h-${step}`);
      expect(cn("w-9", `w-${step}`)).toBe(`w-${step}`);
      expect(cn("h-9 w-9", `size-${step}`)).toBe(`size-${step}`);
    }
  });

  it("lets a caller's step replace a component's", () => {
    expect(
      cn("h-control-small px-3 pointer-coarse:h-11", "h-control-row"),
    ).toBe("px-3 pointer-coarse:h-11 h-control-row");
  });
});
