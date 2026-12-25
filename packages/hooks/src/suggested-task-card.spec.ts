import { describe, expect, it } from "vitest";
import {
  suggestedTaskFormWho,
  suggestedTaskAccept,
  suggestedTaskGuess,
  suggestedTaskValues,
  suggestedTaskWhoLabel,
  suggestedTaskWhoOf,
  suggestionEditsFromForm,
} from "./suggested-task-card";
import type { WaitingTaskSuggestion } from "./use-ai-suggestions";

/**
 * The new look's suggested-task card (3B7, #7289): it names everyone the
 * minutes named (#6631), and accepting as shown sends no who-field.
 */
const JAKE = "11111111-1111-4111-8111-111111111111";
const SAM = "22222222-2222-4222-8222-222222222222";
const MEMBERS = [
  { user_id: JAKE, display_name: "Jake Moreno" },
  { user_id: SAM, display_name: "Sam Whitlock" },
];
const NAMES: Record<string, string> = {
  [JAKE]: "Jake Moreno",
  [SAM]: "Sam Whitlock",
};
const nameOf = (id: string) => NAMES[id] ?? "Unknown";
const NOW = new Date("2026-11-30T12:00:00");
const START = "2026-11-29T23:48:00.000Z";

function suggestion(
  task: Partial<WaitingTaskSuggestion["task"]>,
  quote: string | null = null,
): WaitingTaskSuggestion {
  return {
    id: "s1",
    kind: "task",
    status: "pending",
    source: { type: "meeting", id: "m1" },
    batch_id: "b1",
    task: {
      title: "Book the bus",
      description: null,
      ...task,
    } as WaitingTaskSuggestion["task"],
    points: null,
    new_event: null,
    quote,
    edited: false,
    result_id: null,
    created_at: START,
    expires_at: START,
  } as WaitingTaskSuggestion;
}

describe("who the card names", () => {
  it("reads several members and everyone invited from the suggestion", () => {
    expect(
      suggestedTaskWhoOf(suggestion({ assignee_ids: [JAKE, SAM] }).task),
    ).toEqual({
      kind: "people",
      userIds: [JAKE, SAM],
    });
    expect(
      suggestedTaskWhoOf(suggestion({ meeting_invited: true }).task),
    ).toEqual({
      kind: "invited",
    });
    expect(suggestedTaskWhoOf(suggestion({ assignee_id: JAKE }).task)).toEqual({
      kind: "people",
      userIds: [JAKE],
    });
    expect(suggestedTaskWhoOf(suggestion({}).task)).toBeNull();
  });

  it("words several names and Everyone invited", () => {
    expect(
      suggestedTaskWhoLabel({ kind: "people", userIds: [JAKE, SAM] }, nameOf),
    ).toBe("Jake Moreno and Sam Whitlock");
    expect(suggestedTaskWhoLabel({ kind: "invited" }, nameOf)).toBe(
      "Everyone invited",
    );
    expect(suggestedTaskWhoLabel(null, nameOf)).toBeNull();
  });

  it("guesses the doer only where the minutes named nobody", () => {
    const named = suggestion({ meeting_invited: true }, "Jake to book the bus");
    expect(suggestedTaskGuess(named, MEMBERS, START, NOW).userId).toBeNull();
    const nobody = suggestion({}, "Jake to book the bus");
    expect(suggestedTaskGuess(nobody, MEMBERS, START, NOW)).toEqual({
      userId: JAKE,
      due: "2026-12-06",
    });
    const values = suggestedTaskValues(nobody, undefined, {
      userId: JAKE,
      due: "2026-12-06",
    });
    expect(values).toMatchObject({ whoGuessed: true, dueGuessed: true });
  });
});

