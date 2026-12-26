import { describe, expect, it } from "vitest";
import {
  LANDING_CTA_EVENT,
  LANDING_CTAS,
  LANDING_CTA_SURFACES,
  LANDING_SHARE_EVENT,
  LANDING_SHARE_RESULTS,
} from "./events";

describe("landing analytics event names", () => {
  it("uses kebab-case event names and closed allowlists", () => {
    expect(LANDING_CTA_EVENT).toBe("landing-cta-clicked");
    expect(LANDING_SHARE_EVENT).toBe("landing-share-ended");
    expect(LANDING_CTAS).toEqual([
      "go-home",
      "back-to-top",
      "log-in",
      "start-chapter",
      "start-council",
      "see-pricing",
      "see-councils",
      "see-compare",
      "open-features",
      "open-menu",
      "ask-formal",
      "ask-buses",
      "ask-bylaws",
      "mark-attendance",
      "set-people",
      "pick-shared",
      "pick-list",
      "look-in-window",
      "make-event",
      "check-draft",
      "vote-poll",
      "claim-task",
      "take-photo",
      "give-time",
      "open-drawer",
      "post-minutes",
      "open-link",
      "ask-question",
      "see-source",
      "post-answer",
      "create-event",
      "change-asker",
      "suggest",
      "upvote-suggestion",
      "send-feedback",
      "email-us",
      "share-exec-board",
      "share-treasurer",
      "share-council",
      "refer-chapter",
    ]);
    expect(LANDING_CTA_SURFACES).toEqual([
      "header",
      "hero",
      "library",
      "front-hall",
      "scene",
      "cta-band",
      "footer",
      "page",
    ]);
    expect(LANDING_SHARE_RESULTS).toEqual([
      "shared",
      "copied",
      "closed",
      "failed",
    ]);
  });

  it("keeps log-in as an id so the PostHog funnel survives the relabel", () => {
    // The link reads "Sign in". The id is the join key for every row already
    // captured, so it deliberately does not follow the copy.
    expect(LANDING_CTAS).toContain("log-in");
    expect(LANDING_CTAS).not.toContain("sign-in");
  });

  it("drops the waitlist's ids, which no page renders any more (#8871)", () => {
    for (const gone of ["join-waitlist", "add-chapter"]) {
      expect(LANDING_CTAS).not.toContain(gone);
    }
    expect(LANDING_CTA_SURFACES).not.toContain("joined");
  });
});
