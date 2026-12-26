import { describe, expect, it } from "vitest";
import { ACT_COPY } from "@repo/validation";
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
  askEventInvitedLine,
  askEventPeople,
  askEventPointsEdit,
  askPointsCardEdits,
  askPointsShownAmount,
  askTaskDueLine,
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
    task: (id: string) => `/task?id=${id}`,
    posting: (id: string) => `/posting?id=${id}`,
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

  it("opens the task itself, or the one up for grabs it became", () => {
    const made = (over: object) =>
      askCardResultLink(
        { kind: "done", line: "", page: "tasks", id: "t-1", ...over },
        false,
        routes,
      );
    expect(made({ shown: suggestion({ task }) })).toEqual({
      href: "/task?id=t-1",
      label: ACT_COPY.open_task,
    });
    const open = { ...task, assignee_id: null, audience: "someone" } as Task;
    expect(made({ shown: suggestion({ task: open }) })?.href).toBe(
      "/posting?id=t-1",
    );
  });

  it("opens nothing for a card that made nothing it can name", () => {
    expect(
      askCardResultLink(
        { kind: "done", line: "", page: "tasks" },
        false,
        routes,
      ),
    ).toBeNull();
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

describe("who an event card invites", () => {
  // The members read, with their roles; an alumnus advises the Cabinet. The
  // chapter leaves Alumni out of events for everyone (#8816).
  const rolesData = [
    { id: "cab", name: "Cabinet", system_key: null },
    { id: "act", name: "Actives", system_key: "MEMBER" },
    { id: "new", name: "New member", system_key: "NEW_MEMBER" },
    {
      id: "alum",
      name: "Alumni",
      system_key: "ALUMNI",
      included_in_events: false,
    },
  ];
  const members = [
    { user_id: "u-me", role_ids: ["act", "cab"] },
    { user_id: "u-sam", role_ids: ["act", "cab"] },
    { user_id: "u-alex", role_ids: ["new"] },
    { user_id: "u-old", role_ids: ["alum", "cab"] },
    { user_id: "u-gone", role_ids: ["alum"] },
    { user_id: "u-none", role_ids: [] },
  ];
  it("is every person a role brings in, an alumnus who holds it too", () => {
    const invitees = askEventPeople(
      {
        ...event,
        attendance: { everyone: "not_invited", roles: { cab: "required" } },
      } as NewEvent,
      members,
      rolesData,
    );
    expect(invitees).toEqual(["u-me", "u-sam", "u-old"]);
  });

  it("brings in everyone but a role set apart, a person named on their own, and nobody the chapter leaves out of everyone", () => {
    const invitees = askEventPeople(
      {
        ...event,
        attendance: {
          everyone: "optional",
          roles: { new: "not_invited" },
          people: { "u-alex": "required" },
        },
      } as NewEvent,
      members,
      rolesData,
    );
    expect(invitees).toEqual(["u-me", "u-sam", "u-alex"]);
  });

  it("brings in a role the card invites though everyone leaves it out", () => {
    const asked = (data: unknown) =>
      askEventPeople(
        {
          ...event,
          attendance: {
            everyone: "optional",
            off: ["alum"],
            roles: { alum: "optional" },
          },
        } as NewEvent,
        members,
        data,
      );
    expect(asked(rolesData)).toEqual([
      "u-me",
      "u-sam",
      "u-alex",
      "u-old",
      "u-gone",
    ]);
    // Who everyone leaves out isn't known yet, so nobody is counted.
    expect(asked(undefined)).toEqual([]);
  });

  it("counts nobody for a card with no invite list, or on the calendar only, which says it in words", () => {
    expect(askEventPeople(event, members, rolesData)).toBeNull();
    expect(
      askEventPeople(
        {
          ...event,
          attendance: { everyone: "optional", roles: {}, calendarOnly: true },
        } as NewEvent,
        members,
        rolesData,
      ),
    ).toBeNull();
  });

  it("says everyone in its own words, and a list in the card's, with how many", () => {
    expect(askEventInvitedLine(event, null)).toBe(ACT_COPY.everyone_required);
    const listed = {
      ...event,
      attendance: { everyone: "not_invited", roles: { cab: "required" } },
      attendance_line: "Cabinet required",
    } as NewEvent;
    expect(askEventInvitedLine(listed, ["u-me", "u-sam"])).toBe(
      "Cabinet required · 2 people",
    );
    expect(askEventInvitedLine(listed, [])).toBe("Cabinet required");
    const all = {
      ...listed,
      is_mandatory: false,
      attendance: { everyone: "optional", roles: {} },
    } as NewEvent;
    expect(askEventInvitedLine(all, ["u-me"])).toBe(ACT_COPY.everyone_optional);
  });
});

describe("askTaskDueLine", () => {
  it("says the day, with the time when it has one, or that there is none", () => {
    expect(askTaskDueLine({})).toBe("No due date");
    const at = new Date(2099, 11, 4, 21, 0).toISOString();
    expect(askTaskDueLine({ due_date: "2099-12-04", due_at: at })).toMatch(
      /^Due .+ at 9:00\sPM$/,
    );
    expect(
      askTaskDueLine({ due_date: "2099-12-04", due_at: null }),
    ).not.toMatch(/PM/);
  });
});
