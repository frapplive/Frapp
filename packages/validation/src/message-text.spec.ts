import { describe, expect, it } from "vitest";
import { extractMentionTokens } from "./mentions";
import { withoutObjectReplacement, withoutTitleMarkers } from "./message-text";

describe("withoutObjectReplacement", () => {
  it("turns every object replacement character into a space", () => {
    expect(withoutObjectReplacement("take a look ￼")).toBe("take a look  ");
    expect(withoutObjectReplacement("a￼b￼c")).toBe("a b c");
  });

  it("keeps a mention written right after one", () => {
    expect(extractMentionTokens(withoutObjectReplacement("hi￼@Alice"))).toEqual(
      ["Alice"],
    );
  });

  it("leaves other text, emoji included, as it was", () => {
    const text = "see you at 8 👍🏽 — @Winston Hewitt";
    expect(withoutObjectReplacement(text)).toBe(text);
  });

  it("leaves text that was only the placeholder blank", () => {
    expect(withoutObjectReplacement("￼").trim()).toBe("");
  });
});

describe("withoutTitleMarkers", () => {
  it("takes the #s off each title line, at every level", () => {
    expect(withoutTitleMarkers("# Rush week\nhi\n## Dues\n#### Small")).toBe(
      "Rush week\nhi\nDues\nSmall",
    );
  });

  it("takes a closing run of #s and up to three spaces of indent", () => {
    expect(withoutTitleMarkers("   # Rush week ##")).toBe("Rush week");
    expect(withoutTitleMarkers("# C#")).toBe("C#");
  });

  it("leaves a # that CommonMark doesn't read as a heading", () => {
    for (const text of [
      "#general",
      "#1",
      "\\# escaped",
      "    # code",
      "####### seven",
    ]) {
      expect(withoutTitleMarkers(text)).toBe(text);
    }
  });

  it("leaves a fenced code block as typed", () => {
    const text = "```\n# comment\n```\n# Title\n~~~\n# also code\n~~~";
    expect(withoutTitleMarkers(text)).toBe(
      "```\n# comment\n```\nTitle\n~~~\n# also code\n~~~",
    );
  });

  it("empties a lone #, which draws nothing", () => {
    expect(withoutTitleMarkers("#")).toBe("");
  });
});

describe("withoutTitleMarkers on hostile and \\r bodies", () => {
  it("stays linear on a # and a long run of blanks (a regex here backtracked for seconds)", () => {
    for (const tail of ["\r", "\u2028", "x"]) {
      const body = "#" + " ".repeat(9_000) + tail;
      const started = performance.now();
      withoutTitleMarkers(body);
      expect(performance.now() - started).toBeLessThan(100);
    }
  });

  it("reads \\r and \\r\\n as line ends, keeping them", () => {
    expect(withoutTitleMarkers("# A\r\nb\r## C")).toBe("A\r\nb\rC");
  });
});