describe("Create task", () => {
  const noGuess = { userId: null, due: null };

  it("sends no who-field for everyone invited, or several members, accepted as shown", () => {
    expect(
      suggestedTaskAccept(
        suggestion({ meeting_invited: true, due_date: "2026-12-03" }),
        undefined,
        noGuess,
      ),
    ).toEqual({});
    expect(
      suggestedTaskAccept(
        suggestion({ assignee_ids: [JAKE, SAM] }),
        undefined,
        noGuess,
      ),
    ).toEqual({});
  });

  it("replaces the minutes' who with a pick on the card", () => {
    const sent = suggestedTaskAccept(
      suggestion({ meeting_invited: true }),
      { who: [SAM] },
      noGuess,
    );
    expect(sent?.task).toMatchObject({
      assignee_id: SAM,
      assignee_ids: null,
      audience: null,
    });
    const several = suggestedTaskAccept(
      suggestion({ assignee_id: JAKE }),
      { who: [JAKE, SAM] },
      noGuess,
    );
    expect(several?.task).toMatchObject({
      assignee_ids: [JAKE, SAM],
      audience: null,
    });
  });

  it("sends a role, tier or class picked on the card as a copy each (2026-12-17)", () => {
    const sent = suggestedTaskAccept(
      suggestion({ assignee_ids: [JAKE, SAM] }),
      { who: { kind: "tier", id: "t-exec" } },
      noGuess,
    );
    expect(sent?.task).toMatchObject({
      assignee_id: null,
      assignee_ids: null,
      audience: "everyone",
      audience_tier_id: "t-exec",
    });
    expect(
      suggestedTaskValues(
        suggestion({}),
        { who: { kind: "role", id: "r-rush" } },
        noGuess,
      ).who,
    ).toEqual({ kind: "set", set: { kind: "role", id: "r-rush" } });
  });

  it("sends Frapp's guess as the card showed it, and says it was a guess", () => {
    const guess = { userId: JAKE, due: "2026-12-06" };
    expect(suggestedTaskAccept(suggestion({}), undefined, guess)).toEqual({
      task: expect.objectContaining({
        assignee_id: JAKE,
        due_date: "2026-12-06",
        due_at: null,
      }),
      guessed: { assignee_id: JAKE, due_date: "2026-12-06" },
    });
  });

  it("asks for who before it can be made", () => {
    expect(suggestedTaskAccept(suggestion({}), undefined, noGuess)).toBeNull();
    expect(
      suggestedTaskAccept(
        suggestion({ assignee_id: JAKE }),
        { who: [] },
        noGuess,
      ),
    ).toBeNull();
  });

  it("sends a day picked on the card", () => {
    expect(
      suggestedTaskAccept(
        suggestion({ assignee_id: JAKE }),
        { due: "2026-12-10" },
        noGuess,
      ),
    ).toEqual({ task: { due_date: "2026-12-10", due_at: null } });
  });
});

describe("Change before creating", () => {
  const body = { title: "Submit your housing form" };

  it("sends no who-field while the form keeps Everyone invited (#7533)", () => {
    const edits = suggestionEditsFromForm(body, {
      assigneeIds: [],
      audience: "invited",
    });
    expect(edits).toEqual({
      title: "Submit your housing form",
      description: null,
      due_date: null,
      due_at: null,
      point_reward: null,
      proof_kind: null,
      recurrence_rule: null,
    });
    for (const key of ["assignee_id", "assignee_ids", "audience"]) {
      expect(edits).not.toHaveProperty(key);
    }
  });

  it("sends a set the form holds in place of people", () => {
    expect(
      suggestionEditsFromForm(body, {
        assigneeIds: [],
        audience: { kind: "role", id: "r-rush" },
      }),
    ).toMatchObject({
      assignee_id: null,
      assignee_ids: null,
      audience: "everyone",
      audience_role_id: "r-rush",
    });
  });

  it("sends the people the form holds once someone is picked", () => {
    expect(
      suggestionEditsFromForm(body, { assigneeIds: [SAM], audience: null }),
    ).toMatchObject({ assignee_id: SAM, assignee_ids: null, audience: null });
  });
});

describe("suggestedTaskFormWho", () => {
  it("opens the form with the card's people, Everyone invited or set", () => {
    expect(suggestedTaskFormWho(null)).toEqual({
      assigneeIds: [],
      audience: null,
    });
    expect(suggestedTaskFormWho({ kind: "people", userIds: ["u1"] })).toEqual({
      assigneeIds: ["u1"],
      audience: null,
    });
    expect(suggestedTaskFormWho({ kind: "invited" })).toEqual({
      assigneeIds: [],
      audience: "invited",
    });
    expect(
      suggestedTaskFormWho({ kind: "set", set: { kind: "role", id: "r1" } }),
    ).toEqual({ assigneeIds: [], audience: { kind: "role", id: "r1" } });
  });
});
