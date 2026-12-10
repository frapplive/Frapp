import { describe, expect, it } from "vitest";
import { ACT_COPY } from "@repo/validation";
import { buildWhoDirectory } from "./task-who-picker";
import type { AiSuggestion } from "./use-ai-suggestions";
import {
  askCardEditedTask,
  askCardGone,
  askCardHeadline,
  askCardNoteLines,
  askCardRefusal,
  askCardResolutionLine,
  askCardResultLink,
  askCardShownAfter,
  askEventInvitees,
  askEventPointsEdit,
  askPointsCardEdits,
  askPointsShownAmount,
  askTaskCardEdits,
  type AskTaskCardInput,
} from "./use-ask-proposal-card";

/**
 * An Ask card's shared logic (#7367): what Confirm sends, how a card that
 * ended reads, and who an event card invites. Each screen's own spec covers
 * how the card is drawn.
 */

type Task = NonNullable<AiSuggestion["task"]>;
type Points = NonNullable<AiSuggestion["points"]>;
type NewEvent = NonNullable<AiSuggestion["new_event"]>;

const errorWith = (code: string) => ({ code, message: code });

const task: Task = {
  title: "Book the formal bus",
  description: null,
  assignee_id: "u-jordan",
  due_date: "2026-12-11",
  due_at: null,
} as Task;

const points: Points = {
  amount: 5,
  reason: "Philanthropy",
  target_user_ids: ["u-a", "u-b"],
} as Points;

const event: NewEvent = {
  name: "Cabinet Meeting",
  description: null,
  location: "Chapter room",
  start_time: "2026-12-07T01:00:00.000Z",
  end_time: "2026-12-07T02:00:00.000Z",
  point_value: null,
  points_from: null,
  event_type_id: null,
  is_mandatory: true,
  attendance: null,
  attendance_line: null,
  invitees_line: null,
  attendance_from: null,
  recurrence_rule: null,
} as unknown as NewEvent;

const suggestion = (over: Partial<AiSuggestion>): AiSuggestion =>
  ({
    id: "s-1",
    kind: "act",
    status: "pending",
    task: null,
    points: null,
    new_event: null,
    event: null,
    ...over,
  }) as AiSuggestion;

const taskInput = (over: Partial<AskTaskCardInput> = {}): AskTaskCardInput => ({
  who: { kind: "person", userId: "u-jordan" },
  suggestedWho: { kind: "person", userId: "u-jordan" },
  due: "2026-12-11",
  suggestedDue: "2026-12-11",
  editing: false,
  taskName: task.title,
  details: "",
  taskPoints: "",
  proof: "none",
  from: null,
  repeatRule: null,
  now: new Date(2026, 11, 10, 12),
  ...over,
});

describe("askCardGone and askCardRefusal", () => {
  it("reads a decided, expired or missing proposal as gone", () => {
    expect(askCardGone(errorWith("ai.suggestion.decided"))).toBe(true);
    expect(askCardGone(errorWith("ai.suggestion.expired"))).toBe(true);
    expect(askCardGone(errorWith("ai.suggestion.not_found"))).toBe(true);
    expect(askCardGone(errorWith("ai.suggestion.incomplete"))).toBe(false);
    expect(askCardGone(new Error("offline"))).toBe(false);
  });

  it("says a refusal it knows in its own words, else the fallback", () => {
    expect(askCardRefusal(errorWith("ai.suggestion.incomplete"))).toBe(
      ACT_COPY.refused_confirm["ai.suggestion.incomplete"],
    );
    expect(askCardRefusal(new Error("boom"))).toBe(ACT_COPY.failed);
  });
});

describe("askCardHeadline and askCardResolutionLine", () => {
  it("names a card by its task, event or points reason", () => {
    expect(askCardHeadline(suggestion({ task }))).toBe(task.title);
    expect(askCardHeadline(suggestion({ new_event: event }))).toBe(event.name);
    expect(askCardHeadline(suggestion({ points }))).toBe("Philanthropy");
  });

  it("says how a card ended", () => {
    expect(
      askCardResolutionLine({
        kind: "done",
        line: "Task created.",
        page: "tasks",
      }),
    ).toBe("Task created.");
    expect(askCardResolutionLine({ kind: "cancelled" })).toBe(
      ACT_COPY.cancelled,
    );
    expect(askCardResolutionLine({ kind: "gone" })).toBe(ACT_COPY.gone);
  });
});

