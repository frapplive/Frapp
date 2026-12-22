import { describe, expect, it, vi } from "vitest";
import { OPS_NUDGE_MODULES } from "./ops-nudges";

// These pin the nudge rule itself, so the beta list is emptied: `dues` leads
// the priority order and would otherwise never be offered while it is beta-off.
// What a beta-off module does to the nudge is `beta-off-modules.spec.ts`'s.
vi.mock("./beta-off-modules", () => ({
  BETA_OFF_MODULES: [],
  isBetaOffModule: () => false,
}));

describe("OPS_NUDGE_MODULES", () => {
  // Pinned as an ordered list, not a set. `spec/product/modules.md` § "Ops-setup
  // nudges" states the priority as **Dues > Events > Tasks > Points** and
  // `selectOpsNudge` reads this array top-down, so a reorder here silently
  // changes documented behaviour with nothing else to catch it.
  it("is exactly the four spec'd modules, in the spec'd priority order", () => {
    expect(OPS_NUDGE_MODULES.map((m) => m.key)).toEqual([
      "dues",
      "events",
      "tasks",
      "points",
    ]);
  });

  // The nudge copy is the one place a module's *pitch* is written. The trial
  // language suggested in #492's context block was deliberately not adopted:
  // the 14-day trial is chapter-level and once-per-chapter (opened at Stripe
  // checkout, `spec/behavior/billing.md`), not per-module — per-module trial
  // state is #485 and unbuilt — so a "14-day trial" nudge would be false for
  // any chapter that has already held a subscription. This asserts the absence
  // so a later well-meaning copy edit has to read that reasoning first.
  it("promises no trial in any nudge copy", () => {
    for (const module of OPS_NUDGE_MODULES) {
      expect(`${module.headline} ${module.description}`).not.toMatch(/trial/i);
    }
  });

  it("names Frapp, not Signet, in nudge headlines", () => {
    for (const module of OPS_NUDGE_MODULES) {
      expect(`${module.headline} ${module.description}`).not.toMatch(
        /\bSignet\b/i,
      );
    }
    expect(
      OPS_NUDGE_MODULES.find((module) => module.key === "dues")?.headline,
    ).toBe("Collect dues in Frapp");
    expect(
      OPS_NUDGE_MODULES.find((module) => module.key === "events")?.headline,
    ).toBe("Run your calendar in Frapp");
  });

  it("gives every module non-empty copy", () => {
    for (const module of OPS_NUDGE_MODULES) {
      expect(module.headline.length).toBeGreaterThan(0);
      expect(module.description.length).toBeGreaterThan(0);
    }
  });

  // The module's display name is `MODULE_CATALOG`'s, resolved at the render
  // site through `getModuleCatalogEntry`. A `label` here would be a second copy
  // that drifts the moment the catalog is relabelled, leaving the nudge saying
  // "Enable Dues" while every other surface said something else. This package
  // cannot import `@repo/org-archetypes` (ESM-only dist — see the module
  // docblock), so `apps/web/components/chat/ops-setup-nudge.spec.tsx` carries
  // the cross-check that every key here resolves to a real catalog entry.
  it("carries no label of its own", () => {
    for (const module of OPS_NUDGE_MODULES) {
      expect(module).not.toHaveProperty("label");
    }
  });
});
