import { describe, expect, it } from "vitest";
import { AI_REPORT_REASONS } from "./ai-report";
import { ASK_FEEDBACK_REASONS, askFeedbackReportReason } from "./ask-feedback";

describe("the words", () => {
  it("starts Report this on a reason that list has", () => {
    for (const reason of [...ASK_FEEDBACK_REASONS, null, undefined, "newer"]) {
      expect(AI_REPORT_REASONS).toContain(askFeedbackReportReason(reason));
    }
    expect(askFeedbackReportReason("wrong")).toBe("wrong");
    expect(askFeedbackReportReason("too_long")).toBe("other");
  });
});