describe("askCardResultLink", () => {
  const routes = {
    ledger: "/ledger",
    standings: "/standings",
    activity: "/activity",
    events: "/calendar",
    event: (id: string) => `/calendar?event=${id}`,
  };

  it("opens the event made, else the calendar", () => {
    expect(
      askCardResultLink(
        { kind: "done", line: "", page: "events", id: "e-1" },
        false,
        routes,
      ),
    ).toEqual({ href: "/calendar?event=e-1", label: ACT_COPY.open_event });
    expect(
      askCardResultLink(
        { kind: "done", line: "", page: "events" },
        false,
        routes,
      ),
    ).toEqual({ href: "/calendar", label: ACT_COPY.open_events });
  });

  it("opens the ledger for a role that reads it, else the standings", () => {
    const done = { kind: "done", line: "", page: "points" } as const;
    expect(askCardResultLink(done, true, routes)?.href).toBe("/ledger");
    expect(askCardResultLink(done, false, routes)?.href).toBe("/standings");
  });

  it("opens Activity for a task, and nothing for a card that didn't happen", () => {
    expect(
      askCardResultLink(
        { kind: "done", line: "", page: "tasks" },
        false,
        routes,
      )?.href,
    ).toBe("/activity");
    expect(askCardResultLink({ kind: "gone" }, true, routes)).toBeNull();
  });
});

describe("askCardNoteLines", () => {
  it("names who a name was read as, and drops a note it doesn't know", () => {
    const lines = askCardNoteLines(
      [
        { type: "matched_name", name: "Jordan", user_ids: ["u-jordan"] },
        { type: "something_new" },
      ] as never,
      (id) => (id === "u-jordan" ? "Jordan Ellis" : ""),
    );
    expect(lines).toEqual([
      '"Jordan" was read as Jordan Ellis. Check that is who you meant.',
    ]);
  });
});

describe("askPointsCardEdits", () => {
  it("sends nothing when nothing changed", () => {
    expect(
      askPointsCardEdits(points, {
        targets: ["u-a", "u-b"],
        editing: false,
        amount: "5",
        reason: "Philanthropy",
      }),
    ).toEqual({ ok: true, edits: undefined });
  });

  it("sends the members once one is taken off, and what Edit changed", () => {
    expect(
      askPointsCardEdits(points, {
        targets: ["u-a"],
        editing: true,
        amount: "10",
        reason: "Philanthropy",
      }),
    ).toEqual({ ok: true, edits: { amount: 10, target_user_ids: ["u-a"] } });
  });

  it("flags a card with nobody left, and marks a bad amount", () => {
    expect(
      askPointsCardEdits(points, {
        targets: [],
        editing: false,
        amount: "5",
        reason: "x",
      }),
    ).toEqual({ ok: false, flag: "members" });
    const bad = askPointsCardEdits(points, {
      targets: ["u-a"],
      editing: true,
      amount: "lots",
      reason: "x",
    });
    expect(bad).toMatchObject({ ok: false, field: "amount" });
  });

  it("shows the amount being typed, or the card's own while it doesn't read", () => {
    expect(askPointsShownAmount(points, true, "-3")).toBe(-3);
    expect(askPointsShownAmount(points, true, "abc")).toBe(5);
    expect(askPointsShownAmount(points, false, "-3")).toBe(5);
  });
});

describe("askTaskCardEdits", () => {
  it("sends nothing for a card confirmed as it stands", () => {
    expect(askTaskCardEdits(task, taskInput())).toEqual({
      ok: true,
      edits: undefined,
    });
  });

  it("sends only the fields Edit changed", () => {
    const read = askTaskCardEdits(
      task,
      taskInput({
        editing: true,
        taskName: "  Book the bus ",
        details: "Two buses",
        taskPoints: "15",
        proof: "photo",
      }),
    );
    expect(read).toEqual({
      ok: true,
      edits: {
        title: "Book the bus",
        description: "Two buses",
        point_reward: 15,
        proof_kind: "photo",
      },
    });
  });

  it("sends every who-field when who changed, and the due when it moved", () => {
    const read = askTaskCardEdits(
      task,
      taskInput({
        who: { kind: "person", userId: "u-sam" },
        due: "2026-12-12",
      }),
    );
    expect(read).toMatchObject({
      ok: true,
      edits: { assignee_id: "u-sam", due_date: "2026-12-12", due_at: null },
    });
  });

  it("turns a repeat off, and says a repeat moved to the due day", () => {
    const weekly = { ...task, recurrence_rule: "FREQ=WEEKLY;BYDAY=FR" };
    expect(
      askTaskCardEdits(weekly, taskInput({ repeatRule: null })),
    ).toMatchObject({ ok: true, edits: { recurrence_rule: null } });
    expect(
      askTaskCardEdits(
        weekly,
        taskInput({ repeatRule: "FREQ=WEEKLY;BYDAY=FR" }),
      ),
    ).toEqual({ ok: true, edits: undefined });
  });

  it("flags nobody to give it to, and a due time already gone by", () => {
    expect(askTaskCardEdits(task, taskInput({ who: null }))).toEqual({
      ok: false,
      flag: "who",
    });
    expect(
      askTaskCardEdits(task, taskInput({ due: "2026-12-10T09:00" })),
    ).toEqual({ ok: false, flag: "due" });
  });

  it("marks a name left blank and points that don't read", () => {
    expect(
      askTaskCardEdits(task, taskInput({ editing: true, taskName: "  " })),
    ).toEqual({ ok: false, field: "taskName", error: ACT_COPY.no_task_name });
    expect(
      askTaskCardEdits(task, taskInput({ editing: true, taskPoints: "-4" })),
    ).toMatchObject({ ok: false, field: "taskPoints" });
  });
});

