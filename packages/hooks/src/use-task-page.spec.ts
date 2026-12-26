import { describe, expect, it } from "vitest";
import { toTaskRow } from "./task-page";
import {
  markDoneProblem,
  personLine,
  proofLinkShown,
  taskGivenBy,
  taskPageLabels,
  taskPageMeta,
  taskPagePerson,
  taskPageSteps,
  taskPersonMark,
  TASK_PAGE_WORDS,
} from "./use-task-page";

// Thursday, December 3, at noon, from local parts.
const NOW = new Date(2026, 11, 3, 12, 0);
const at = (offset: number, hour: number) =>
  new Date(2026, 11, 3 + offset, hour, 0).toISOString();

function row(extra: Record<string, unknown> = {}) {
  return toTaskRow({
    id: "t-1",
    title: "Wash the rags",
    status: "IN_PROGRESS",
    stored_status: "IN_PROGRESS",
    due_date: "2026-12-06",
    assignee_id: "jordan",
    created_by: "me",
    points_awarded: false,
    point_reward: null,
    proof_kind: "none",
    ...extra,
  })!;
}

const nameOf = (id: string) => ({ jordan: "Jordan Ellis" })[id] ?? id;

describe("a person's line on a task's page (R3Task)", () => {
  it("says a completion waiting on an officer", () => {
    expect(
      personLine(
        row({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: at(0, 0),
        }),
        NOW,
      ),
    ).toBe("Marked it done today at 12:00 AM");
  });

  it("says an ask for more time, with its reason", () => {
    expect(
      personLine(
        row({
          extension: {
            id: "x-1",
            status: "pending",
            reason: "Two exams this week",
            to_due_date: "2026-12-09",
            created_at: at(-1, 18),
          },
        }),
        NOW,
      ),
    ).toMatch(/^Asked for until .* · “Two exams this week”$/);
  });

  it("says a task sent back, with why", () => {
    expect(
      personLine(
        row({ sent_back_at: at(-2, 13), sent_back_reason: "Wrong room" }),
        NOW,
      ),
    ).toMatch(/^Sent back .* · “Wrong room”$/);
  });

  it("falls back on where the task stands", () => {
    expect(personLine(row(), NOW)).toBe("In progress");
  });
});

describe("a person's part as a symbol (#7897)", () => {
  it("marks a completion waiting on an officer, with when as the line", () => {
    expect(
      taskPersonMark(
        row({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: at(0, 0),
        }),
        NOW,
      ),
    ).toEqual({
      mark: { status: "waiting", word: "Marked it done" },
      line: "Today at 12:00 AM",
    });
  });

  it("marks a confirmed part done", () => {
    expect(
      taskPersonMark(
        row({
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: at(-1, 9),
          confirmed_at: at(0, 9),
          points_awarded: true,
        }),
        NOW,
      ).mark?.status,
    ).toBe("done");
  });

  it("marks an ask for more time, with until when and why", () => {
    const { mark, line } = taskPersonMark(
      row({
        extension: {
          id: "x-1",
          status: "pending",
          reason: "Two exams this week",
          to_due_date: "2026-12-09",
          created_at: at(-1, 18),
        },
      }),
      NOW,
    );
    expect(mark).toEqual({ status: "waiting", word: "Asked for more time" });
    expect(line).toMatch(/^Until .* · “Two exams this week”$/);
  });

  it("marks a part sent back, with why", () => {
    const { mark, line } = taskPersonMark(
      row({ sent_back_at: at(-2, 13), sent_back_reason: "Wrong room" }),
      NOW,
    );
    expect(mark?.word).toBe("Sent back");
    expect(line).toMatch(/“Wrong room”$/);
  });

  it("draws no symbol for a part not yet done, and says where it stands", () => {
    expect(taskPersonMark(row(), NOW)).toEqual({
      mark: null,
      line: "In progress",
    });
  });
});

describe("a person on a task's page", () => {
  it("waits on an officer's Confirm or Send back, both", () => {
    const person = taskPagePerson(
      row({
        status: "COMPLETED",
        stored_status: "COMPLETED",
        completed_at: at(0, 0),
        proof_kind: "photo",
        group_id: "g-1",
      }),
      { viewerId: "me", canManage: true, nameOf, now: NOW },
    )!;
    expect(person).toMatchObject({
      name: "Jordan Ellis",
      review: true,
      removable: true,
      isViewer: false,
    });
  });

  it("offers a member nothing to decide, and calls their own copy You", () => {
    const person = taskPagePerson(row({ assignee_id: "me" }), {
      viewerId: "me",
      canManage: false,
      nameOf,
      now: NOW,
    })!;
    expect(person).toMatchObject({
      name: TASK_PAGE_WORDS.you,
      review: false,
      extensionId: null,
      removable: false,
      nudge: false,
    });
  });

  it("lets an officer nudge someone's open part, and waits a day after a nudge (#8003)", () => {
    const open = taskPagePerson(row({ group_id: "g-1" }), {
      viewerId: "me",
      canManage: true,
      nameOf,
      now: NOW,
    })!;
    expect(open).toMatchObject({ nudge: true, nudgeWaits: false });
    const nudged = taskPagePerson(
      row({ group_id: "g-1", last_nudged_at: at(0, 0) }),
      { viewerId: "me", canManage: true, nameOf, now: NOW },
    )!;
    expect(nudged).toMatchObject({ nudge: true, nudgeWaits: true });
  });
});

