import { describe, expect, it } from "vitest";
import {
  editRepeatDraft,
  eventEditPatch,
  pickRepeatPreset,
  type EventEditStored,
} from "@repo/validation";
import {
  checkEventForm,
  EVENT_FORM_WORDS,
  eventFormDraftFrom,
  eventFormDraftOf,
  eventFormEditValues,
  eventFormReady,
  eventFormRequired,
  eventFormSeriesLine,
  eventFormWho,
  withEventFormCalendarOnly,
  withEventFormEveryone,
  withEventFormRequired,
  withEventFormStart,
  withEventFormType,
  withEventFormWhoAdded,
  withEventFormWhoRemoved,
  type EventFormDraft,
} from "./event-form";

// Built on this device's clock, so each reads the same in any zone.
const now = new Date(2026, 11, 4, 14, 20);
const officer = { now, setsRequirements: true };

function draftNamed(name: string, patch: Partial<EventFormDraft> = {}) {
  return { ...eventFormDraftFrom({ name }, now), ...patch };
}

const okBody = (draft: EventFormDraft) => {
  const checked = checkEventForm(draft, officer);
  if (!checked.ok) throw new Error(checked.problem);
  return checked.value;
};

describe("eventFormDraftFrom", () => {
  it("opens as the quick form does, optional for everyone, 10 points", () => {
    const draft = eventFormDraftFrom({}, now);
    expect(draft).toMatchObject({
      name: "",
      date: "2026-12-04",
      startTime: "15:00",
      endTime: "16:00",
      allDay: false,
      location: "",
      pointsInput: "10",
      tentative: false,
    });
    expect(eventFormWho(draft.attendance)).toEqual({
      everyone: true,
      roles: [],
      people: [],
    });
    expect(eventFormRequired(draft.attendance)).toBe(false);
  });

  it("carries a typed /event's place and points, and a Coming up date's words", () => {
    const draft = eventFormDraftFrom(
      {
        name: "Composite photo retake",
        date: "2026-12-09",
        location: "Alumni Hall",
        pointValue: 5,
        description: "Wear the blazer",
      },
      now,
    );
    expect(draft).toMatchObject({
      name: "Composite photo retake",
      date: "2026-12-09",
      location: "Alumni Hall",
      pointsInput: "5",
      description: "Wear the blazer",
    });
  });
});

describe("eventFormReady", () => {
  it("is grey until there is a name and a time", () => {
    expect(eventFormReady(draftNamed(""))).toBe(false);
    expect(eventFormReady(draftNamed("Alumni dinner", { startTime: "" }))).toBe(
      false,
    );
    expect(eventFormReady(draftNamed("Alumni dinner"))).toBe(true);
  });

  it("needs no times all day", () => {
    expect(
      eventFormReady(
        draftNamed("Retreat", { allDay: true, startTime: "", endTime: "" }),
      ),
    ).toBe(true);
  });
});

describe("withEventFormStart", () => {
  it("keeps the event's length", () => {
    const draft = draftNamed("Alumni dinner", {
      startTime: "18:30",
      endTime: "21:00",
    });
    expect(withEventFormStart(draft, "19:00")).toMatchObject({
      startTime: "19:00",
      endTime: "21:30",
    });
  });
});

describe("withEventFormType", () => {
  const chapter = {
    id: "type-chapter",
    name: "Chapter meeting",
    point_value: 15,
    is_mandatory: true,
  };

  it("names a blank event, sets its points and makes it required", () => {
    const next = withEventFormType(draftNamed(""), chapter);
    expect(next).toMatchObject({
      eventTypeId: "type-chapter",
      name: "Chapter meeting",
      pointsInput: "15",
    });
    expect(eventFormRequired(next.attendance)).toBe(true);
  });

  it("keeps a typed name, and lets go of the held type", () => {
    const next = withEventFormType(draftNamed("Alumni dinner"), chapter);
    expect(next.name).toBe("Alumni dinner");
    expect(withEventFormType(next, chapter).eventTypeId).toBeNull();
  });

  it("only names the event for someone who can't require or give points", () => {
    const next = withEventFormType(draftNamed(""), chapter, false);
    expect(next.pointsInput).toBe("10");
    expect(eventFormRequired(next.attendance)).toBe(false);
  });
});

