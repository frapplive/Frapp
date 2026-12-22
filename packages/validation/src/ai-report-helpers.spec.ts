import { describe, expect, it } from "vitest";
import {
  AI_REPORT_COPY,
  aiReportFailureLine,
  aiReportKeepsText,
} from "./ai-report";

/**
 * What every "Report this" says before Send and after a failure: one rule,
 * read by web's and the phone's sheets in both trees.
 */
describe("aiReportKeepsText", () => {
  it("waits while the server hasn't said, then keeps an answer's text only with its receipt", () => {
    expect(aiReportKeepsText({ isError: false }, "ask_answer", "r")).toBeNull();
    const keeps = { data: { keeps_text: true }, isError: false };
    expect(aiReportKeepsText(keeps, "ask_answer", "r")).toBe(true);
    expect(aiReportKeepsText(keeps, "ask_answer", null)).toBe(false);
    expect(aiReportKeepsText(keeps, "ai_suggestion", null)).toBe(true);
    expect(
      aiReportKeepsText(
        { data: { keeps_text: false }, isError: false },
        "ai_suggestion",
        null,
      ),
    ).toBe(false);
  });

  it("says the most a report could keep when the server's answer can't be read", () => {
    expect(aiReportKeepsText({ isError: true }, "ask_answer", "r")).toBe(true);
    expect(
      aiReportKeepsText({ data: null, isError: false }, "ai_suggestion", null),
    ).toBe(true);
  });
});

describe("aiReportFailureLine", () => {
  it("names each refusal, in a summary's own words for a summary", () => {
    expect(aiReportFailureLine("ai.report.too_old", "ask_answer")).toBe(
      AI_REPORT_COPY.too_old,
    );
    expect(aiReportFailureLine("ai.report.too_old", "chat_summary")).toBe(
      AI_REPORT_COPY.summary_too_old,
    );
    expect(
      aiReportFailureLine("ai.report.receipt_invalid", "chat_summary"),
    ).toBe(AI_REPORT_COPY.summary_receipt_invalid);
    expect(aiReportFailureLine("ai.report.not_found", "ask_answer")).toBe(
      AI_REPORT_COPY.gone,
    );
    // No words of its own: the caller says why instead.
    expect(aiReportFailureLine(null, "ask_answer")).toBeNull();
  });
});
