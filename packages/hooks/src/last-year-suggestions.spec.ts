import { describe, expect, it } from "vitest";
import {
  isLastYearSuggestion,
  lastYearTaskSeed,
} from "./last-year-suggestions";
import type { AiSuggestion } from "./use-ai-suggestions";

const task = (fields: Record<string, unknown>) =>
  ({
    id: "s1",
    kind: "task",
    status: "pending",
    source: { type: "task", id: "t-2025" },
    task: {
      title: "Book the formal venue",
      description: "Same hall as last year",
      last_year_on: "2025-12-10",
      due_date: "2026-12-20",
      assignee_id: "tess",
      ...fields,
    },
  }) as unknown as AiSuggestion;

describe("last year's suggestions (#7811)", () => {
  it("tells last year's from the minutes'", () => {
    expect(isLastYearSuggestion(task({}))).toBe(true);
    expect(isLastYearSuggestion(task({ last_year_on: null }))).toBe(false);
    expect(
      isLastYearSuggestion({
        id: "e",
        kind: "event",
        event: { name: "Formal" },
      } as unknown as AiSuggestion),
    ).toBe(true);
  });

  it("opens New task on a task from last year, who and when as it had them", () => {
    expect(lastYearTaskSeed(task({}))).toMatchObject({
      suggestionId: "s1",
      title: "Book the formal venue",
      description: "Same hall as last year",
      due: "2026-12-20",
      audience: null,
    });
  });
});