describe("Who and Required", () => {
  const blank = eventFormDraftFrom({}, now).attendance;

  it("naming a role narrows the event to it, as Required says", () => {
    const required = withEventFormRequired(blank, true);
    const officers = withEventFormWhoAdded(required, "role", "role-officers");
    expect(eventFormWho(officers)).toEqual({
      everyone: false,
      roles: ["role-officers"],
      people: [],
    });
    expect(eventFormRequired(officers)).toBe(true);
  });

  it("adds a person, and Everyone back invites the chapter", () => {
    const narrowed = withEventFormWhoAdded(blank, "person", "user-1");
    expect(eventFormWho(narrowed).people).toEqual(["user-1"]);
    const all = withEventFormEveryone(narrowed);
    expect(eventFormWho(all)).toEqual({
      everyone: true,
      roles: [],
      people: ["user-1"],
    });
  });

  it("Required turns every invited entry required, and off again", () => {
    const mixed = withEventFormWhoAdded(blank, "role", "role-officers");
    const on = withEventFormRequired(mixed, true);
    expect(on.roles).toEqual({ "role-officers": "required" });
    expect(withEventFormRequired(on, false).roles).toEqual({
      "role-officers": "optional",
    });
  });

  it("reads Required off for an event that requires only some", () => {
    expect(
      eventFormRequired({
        everyone: "optional",
        roles: { "role-officers": "required" },
        people: {},
      }),
    ).toBe(false);
  });

  it("takes a chip off, and asks for someone when none is left", () => {
    const narrowed = withEventFormWhoAdded(blank, "role", "role-officers");
    const none = withEventFormWhoRemoved(narrowed, "role", "role-officers");
    expect(eventFormWho(none)).toEqual({
      everyone: false,
      roles: [],
      people: [],
    });
    const checked = checkEventForm(
      draftNamed("Alumni dinner", { attendance: none }),
      officer,
    );
    expect(checked).toMatchObject({
      ok: false,
      field: "who",
      problem: EVENT_FORM_WORDS.needsWho,
    });
  });
});

describe("checkEventForm", () => {
  it("makes a plain event's body, sending nothing it doesn't set", () => {
    const body = okBody(
      draftNamed("Alumni dinner", {
        startTime: "18:30",
        endTime: "21:00",
        location: " Alumni Hall, room 204 ",
      }),
    );
    expect(body).toEqual({
      name: "Alumni dinner",
      start_time: new Date(2026, 11, 4, 18, 30).toISOString(),
      end_time: new Date(2026, 11, 4, 21, 0).toISOString(),
      location: "Alumni Hall, room 204",
      point_value: 10,
      is_mandatory: false,
    });
  });

  it("sends a required role list, which leaves the rest out by itself", () => {
    const attendance = withEventFormWhoAdded(
      withEventFormRequired(eventFormDraftFrom({}, now).attendance, true),
      "role",
      "role-officers",
    );
    const body = okBody(draftNamed("Exec", { attendance }));
    expect(body).toMatchObject({
      is_mandatory: false,
      required_role_ids: ["role-officers"],
    });
    // A required list already reads as "only these": the field stays off,
    // so the event still creates against an API that predates it.
    expect(body.others_invited).toBeUndefined();
  });

  it("sends an all-day event's days and no times", () => {
    const body = okBody(
      draftNamed("Retreat", {
        allDay: true,
        date: "2026-12-12",
        lastDay: "2026-12-13",
      }),
    );
    expect(body).toMatchObject({
      timing: "all_day",
      start_date: "2026-12-12",
      end_date: "2026-12-13",
      point_value: 10,
    });
    expect(body.start_time).toBeUndefined();
  });

  it("sends the repeat rule", () => {
    const repeat = pickRepeatPreset(
      eventFormDraftFrom({}, now).repeat,
      "WEEKLY",
    );
    const body = okBody(draftNamed("Chapter", { repeat }));
    expect(body.recurrence_rule).toEqual(expect.any(String));
  });

  it("says what is wrong, under its row", () => {
    expect(checkEventForm(draftNamed(" "), officer)).toMatchObject({
      field: "name",
      problem: EVENT_FORM_WORDS.needsName,
    });
    expect(
      checkEventForm(
        draftNamed("Alumni dinner", { startTime: "20:00", endTime: "19:00" }),
        officer,
      ),
    ).toMatchObject({ field: "when", problem: EVENT_FORM_WORDS.endsFirst });
    expect(
      checkEventForm(
        draftNamed("Alumni dinner", { startTime: "09:00", endTime: "10:00" }),
        officer,
      ),
    ).toMatchObject({ field: "when", problem: EVENT_FORM_WORDS.startPassed });
    expect(
      checkEventForm(
        draftNamed("Alumni dinner", { pointsInput: "ten" }),
        officer,
      ),
    ).toMatchObject({ field: "points", problem: EVENT_FORM_WORDS.points });
  });

  it("refuses Required from someone who can't make it", () => {
    const attendance = withEventFormRequired(
      eventFormDraftFrom({}, now).attendance,
      true,
    );
    expect(
      checkEventForm(draftNamed("Alumni dinner", { attendance }), {
        now,
        setsRequirements: false,
      }),
    ).toMatchObject({
      field: "who",
      problem: EVENT_FORM_WORDS.onlyOfficersRequire,
    });
  });

  it("sends no points on the calendar only, and says so", () => {
    const attendance = withEventFormCalendarOnly(
      eventFormDraftFrom({}, now).attendance,
      true,
    );
    const body = okBody(
      draftNamed("Finals week", { attendance, pointsInput: "x" }),
    );
    expect(body).toMatchObject({ calendar_only: true, point_value: 0 });
  });
});

