import { describe, expect, it } from "vitest";
import {
  LANDING_CTA_EVENT,
  LANDING_CTAS,
  LANDING_CTA_SURFACES,
  LANDING_WAITLIST_EVENT,
} from "./events";

describe("landing analytics event names", () => {
  it("uses kebab-case event names and closed allowlists", () => {
    expect(LANDING_CTA_EVENT).toBe("landing-cta-clicked");
    expect(LANDING_WAITLIST_EVENT).toBe("landing-waitlist-joined");
    expect(LANDING_CTAS).toEqual([
      "log-in",
      "join-waitlist",
      "add-chapter",
      "share-exec-board",
      "refer-chapter",
    ]);
    expect(LANDING_CTA_SURFACES).toEqual([
      "header",
      "hero",
      "cta-band",
      "footer",
      "page",
      "joined",
    ]);
  });

  it("keeps log-in as an id so the PostHog funnel survives the relabel", () => {
    // The link reads "Sign in". The id is the join key for every row already
    // captured, so it deliberately does not follow the copy.
    expect(LANDING_CTAS).toContain("log-in");
    expect(LANDING_CTAS).not.toContain("sign-in");
  });

  it("drops the sign-up and pricing ids the waitlist site no longer renders", () => {
    for (const gone of ["get-started", "join-chapter", "start-free-trial"]) {
      expect(LANDING_CTAS).not.toContain(gone);
    }
    expect(LANDING_CTA_SURFACES).not.toContain("pricing");
  });
});
