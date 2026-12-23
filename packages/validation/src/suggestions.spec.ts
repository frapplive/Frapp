import { describe, expect, it } from "vitest";
import {
  EMPTY_SUGGESTION_DRAFT,
  SUGGESTION_DETAILS_MAX,
  SUGGESTION_TITLE_MAX,
  SUGGESTION_WORDS,
  suggestionDraftChanged,
  suggestionDraftProblem,
  suggestionFromDraft,
  suggestionIssueUrl,
  suggestionPath,
} from "./suggestions";

describe("the suggestion form", () => {
  it("needs a suggestion, within its limits", () => {
    const problem = (title: string, details = "") =>
      suggestionDraftProblem({ title, details });
    expect(problem("  \n ")).toBe(SUGGESTION_WORDS.titleNeeded);
    expect(problem("a".repeat(SUGGESTION_TITLE_MAX))).toBeNull();
    expect(problem("a".repeat(SUGGESTION_TITLE_MAX + 1))).toBe(
      SUGGESTION_WORDS.titleLong,
    );
    expect(
      problem("Pin messages", "a".repeat(SUGGESTION_DETAILS_MAX + 1)),
    ).toBe(SUGGESTION_WORDS.detailsLong);
  });

  it("sends one line and no empty details", () => {
    expect(
      suggestionFromDraft({ title: " Pin\n messages ", details: "  " }),
    ).toEqual({ title: "Pin messages", details: null });
  });

  it("asks before losing words, not before losing spaces", () => {
    expect(suggestionDraftChanged({ title: "  ", details: "" })).toBe(false);
    expect(suggestionDraftChanged({ title: "Pin", details: "" })).toBe(true);
    const saved = { title: "Pin", details: "x" };
    expect(suggestionDraftChanged({ ...saved }, saved)).toBe(false);
    expect(suggestionDraftChanged(EMPTY_SUGGESTION_DRAFT, saved)).toBe(true);
  });
});

describe("links", () => {
  it("puts only a link to the suggestion on GitHub, never its words", () => {
    const url = new URL(suggestionIssueUrl("https://app.example.com", "abc"));
    expect(url.host).toBe("github.com");
    expect([...url.searchParams.keys()]).toEqual(["body"]);
    expect(url.searchParams.get("body")).toBe(
      `From a suggestion: https://app.example.com${suggestionPath("abc")}`,
    );
  });
});