describe("Edit", () => {
  const stored: EventEditStored = {
    name: "Alumni dinner",
    start_time: new Date(2026, 11, 12, 18, 30).toISOString(),
    end_time: new Date(2026, 11, 12, 21, 0).toISOString(),
    location: "Alumni Hall",
    description: null,
    notes: "Bring the slides",
    point_value: 10,
    check_in_opens_minutes: 30,
    event_type_id: null,
    attendance: {
      is_mandatory: false,
      others_invited: true,
      required_role_ids: [],
      optional_role_ids: [],
      excluded_role_ids: [],
    },
  };

  it("reads a stored event back into the form", () => {
    expect(eventFormDraftOf(stored, null)).toMatchObject({
      name: "Alumni dinner",
      date: "2026-12-12",
      startTime: "18:30",
      endTime: "21:00",
      location: "Alumni Hall",
      pointsInput: "10",
      allDay: false,
    });
  });

  it("an untouched form saves nothing, so fields it doesn't draw stay", () => {
    const values = eventFormEditValues(eventFormDraftOf(stored, null), officer);
    if (!values.ok) throw new Error(values.problem);
    expect(eventEditPatch(stored, null, values.value)).toEqual({});
  });

  it("sends only what changed", () => {
    const draft = {
      ...eventFormDraftOf(stored, null),
      location: "Alumni Hall, room 204",
    };
    const values = eventFormEditValues(draft, officer);
    if (!values.ok) throw new Error(values.problem);
    expect(eventEditPatch(stored, null, values.value)).toEqual({
      location: "Alumni Hall, room 204",
    });
  });

  it("keeps a start that has passed", () => {
    const draft = draftNamed("Alumni dinner", {
      startTime: "09:00",
      endTime: "10:00",
    });
    expect(eventFormEditValues(draft, officer).ok).toBe(true);
  });
});

describe("eventFormSeriesLine", () => {
  it("says how the event repeats", () => {
    const repeat = editRepeatDraft(
      pickRepeatPreset(eventFormDraftFrom({}, now).repeat, "WEEKLY"),
      {},
    );
    const line = eventFormSeriesLine(
      draftNamed("Chapter", { date: "2026-12-13", repeat }),
    );
    expect(line).toBe("Chapter repeats every week.");
  });
});