describe("the head's quiet line", () => {
  it("says who gave it and to whom, never the viewer nor the giver twice", () => {
    expect(taskGivenBy(row(), "me", nameOf)).toBe(
      "Given by you to Jordan Ellis",
    );
    expect(taskGivenBy(row({ created_by: "tess" }), "jordan", nameOf)).toBe(
      "Given by tess",
    );
    expect(taskGivenBy(row({ created_by: "jordan" }), "me", nameOf)).toBe(
      "Given by Jordan Ellis",
    );
    expect(taskGivenBy(row({ created_by: null }), "me", nameOf)).toBeNull();
  });

  it("goes in the board's order, leaving out what nobody filled", () => {
    expect(
      taskPageMeta({
        meeting: "Cabinet Meeting",
        givenBy: TASK_PAGE_WORDS.givenByYou,
        group: null,
      }),
    ).toBe("From Cabinet Meeting · Given by you");
    expect(
      taskPageMeta({ meeting: null, givenBy: null, group: null }),
    ).toBeNull();
  });

  it("ends with how many times it was reminded, and says nothing at 0 (#8020)", () => {
    expect(
      taskPageMeta({
        meeting: null,
        givenBy: TASK_PAGE_WORDS.givenByYou,
        group: null,
        reminded: 2,
      }),
    ).toBe("Given by you · Reminded 2 times");
    expect(
      taskPageMeta({ meeting: null, givenBy: null, group: null, reminded: 1 }),
    ).toBe("Reminded 1 time");
    expect(
      taskPageMeta({ meeting: null, givenBy: null, group: null, reminded: 0 }),
    ).toBeNull();
  });
});

describe("what a task's note is printed with", () => {
  it("prints repeats, proof, points and a fixed deadline, in that order", () => {
    expect(
      taskPageLabels({
        series: {
          recurrence_rule:
            "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;TZID=America/New_York",
          next_due_date: "2026-12-21",
          ended: false,
        },
        due: "2026-12-14",
        proofKind: "photo",
        points: 5,
        fixedDeadline: true,
      }).map(({ word }) => word),
    ).toEqual([
      "Repeats every Monday",
      "Photo needed",
      "5 points",
      "Fixed deadline",
    ]);
  });

  it("leaves out an ended repeat, no proof, no points and a dayless deadline", () => {
    expect(
      taskPageLabels({
        series: {
          recurrence_rule:
            "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;TZID=America/New_York",
          next_due_date: "2026-12-21",
          ended: true,
        },
        due: null,
        proofKind: "none",
        points: 0,
        fixedDeadline: true,
      }),
    ).toEqual([]);
  });
});

describe("Mark done greyed until its proof is there", () => {
  const draft = { link: "", note: "", photoCount: 0 };
  it("waits for a link, then a photo", () => {
    expect(markDoneProblem({ proofKind: "link", sentBack: false }, draft)).toBe(
      "Link needed",
    );
    expect(
      markDoneProblem(
        { proofKind: "link", sentBack: false },
        { ...draft, link: "example.com/x" },
      ),
    ).toBeNull();
    expect(
      markDoneProblem({ proofKind: "photo", sentBack: false }, draft),
    ).toBe("Photo needed");
  });

  it("needs nothing on a task that asks for nothing", () => {
    expect(
      markDoneProblem({ proofKind: "none", sentBack: false }, draft),
    ).toBeNull();
  });
});

describe("a stored proof link", () => {
  it("opens one that works, by its domain", () => {
    expect(proofLinkShown("https://docs.google.com/x")).toEqual({
      text: "docs.google.com",
      opens: "https://docs.google.com/x",
    });
  });

  it("says one stored before the API checked them as its text, opening nothing", () => {
    expect(proofLinkShown("drive.google.com/x")).toEqual({
      text: "drive.google.com/x",
      opens: null,
    });
    expect(proofLinkShown(null)).toBeNull();
  });
});

describe("a task's steps on its page (#7914)", () => {
  const steps = [
    { id: "s1", title: "Buy cups", done_at: "2026-12-02T10:00:00.000Z" },
    { id: "s2", title: "Set up tables", done_at: null },
    { id: "s3", title: "Sweep", done_at: null },
  ];
  const given = row({ subtasks: steps });

  it("counts done of all, and lets the member it went to tick only", () => {
    expect(taskPageSteps(given, { mine: true, canManage: false })).toEqual({
      rows: [
        { id: "s1", title: "Buy cups", done: true },
        { id: "s2", title: "Set up tables", done: false },
        { id: "s3", title: "Sweep", done: false },
      ],
      canTick: true,
      canEdit: false,
      full: false,
    });
  });

  it("shows a chair someone else's steps, read only", () => {
    const view = taskPageSteps(given, { mine: false, canManage: false });
    expect(view?.canTick).toBe(false);
    expect(view?.canEdit).toBe(false);
  });

  it("lets an exec tick, add and remove, and offers the first step's row", () => {
    expect(
      taskPageSteps(given, { mine: false, canManage: true }),
    ).toMatchObject({ canTick: true, canEdit: true });
    expect(
      taskPageSteps(row(), { mine: false, canManage: true }),
    ).toMatchObject({ rows: [], canEdit: true });
    expect(taskPageSteps(row(), { mine: true, canManage: false })).toBeNull();
  });

  it("fixes them once points are given, and stops adding at the limit", () => {
    const paid = row({ subtasks: steps, points_awarded: true });
    expect(taskPageSteps(paid, { mine: true, canManage: true })).toMatchObject({
      canTick: false,
      canEdit: false,
    });
    const twenty = row({
      subtasks: Array.from({ length: 20 }, (_, i) => ({
        id: `s${i}`,
        title: `Step ${i}`,
        done_at: null,
      })),
    });
    expect(taskPageSteps(twenty, { mine: false, canManage: true })?.full).toBe(
      true,
    );
  });
});
