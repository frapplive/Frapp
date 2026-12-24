import { describe, it, expect } from "vitest";
import { formatDay } from "@repo/formatting";
import {
  CHAT_REPORT_TABS,
  chatReportActionLabel,
  chatReportCopy,
  messageExcerpt,
  reportAge,
  reportedMessageSubject,
} from "./chat-report-copy";

const NOW = Date.parse("2026-09-22T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const MINUTE = 60_000;

describe("reportAge", () => {
  it("reads the first minute as just now", () => {
    expect(reportAge(ago(59_000), NOW)).toBe("just now");
  });

  it("reads a clock skewed into the future as just now, never as 'in 2 minutes'", () => {
    expect(reportAge(ago(-2 * MINUTE), NOW)).toBe("just now");
  });

  it("counts minutes, hours and days", () => {
    expect(reportAge(ago(5 * MINUTE), NOW)).toBe("5 minutes ago");
    expect(reportAge(ago(3 * 60 * MINUTE), NOW)).toBe("3 hours ago");
    expect(reportAge(ago(24 * 60 * MINUTE), NOW)).toBe("yesterday");
    expect(reportAge(ago(4 * 24 * 60 * MINUTE), NOW)).toBe("4 days ago");
  });

  it("falls back to a date past thirty days", () => {
    const old = ago(45 * 24 * 60 * MINUTE);
    expect(reportAge(old, NOW)).toBe(formatDay(old));
  });

  it("renders nothing for an unparseable timestamp rather than 'NaN minutes ago'", () => {
    expect(reportAge("not a date", NOW)).toBe("");
  });
});

describe("CHAT_REPORT_TABS", () => {
  it("covers every report status exactly once, open first", () => {
    expect(CHAT_REPORT_TABS.map((tab) => tab.status)).toEqual([
      "open",
      "reviewed",
      "actioned",
      "dismissed",
    ]);
  });
});

describe("messageExcerpt", () => {
  it("keeps a short message whole, with whitespace collapsed", () => {
    expect(messageExcerpt("  go\n\naway  ")).toBe("go away");
  });

  it("cuts a long message at forty characters with an ellipsis", () => {
    const excerpt = messageExcerpt(
      "You should quit the chapter, nobody wants you here at all",
    );
    expect(excerpt).toBe("You should quit the chapter, nobody wan…");
    expect(excerpt!.length).toBeLessThanOrEqual(40);
  });

  it("never cuts an emoji in half", () => {
    // 38 ASCII characters, then an emoji straddling the cut: a surrogate pair,
    // a two-code-point flag, and a ZWJ family.
    for (const emoji of ["😀", "🇺🇸", "👨‍👩‍👧"]) {
      expect(
        messageExcerpt(`${"a".repeat(38)}${emoji} and more after it`),
      ).toBe(`${"a".repeat(38)}${emoji}…`);
    }
  });

  it("is null for a message with no text", () => {
    expect(messageExcerpt(null)).toBeNull();
    expect(messageExcerpt("   ")).toBeNull();
  });
});

describe("row accessible names", () => {
  it("starts with the visible label and names the message and the reason", () => {
    const subject = reportedMessageSubject("Harper Lane", "go away");
    expect(chatReportActionLabel.dismissed(subject, "Harassment")).toBe(
      "Dismiss report on message from Harper Lane, “go away” (Harassment)",
    );
    expect(chatReportActionLabel.remove(subject, "Harassment")).toBe(
      "Remove message from Harper Lane, “go away” (Harassment)",
    );
    expect(chatReportActionLabel.reviewed(subject, "Harassment")).toMatch(
      /^Mark reviewed/,
    );
    expect(chatReportActionLabel.actioned(subject, "Harassment")).toMatch(
      /^Mark actioned/,
    );
  });

  it("says the message had no text, rather than naming the author alone", () => {
    expect(reportedMessageSubject("old_handle", null)).toBe(
      "message from old_handle with no text",
    );
  });
});

describe("the removal confirmation", () => {
  it("names the author and quotes the message", () => {
    expect(chatReportCopy.removeConfirm.title("Harper Lane")).toBe(
      "Remove the message from Harper Lane?",
    );
    expect(chatReportCopy.removeConfirm.description("go away")).toMatch(
      /^It reads “go away”\. This removes the message for everyone/,
    );
  });

  it("drops the quote when there is no text to quote", () => {
    expect(chatReportCopy.removeConfirm.description(null)).toMatch(
      /^This removes the message for everyone/,
    );
  });

  it("says it can't be undone", () => {
    for (const content of ["go away", null]) {
      expect(chatReportCopy.removeConfirm.description(content)).toMatch(
        /This can't be undone\.$/,
      );
    }
  });
});