describe("askEventPointsEdit", () => {
  it("asks only a card with no points of its own", () => {
    expect(askEventPointsEdit({ ...event, point_value: 10 }, "")).toEqual({
      ok: true,
      edits: undefined,
    });
    expect(askEventPointsEdit(event, "0")).toEqual({ ok: true, edits: 0 });
    expect(askEventPointsEdit(event, "")).toMatchObject({
      ok: false,
      field: "eventPoints",
    });
  });
});

describe("askCardShownAfter and askCardEditedTask", () => {
  it("lays the edits over the card, leaving a cleared field off", () => {
    const edited = askCardEditedTask(
      { ...task, point_reward: 5, proof_kind: "photo" } as Task,
      { title: "Bus", point_reward: null },
    );
    expect(edited.title).toBe("Bus");
    expect("point_reward" in edited).toBe(false);
    expect(edited.proof_kind).toBe("photo");
  });

  it("keeps the members and typed points the card ended with", () => {
    const shown = askCardShownAfter(
      suggestion({ points }),
      { points: { amount: 7 } },
      ["u-b"],
    );
    expect(shown.points).toMatchObject({ amount: 7, target_user_ids: ["u-b"] });
    const made = askCardShownAfter(suggestion({ new_event: event }), {
      newEventPoints: 3,
    });
    expect(made.new_event?.point_value).toBe(3);
  });
});

describe("askEventInvitees", () => {
  const directory = buildWhoDirectory({
    members: [
      { user_id: "u-me", display_name: "Paul Carlson", role_ids: ["cab"] },
      { user_id: "u-sam", display_name: "Sam Lee", role_ids: ["cab"] },
      { user_id: "u-alex", display_name: "Alex Kim", role_ids: ["new"] },
    ],
    roles: [
      { id: "cab", name: "Cabinet", tier_id: null, display_order: 0 },
      { id: "new", name: "New member", tier_id: null, display_order: 1 },
    ],
    tiers: [],
    groups: [],
    viewerUserId: "u-me",
  });

  it("names the role and the people it brings in", () => {
    const invitees = askEventInvitees(
      {
        ...event,
        attendance: { everyone: "not_invited", roles: { cab: "required" } },
      } as NewEvent,
      directory,
    );
    expect(invitees).toEqual({
      roles: [{ id: "cab", name: "Cabinet" }],
      people: ["u-me", "u-sam"],
      allRequired: true,
    });
  });

  it("brings in everyone but a role set apart, and a person named on their own", () => {
    const invitees = askEventInvitees(
      {
        ...event,
        attendance: {
          everyone: "optional",
          roles: { new: "not_invited" },
          people: { "u-alex": "required" },
        },
      } as NewEvent,
      directory,
    );
    // The directory's order: the viewer first, then by name.
    expect(invitees?.people).toEqual(["u-me", "u-alex", "u-sam"]);
    expect(invitees?.allRequired).toBe(false);
  });

  it("draws nothing for a card with no invite list, or on the calendar only", () => {
    expect(askEventInvitees(event, directory)).toBeNull();
    expect(
      askEventInvitees(
        {
          ...event,
          attendance: { everyone: "optional", roles: {}, calendarOnly: true },
        } as NewEvent,
        directory,
      ),
    ).toBeNull();
  });
});
