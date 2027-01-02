import { describe, expect, it } from "vitest";
import {
  EVENT_NAME_MAX_LENGTH,
  eventEditPatch,
  NO_BASE_ROLE_ENTRY,
  pickRepeatPreset,
  repeatEditSeriesOf,
  SERIES_SCOPE_COPY,
  type EventEditStored,
  type EventEditTarget,
} from "@repo/validation";
import {
  checkEventForm,
  EVENT_FORM_WORDS,
  eventFormDraftFrom,
  eventFormDraftOf,
  eventFormDraftOfProposal,
  eventFormEditValues,
  eventFormCardFor,
  eventFormNotInvited,
  eventFormNoCardLine,
  eventFormReady,
  eventFormSave,
  eventFormSeriesLine,
  eventFormWho,
  eventFormWhoEditable,
  withEventFormCalendarOnly,
  withEventFormDate,
  withEventFormEnd,
  withEventFormEveryone,
  withEventFormInvited,
  withEventFormOff,
  withEventFormRequired,
  withEventFormStart,
  withEventFormChanges,
  withEventFormStoredOff,
  type EventFormDraftedChange,
  withEventFormType,
  withEventFormWhoAdded,
  withEventFormWhoRemoved,
  handEventFormPrefill,
  handedEventFormName,
  EVENT_FORM_ZONE_WORDS,
  eventFormDraftDuplicate,
  eventFormDraftLastYear,
  eventFormRequiredEntries,
  eventFormRequiredMixed,
  eventFormRequiredPartly,
  eventFormTiming,
  eventFormZone,
  withEventFormEntryRequired,
  withEventFormTiming,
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
      endDate: "2026-12-04",
      startTime: "15:00",
      endTime: "16:00",
      allDay: false,
      location: "",
      pointsInput: "10",
      required: false,
      tentative: false,
    });
    expect(eventFormWho(draft.attendance)).toEqual({
      everyone: true,
      roles: [],
      people: [],
    });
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

describe("When", () => {
  it("keeps the event's length when the start moves", () => {
    const draft = draftNamed("Alumni dinner", {
      startTime: "18:30",
      endTime: "21:00",
    });
    expect(withEventFormStart(draft, "19:00")).toMatchObject({
      startTime: "19:00",
      endTime: "21:30",
    });
  });

  it("rolls an end before the start into the next morning, and back", () => {
    const draft = draftNamed("Formal", {
      startTime: "21:00",
      endTime: "23:00",
    });
    const overnight = withEventFormEnd(draft, "01:00");
    expect(overnight).toMatchObject({
      endTime: "01:00",
      endDate: "2026-12-05",
    });
    expect(okBody(overnight).end_time).toBe(
      new Date(2026, 11, 5, 1, 0).toISOString(),
    );
    expect(withEventFormEnd(overnight, "23:30").endDate).toBe("2026-12-04");
  });

  it("moves the end's day with the day", () => {
    const overnight = withEventFormEnd(
      draftNamed("Formal", { startTime: "21:00", endTime: "23:00" }),
      "01:00",
    );
    expect(withEventFormDate(overnight, "2026-12-11")).toMatchObject({
      date: "2026-12-11",
      endDate: "2026-12-12",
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
      required: true,
    });
    expect(next.attendance.everyone).toBe("required");
  });

  it("keeps a typed name, and lets go of the held type", () => {
    const next = withEventFormType(draftNamed("Alumni dinner"), chapter);
    expect(next.name).toBe("Alumni dinner");
    expect(withEventFormType(next, chapter).eventTypeId).toBeNull();
  });

  it("keeps a role already set apart", () => {
    const officersRequired = draftNamed("Exec", {
      attendance: {
        everyone: "optional",
        roles: { "role-officers": "required" },
        people: {},
      },
    });
    const next = withEventFormType(officersRequired, {
      ...chapter,
      is_mandatory: false,
    });
    expect(next.attendance.roles).toEqual({ "role-officers": "required" });
  });

  it("only names the event for someone who can't require or give points", () => {
    const next = withEventFormType(draftNamed(""), chapter, false);
    expect(next).toMatchObject({ pointsInput: "10", required: false });
  });
});

describe("Who and Required", () => {
  const blank = () => draftNamed("Exec");

  it("naming a role narrows the event to it, as Required says", () => {
    const officers = withEventFormWhoAdded(
      withEventFormRequired(blank(), true),
      "role",
      "role-officers",
    );
    expect(eventFormWho(officers.attendance)).toEqual({
      everyone: false,
      roles: ["role-officers"],
      people: [],
    });
    expect(officers.attendance.roles).toEqual({ "role-officers": "required" });
  });

  it("keeps Required while Who is emptied and filled again", () => {
    const empty = withEventFormWhoRemoved(
      withEventFormRequired(blank(), true),
      "everyone",
    );
    expect(empty.required).toBe(true);
    const brothers = withEventFormWhoAdded(empty, "role", "role-brothers");
    expect(brothers.attendance.roles).toEqual({ "role-brothers": "required" });
    expect(withEventFormEveryone(empty).attendance.everyone).toBe("required");
  });

  it("adds a person, and Everyone back invites the chapter", () => {
    const narrowed = withEventFormWhoAdded(blank(), "person", "user-1");
    expect(eventFormWho(narrowed.attendance).people).toEqual(["user-1"]);
    expect(eventFormWho(withEventFormEveryone(narrowed).attendance)).toEqual({
      everyone: true,
      roles: [],
      people: ["user-1"],
    });
  });

  it("Required turns every invited entry required, and off again", () => {
    const mixed = withEventFormWhoAdded(blank(), "role", "role-officers");
    const on = withEventFormRequired(mixed, true);
    expect(on.attendance.roles).toEqual({ "role-officers": "required" });
    expect(withEventFormRequired(on, false).attendance.roles).toEqual({
      "role-officers": "optional",
    });
  });

  it("asks for someone when no chip is left", () => {
    const none = withEventFormWhoRemoved(
      withEventFormWhoAdded(blank(), "role", "role-officers"),
      "role",
      "role-officers",
    );
    expect(checkEventForm(none, officer)).toMatchObject({
      ok: false,
      field: "who",
      problem: EVENT_FORM_WORDS.needsWho,
    });
  });

  it("holds Who at Everyone on the calendar only, which shows to the chapter", () => {
    const calendarOnly = withEventFormCalendarOnly(blank(), true);
    expect(eventFormWhoEditable(calendarOnly)).toBe(false);
    expect(withEventFormWhoAdded(calendarOnly, "role", "role-officers")).toBe(
      calendarOnly,
    );
    expect(withEventFormWhoRemoved(calendarOnly, "everyone")).toBe(
      calendarOnly,
    );
    expect(eventFormWho(calendarOnly.attendance).everyone).toBe(true);
    const off = withEventFormCalendarOnly(
      { ...calendarOnly, required: true },
      false,
    );
    expect(off.attendance.calendarOnly).toBeFalsy();
    expect(off.attendance.everyone).toBe("required");
  });
});

describe("whom Everyone leaves out (#8816)", () => {
  // Alumni and Studying abroad have their Events switch off.
  const off = ["alum", "abroad", NO_BASE_ROLE_ENTRY];
  const plain = withEventFormOff(draftNamed("Formal"), off);
  const who = (draft: EventFormDraft) => eventFormWho(draft.attendance);

  it("lists them under Not invited, and sends them left out", () => {
    expect(who(plain)).toEqual({ everyone: true, roles: [], people: [] });
    expect(eventFormNotInvited(plain)).toEqual(off);
    const body = okBody(plain);
    expect(body.excluded_role_ids).toEqual(["alum", "abroad"]);
    // The API leaves members with no base role out by itself.
    expect("no_base_role" in body).toBe(false);
    expect("others_invited" in body).toBe(false);
  });

  it("leaves the draft as it is while the roles are out, and once they are laid on it", () => {
    const blank = draftNamed("Formal");
    expect(withEventFormOff(blank, null)).toBe(blank);
    expect(withEventFormOff(plain, [...off])).toBe(plain);
    expect(withEventFormOff(blank, [])).toBe(blank);
  });

  it("Invite brings a role in beside Everyone, optional, and × puts it back", () => {
    const beside = withEventFormInvited(plain, "alum");
    expect(who(beside)).toEqual({
      everyone: true,
      roles: ["alum"],
      people: [],
    });
    expect(eventFormNotInvited(beside)).toEqual(["abroad", NO_BASE_ROLE_ENTRY]);
    expect(okBody(beside)).toMatchObject({
      is_mandatory: false,
      optional_role_ids: ["alum"],
      excluded_role_ids: ["abroad"],
    });
    const back = withEventFormWhoRemoved(beside, "role", "alum");
    expect(who(back).roles).toEqual([]);
    expect([...eventFormNotInvited(back)].sort()).toEqual([...off].sort());
    expect(okBody(back).optional_role_ids).toBeUndefined();
  });

  it("invites members with no base role in a field of their own, never a role list", () => {
    const body = okBody(withEventFormInvited(plain, NO_BASE_ROLE_ENTRY));
    expect(body.no_base_role).toBe("optional");
    expect(body.optional_role_ids).toBeUndefined();
    expect(body.excluded_role_ids).toEqual(["alum", "abroad"]);
  });

  it("a required event stays required for Everyone alone, whichever is pressed first", () => {
    const first = withEventFormInvited(
      withEventFormRequired(plain, true),
      "alum",
    );
    const second = withEventFormRequired(
      withEventFormInvited(plain, "alum"),
      true,
    );
    for (const draft of [first, second]) {
      expect(draft.required).toBe(true);
      // Said in words, with the switch that did it still there to undo it.
      expect(eventFormRequiredPartly(draft)).toBe(true);
      expect(eventFormRequiredMixed(draft)).toBe(false);
      expect(eventFormRequiredPartly(withEventFormRequired(draft, false))).toBe(
        false,
      );
      expect(eventFormRequiredEntries(draft)).toEqual([
        { kind: "everyone", required: true },
        { kind: "role", id: "alum", required: false },
      ]);
      expect(okBody(draft)).toMatchObject({
        is_mandatory: true,
        optional_role_ids: ["alum"],
        excluded_role_ids: ["abroad"],
      });
    }
    const both = withEventFormEntryRequired(
      first,
      { kind: "role", id: "alum" },
      true,
    );
    expect(eventFormRequiredPartly(both)).toBe(false);
    expect(okBody(both).required_role_ids).toEqual(["alum"]);
    // Someone chose them alone, so one press can't flatten it.
    const alone = withEventFormEntryRequired(both, { kind: "everyone" }, false);
    expect(eventFormRequiredMixed(alone)).toBe(true);
    // Required for them, and everyone else still comes.
    expect(okBody(both).others_invited).toBe(true);
  });

  it("naming a role narrows the event, which leaves nobody to list as left out", () => {
    const named = withEventFormWhoAdded(plain, "role", "exec");
    expect(who(named)).toEqual({
      everyone: false,
      roles: ["exec"],
      people: [],
    });
    expect(eventFormNotInvited(named)).toEqual([]);
    const body = okBody(named);
    expect(body).toMatchObject({
      others_invited: false,
      optional_role_ids: ["exec"],
    });
    expect(body.excluded_role_ids).toBeUndefined();
    expect("no_base_role" in body).toBe(false);
    expect(
      [...eventFormNotInvited(withEventFormEveryone(named))].sort(),
    ).toEqual([...off].sort());
  });

  it("keeps who was invited when Everyone is taken off", () => {
    const alone = withEventFormWhoRemoved(
      withEventFormInvited(plain, "alum"),
      "everyone",
    );
    expect(who(alone)).toEqual({
      everyone: false,
      roles: ["alum"],
      people: [],
    });
    expect(okBody(alone)).toMatchObject({
      others_invited: false,
      optional_role_ids: ["alum"],
    });
  });

  it("a type and the calendar only keep them left out", () => {
    const typed = withEventFormType(plain, {
      id: "et-1",
      name: "Chapter",
      point_value: 10,
      is_mandatory: true,
    });
    expect(typed.required).toBe(true);
    expect(eventFormNotInvited(typed)).toEqual(off);
    const dated = withEventFormCalendarOnly(
      withEventFormInvited(plain, "alum"),
      true,
    );
    // Who can't be changed there, so the row isn't drawn; the rule still goes.
    expect(eventFormNotInvited(dated)).toEqual([]);
    expect(okBody(dated)).toMatchObject({
      calendar_only: true,
      optional_role_ids: ["alum"],
      excluded_role_ids: ["abroad"],
    });
    expect(
      [...eventFormNotInvited(withEventFormCalendarOnly(dated, false))].sort(),
    ).toEqual(["abroad", NO_BASE_ROLE_ENTRY]);
  });

  it("a kept draft follows a switch flipped since, and keeps who was invited", () => {
    const kept = withEventFormInvited(
      withEventFormOff(draftNamed("Formal"), ["alum"]),
      "alum",
    );
    const now = withEventFormOff(kept, ["alum", "abroad"]);
    expect(who(now).roles).toEqual(["alum"]);
    expect(eventFormNotInvited(now)).toEqual(["abroad"]);
    // Both on again: they are Everyone's, and nothing is sent apart.
    const none = okBody(withEventFormOff(now, []));
    expect(none.optional_role_ids).toBeUndefined();
    expect(none.excluded_role_ids).toBeUndefined();
  });

  const stored = (
    attendance: EventEditStored["attendance"],
  ): EventEditStored => ({
    name: "Formal",
    start_time: new Date(2026, 11, 11, 19, 0).toISOString(),
    end_time: new Date(2026, 11, 11, 23, 0).toISOString(),
    location: null,
    description: null,
    point_value: 10,
    attendance,
    event_type_id: null,
  });
  const patchOf = (
    event: EventEditStored,
    change: (draft: EventFormDraft) => EventFormDraft = (draft) => draft,
  ) => {
    const draft = change(
      withEventFormStoredOff(
        eventFormDraftOf(event, null),
        event.attendance,
        off,
      ),
    );
    const values = eventFormEditValues(draft, {
      ...officer,
      series: repeatEditSeriesOf(
        {
          event: {
            ...event,
            id: "e1",
            recurrence_rule: null,
            parent_event_id: null,
          },
          seriesRule: null,
          parent: null,
          seriesStarts: [],
        },
        new Date(event.start_time),
        now,
      ),
    });
    if (!values.ok) throw new Error(values.problem);
    return eventEditPatch(event, null, values.value);
  };

  it("an event from before the switches keeps whom it was for", () => {
    const event = stored({ is_mandatory: true, others_invited: true });
    expect(
      eventFormNotInvited(
        withEventFormStoredOff(
          eventFormDraftOf(event, null),
          event.attendance,
          off,
        ),
      ),
    ).toEqual([]);
    expect(patchOf(event)).toEqual({});
  });

  it("an event made since saves untouched as nothing, invited beside Everyone or not", () => {
    const event = stored({
      is_mandatory: false,
      others_invited: true,
      optional_role_ids: ["alum"],
      excluded_role_ids: ["abroad"],
      no_base_role: "not_invited",
      base_role_ids: ["act", "alum"],
    });
    expect(patchOf(event)).toEqual({});
    expect(
      patchOf(event, (draft) => withEventFormWhoRemoved(draft, "role", "alum")),
    ).toMatchObject({
      optional_role_ids: [],
      excluded_role_ids: expect.arrayContaining(["alum", "abroad"]) as string[],
      no_base_role: "not_invited",
    });
  });

  it("Everyone added to a narrowed event leaves out whom the switches do today", () => {
    const event = stored({
      is_mandatory: false,
      others_invited: false,
      optional_role_ids: ["exec"],
    });
    expect(patchOf(event)).toEqual({});
    const patch = patchOf(event, withEventFormEveryone);
    expect(patch).toMatchObject({
      others_invited: true,
      excluded_role_ids: ["alum", "abroad"],
    });
    // Unsaid, so an API from before the field still takes the edit.
    expect("no_base_role" in patch).toBe(false);
  });

  it("a chair's Duplicate keeps a role invited beside Everyone, optional", () => {
    const event = stored({
      is_mandatory: true,
      others_invited: true,
      required_role_ids: ["alum"],
      excluded_role_ids: ["abroad"],
    });
    const copy = withEventFormOff(
      eventFormDraftDuplicate(event, now, false),
      off,
    );
    expect(copy.required).toBe(false);
    expect(who(copy)).toEqual({ everyone: true, roles: ["alum"], people: [] });
    expect(eventFormNotInvited(copy)).toEqual(
      expect.arrayContaining(["abroad", NO_BASE_ROLE_ENTRY]),
    );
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
    const body = okBody(
      withEventFormWhoAdded(
        withEventFormRequired(draftNamed("Exec"), true),
        "role",
        "role-officers",
      ),
    );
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

  it("names the channel an officer picked to show it in, and nothing otherwise (#7689)", () => {
    expect(okBody(draftNamed("Studio night")).shows_in_channel_id).toBe(
      undefined,
    );
    expect(
      okBody(draftNamed("Studio night", { showsIn: "c-studio" }))
        .shows_in_channel_id,
    ).toBe("c-studio");
  });

  it("takes an all-day event today, by this device's day, but not yesterday", () => {
    expect(
      checkEventForm(
        draftNamed("Finals", { allDay: true, date: "2026-12-04" }),
        officer,
      ).ok,
    ).toBe(true);
    expect(
      checkEventForm(
        draftNamed("Finals", { allDay: true, date: "2026-12-03" }),
        officer,
      ),
    ).toMatchObject({ field: "when", problem: EVENT_FORM_WORDS.startPassed });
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
        draftNamed("x".repeat(EVENT_NAME_MAX_LENGTH + 1)),
        officer,
      ),
    ).toMatchObject({ field: "name", problem: EVENT_FORM_WORDS.nameTooLong });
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
    expect(
      checkEventForm(withEventFormRequired(draftNamed("Alumni dinner"), true), {
        now,
        setsRequirements: false,
      }),
    ).toMatchObject({
      field: "who",
      problem: EVENT_FORM_WORDS.onlyOfficersRequire,
    });
  });

  it("sends no points on the calendar only", () => {
    const body = okBody(
      withEventFormCalendarOnly(
        draftNamed("Finals week", { pointsInput: "x" }),
        true,
      ),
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
    check_in_zone: [
      { lat: 40.1, lng: -88.2 },
      { lat: 40.1, lng: -88.21 },
      { lat: 40.11, lng: -88.2 },
    ],
    check_in_zone_name: "Alumni Hall",
    event_type_id: null,
    attendance: {
      is_mandatory: false,
      others_invited: true,
      required_role_ids: [],
      optional_role_ids: [],
      excluded_role_ids: [],
    },
  };

  /** The series a one-time event's edit carries, as the forms build it. */
  function seriesFor(event: EventEditStored, seriesRule: string | null = null) {
    const target: EventEditTarget = {
      event: {
        id: "event-1",
        start_time: event.start_time,
        end_time: event.end_time,
        parent_event_id: null,
        recurrence_rule: seriesRule,
      },
      seriesRule,
      parent: null,
    };
    return repeatEditSeriesOf(target, new Date(event.start_time), now);
  }

  const patchOf = (
    event: EventEditStored,
    draft: EventFormDraft,
    seriesRule: string | null = null,
  ) => {
    const values = eventFormEditValues(draft, {
      ...officer,
      series: seriesFor(event, seriesRule),
    });
    if (!values.ok) throw new Error(values.problem);
    return eventEditPatch(event, seriesRule, values.value);
  };

  it("reads a stored event back into the form", () => {
    expect(eventFormDraftOf(stored, null)).toMatchObject({
      name: "Alumni dinner",
      date: "2026-12-12",
      endDate: "2026-12-12",
      startTime: "18:30",
      endTime: "21:00",
      location: "Alumni Hall",
      pointsInput: "10",
      allDay: false,
    });
  });

  it("an untouched form saves nothing, so the zone, check-in and notes stay", () => {
    expect(patchOf(stored, eventFormDraftOf(stored, null))).toEqual({});
  });

  it("sends only what changed", () => {
    const draft = {
      ...eventFormDraftOf(stored, null),
      location: "Alumni Hall, room 204",
    };
    expect(patchOf(stored, draft)).toEqual({
      location: "Alumni Hall, room 204",
    });
  });

  it("keeps an event that runs past midnight or over days", () => {
    const overnight = {
      ...stored,
      start_time: new Date(2026, 11, 12, 21, 0).toISOString(),
      end_time: new Date(2026, 11, 13, 1, 0).toISOString(),
    };
    expect(eventFormDraftOf(overnight, null)).toMatchObject({
      date: "2026-12-12",
      endDate: "2026-12-13",
      endTime: "01:00",
    });
    expect(patchOf(overnight, eventFormDraftOf(overnight, null))).toEqual({});
    const weekend = {
      ...stored,
      start_time: new Date(2026, 11, 11, 9, 0).toISOString(),
      end_time: new Date(2026, 11, 12, 17, 0).toISOString(),
    };
    expect(
      patchOf(weekend, {
        ...eventFormDraftOf(weekend, null),
        location: "Lodge",
      }),
    ).toEqual({ location: "Lodge" });
  });

  it("reads an all-day event's last day back", () => {
    const retreat: EventEditStored = {
      ...stored,
      timing: "all_day",
      start_date: "2026-12-11",
      end_date: "2026-12-13",
    };
    const draft = eventFormDraftOf(retreat, null);
    expect(draft).toMatchObject({
      allDay: true,
      date: "2026-12-11",
      lastDay: "2026-12-13",
    });
    expect(patchOf(retreat, { ...draft, name: "Retreat" })).toEqual({
      name: "Retreat",
    });
  });

  it("saves a series' rule untouched, and sends a changed one", () => {
    const rule = "WEEKLY";
    const draft = eventFormDraftOf(stored, rule);
    expect(draft.repeat.preset).toBe("WEEKLY");
    expect(patchOf(stored, draft, rule)).toEqual({});
    const stopped = {
      ...draft,
      repeat: pickRepeatPreset(draft.repeat, "NONE"),
    };
    expect(patchOf(stored, stopped, rule)).toEqual({ recurrence_rule: null });
  });

  it("keeps a start that has passed, but a started event can't begin a series", () => {
    const started = {
      ...stored,
      start_time: new Date(2026, 11, 4, 9, 0).toISOString(),
      end_time: new Date(2026, 11, 4, 10, 0).toISOString(),
    };
    const draft = eventFormDraftOf(started, null);
    expect(patchOf(started, { ...draft, name: "Brunch" })).toEqual({
      name: "Brunch",
    });
    const repeating = {
      ...draft,
      repeat: pickRepeatPreset(draft.repeat, "WEEKLY"),
    };
    expect(
      eventFormEditValues(repeating, {
        ...officer,
        series: seriesFor(started),
      }),
    ).toMatchObject({ ok: false, field: "repeat" });
  });
});

describe("eventFormSeriesLine", () => {
  it("says how the event repeats", () => {
    const repeat = pickRepeatPreset(
      eventFormDraftFrom({}, now).repeat,
      "WEEKLY",
    );
    const line = eventFormSeriesLine(
      withEventFormDate(draftNamed("Chapter", { repeat }), "2026-12-13"),
    );
    expect(line).toBe("Chapter repeats every week.");
  });
});

describe("eventFormSave", () => {
  const event = {
    id: "event-1",
    name: "Chapter",
    start_time: new Date(2026, 11, 13, 18, 45).toISOString(),
    end_time: new Date(2026, 11, 13, 20, 0).toISOString(),
    parent_event_id: null,
    recurrence_rule: null as string | null,
    location: "Alumni Hall",
    description: null,
    point_value: 10,
    event_type_id: null,
    attendance: {
      is_mandatory: false,
      others_invited: true,
      required_role_ids: [],
      optional_role_ids: [],
      excluded_role_ids: [],
    },
  };
  const target = (rule: string | null) => ({
    event: { ...event, recurrence_rule: rule },
    seriesRule: rule,
    parent: null,
  });

  it("saves nothing when nothing changed", () => {
    const t = target(null);
    const draft = eventFormDraftOf(t.event, null);
    expect(eventFormSave(t, draft, officer)).toEqual({ kind: "unchanged" });
  });

  it("sends only what changed, to this event, on a one-time event", () => {
    const t = target(null);
    const draft = { ...eventFormDraftOf(t.event, null), location: "Room 204" };
    expect(eventFormSave(t, draft, officer)).toEqual({
      kind: "save",
      scope: "instance",
      patch: { location: "Room 204" },
    });
  });

  it("asks Change which events? on a repeating event still to come", () => {
    const t = target("WEEKLY");
    const draft = {
      ...eventFormDraftOf(t.event, "WEEKLY"),
      location: "Room 204",
    };
    const saved = eventFormSave(t, draft, officer);
    expect(saved).toMatchObject({ kind: "save", scope: "ask" });
  });

  it("says what is wrong under its row", () => {
    const t = target(null);
    const draft = { ...eventFormDraftOf(t.event, null), name: " " };
    expect(eventFormSave(t, draft, officer)).toMatchObject({
      kind: "refused",
      field: "name",
    });
  });

  describe("with a change Frapp Intelligence drafted", () => {
    const change = (
      field: EventFormDraftedChange["field"],
      after: string | null,
      added: string | null = null,
    ): EventFormDraftedChange => ({ field, after, added });

    it("opens with what was drafted, and sends that alone", () => {
      const t = target(null);
      const draft = withEventFormChanges(
        eventFormDraftOf(t.event, null),
        [
          change("name", "Chapter and dinner"),
          change("end_time", new Date(2026, 11, 13, 21, 0).toISOString()),
        ],
        null,
      );
      expect(eventFormSave(t, draft, officer)).toEqual({
        kind: "save",
        scope: "instance",
        patch: {
          name: "Chapter and dinner",
          end_time: new Date(2026, 11, 13, 21, 0).toISOString(),
        },
      });
    });

    it("adds to the notes the event has now, for this meeting alone", () => {
      const weekly = target("WEEKLY");
      const t = { ...weekly, event: { ...weekly.event, notes: "Bring pens." } };
      const draft = withEventFormChanges(
        eventFormDraftOf(t.event, "WEEKLY"),
        [change("notes", "An old reading.", "Park on Elm.")],
        t.event.notes,
      );
      expect(eventFormSave(t, draft, officer)).toEqual({
        kind: "save",
        scope: "instance",
        patch: { notes: "Bring pens.\nPark on Elm." },
      });
      // The whole series' own changes can't take them along to every meeting.
      for (const change of [
        { repeat: pickRepeatPreset(draft.repeat, "NONE") },
        withEventFormCalendarOnly(draft, true),
      ]) {
        expect(eventFormSave(t, { ...draft, ...change }, officer)).toEqual({
          kind: "conflict",
          problem: SERIES_SCOPE_COPY.notesWithSeries,
        });
      }
    });

    it("never sends notes nothing drafted", () => {
      const base = target(null);
      const t = { ...base, event: { ...base.event, notes: "Bring pens." } };
      const draft = eventFormDraftOf(t.event, null);
      expect(draft.notes).toBeUndefined();
      expect(eventFormSave(t, draft, officer)).toEqual({ kind: "unchanged" });
    });
  });

  // Paul, 2026-12-16: whoever made an event edits it without events:update,
  // and an officer's Required or points on it stay as the officer left them.
  describe("for the event's maker without events:update", () => {
    const maker = { now, setsRequirements: false };
    const required = () => {
      const t = target(null);
      return {
        ...t,
        event: {
          ...t.event,
          attendance: { ...t.event.attendance, is_mandatory: true },
        },
      };
    };

    it("saves a new place on an event an officer made required", () => {
      const t = required();
      const draft = {
        ...eventFormDraftOf(t.event, null),
        location: "Room 204",
      };
      expect(eventFormSave(t, draft, maker)).toEqual({
        kind: "save",
        scope: "instance",
        patch: { location: "Room 204" },
      });
    });

    it("refuses a change to who it's for once an officer set it", () => {
      const t = required();
      const read = eventFormDraftOf(t.event, null);
      const draft = {
        ...read,
        attendance: {
          ...read.attendance,
          roles: { "role-x": "not_invited" as const },
        },
      };
      expect(eventFormSave(t, draft, maker)).toMatchObject({
        kind: "refused",
        field: "who",
        problem: EVENT_FORM_WORDS.officerSetWho,
      });
    });

    it("lets them change who's invited on an event nobody set", () => {
      const t = target(null);
      const base = { ...t, event: { ...t.event, point_value: 0 } };
      const read = eventFormDraftOf(base.event, null);
      const draft = {
        ...read,
        attendance: {
          ...read.attendance,
          roles: { "role-x": "not_invited" as const },
        },
      };
      expect(eventFormSave(base, draft, maker)).toMatchObject({
        kind: "save",
      });
    });
  });
});

describe("eventFormCardFor", () => {
  const body = {
    name: "Alumni dinner",
    start_time: "2026-12-12T18:30:00.000Z",
    end_time: "2026-12-12T21:00:00.000Z",
    point_value: 10,
    is_mandatory: false,
  };

  it("posts a card for a timed event open to the chapter", () => {
    expect(eventFormCardFor(body)).toBe("card");
  });

  it("posts a card for an event only some are invited to (#8279)", () => {
    expect(
      eventFormCardFor({
        ...body,
        others_invited: false,
        optional_role_ids: ["role-1"],
      }),
    ).toBe("card");
  });

  it("posts none for an all-day or calendar-only event", () => {
    expect(eventFormCardFor({ ...body, timing: "all_day" })).toBe(
      "notPostable",
    );
    expect(eventFormCardFor({ ...body, calendar_only: true })).toBe(
      "notPostable",
    );
    expect(eventFormNoCardLine("Alumni dinner")).toBe(
      "Alumni dinner is on the calendar.",
    );
  });
});

describe("the handed name", () => {
  it("is read for its own day only, and let go", () => {
    handEventFormPrefill({
      name: "Composite photo retake",
      date: "2026-12-09",
    });
    expect(handedEventFormName("2026-12-09")).toBe("Composite photo retake");
    expect(handedEventFormName("2026-12-10")).toBeUndefined();
    handEventFormPrefill(null);
    expect(handedEventFormName("2026-12-09")).toBeUndefined();
  });
});

describe("eventFormDraftOfProposal (#7367)", () => {
  const proposed = {
    name: "Cabinet Meeting",
    description: "Budget, formal",
    location: "Chapter room",
    // Sunday 8 to 9 PM in Los Angeles, the spec's zone.
    start_time: "2026-12-07T04:00:00.000Z",
    end_time: "2026-12-07T05:00:00.000Z",
    point_value: 5,
    event_type_id: "type-cab",
    is_mandatory: false,
    attendance: {
      everyone: "not_invited" as const,
      roles: { cab: "required" as const },
    },
    recurrence_rule: null,
  };

  it("opens on the card's event: its time, place, type, invites and points", () => {
    const draft = eventFormDraftOfProposal(proposed, "");
    expect(draft).toMatchObject({
      name: "Cabinet Meeting",
      date: "2026-12-06",
      startTime: "20:00",
      endTime: "21:00",
      location: "Chapter room",
      description: "Budget, formal",
      eventTypeId: "type-cab",
      pointsInput: "5",
      required: true,
      allDay: false,
    });
    expect(draft.attendance.roles).toEqual({ cab: "required" });
    expect(draft.attendance.everyone).toBe("not_invited");
  });

  it("takes the points typed on the card when it had none of its own", () => {
    expect(
      eventFormDraftOfProposal({ ...proposed, point_value: null }, " 1,000 ")
        .pointsInput,
    ).toBe("1000");
  });

  it("opens a dated card on its days, and a card with no invite list on everyone", () => {
    const draft = eventFormDraftOfProposal(
      {
        ...proposed,
        attendance: null,
        is_mandatory: true,
        timing: "all_day",
        start_date: "2026-12-12",
        end_date: "2026-12-13",
        is_tentative: true,
      },
      "",
    );
    expect(draft).toMatchObject({
      date: "2026-12-12",
      allDay: true,
      lastDay: "2026-12-13",
      tentative: true,
      required: true,
    });
    expect(draft.attendance.everyone).toBe("required");
  });
});

describe("parity with today's editor (#7897)", () => {
  const mixed: EventEditStored = {
    name: "Chapter",
    start_time: new Date(2026, 11, 13, 18, 0).toISOString(),
    end_time: new Date(2026, 11, 13, 19, 0).toISOString(),
    location: null,
    description: null,
    point_value: 10,
    check_in_opens_minutes: 10,
    event_type_id: null,
    attendance: {
      is_mandatory: false,
      others_invited: false,
      required_role_ids: ["role-actives"],
      optional_role_ids: ["role-pledges"],
      excluded_role_ids: [],
    },
  };
  const patchOf = (stored: EventEditStored, draft: EventFormDraft) => {
    const values = eventFormEditValues(draft, {
      ...officer,
      series: repeatEditSeriesOf(
        {
          event: {
            ...stored,
            id: "e",
            parent_event_id: null,
            recurrence_rule: null,
          },
          seriesRule: null,
          parent: null,
        } as EventEditTarget,
        new Date(stored.start_time),
        now,
      ),
    });
    if (!values.ok) throw new Error(values.problem);
    return eventEditPatch(stored, null, values.value);
  };

  it("an event required for some roles opens mixed, and a title change leaves who comes as it was", () => {
    const draft = eventFormDraftOf(mixed, null);
    expect(eventFormRequiredMixed(draft)).toBe(true);
    expect(eventFormRequiredEntries(draft)).toEqual(
      expect.arrayContaining([
        { kind: "role", id: "role-actives", required: true },
        { kind: "role", id: "role-pledges", required: false },
      ]),
    );
    expect(patchOf(mixed, { ...draft, name: "Chapter meeting" })).toEqual({
      name: "Chapter meeting",
    });
  });

  it("changing one role's Required changes only that role", () => {
    const draft = withEventFormEntryRequired(
      eventFormDraftOf(mixed, null),
      { kind: "role", id: "role-pledges" },
      true,
    );
    expect(draft.required).toBe(true);
    expect(eventFormRequiredMixed(draft)).toBe(false);
    const back = withEventFormEntryRequired(
      draft,
      { kind: "role", id: "role-actives" },
      false,
    );
    expect(eventFormRequiredEntries(back)).toEqual(
      expect.arrayContaining([
        { kind: "role", id: "role-actives", required: false },
        { kind: "role", id: "role-pledges", required: true },
      ]),
    );
    expect(back.required).toBe(false);
  });

  it("a Time TBD event opens as Time TBD and saves untouched as nothing", () => {
    const tbd: EventEditStored = {
      ...mixed,
      timing: "time_tbd",
      start_date: "2026-12-20",
      start_time: "2026-12-20T08:00:00.000Z",
      end_time: "2026-12-20T08:00:00.000Z",
    };
    const draft = eventFormDraftOf(tbd, null);
    expect(draft).toMatchObject({
      timeTbd: true,
      allDay: false,
      date: "2026-12-20",
    });
    expect(eventFormTiming(draft)).toBe("time_tbd");
    expect(eventFormReady(draft)).toBe(true);
    expect(patchOf(tbd, draft)).toEqual({});
  });

  it("a new Time TBD event sends its day, and no times", () => {
    const body = okBody(
      withEventFormTiming(
        draftNamed("Formal", { date: "2026-12-20" }),
        "time_tbd",
      ),
    );
    expect(body).toMatchObject({
      timing: "time_tbd",
      start_date: "2026-12-20",
    });
    expect(body.start_time).toBeUndefined();
    expect(body.end_time).toBeUndefined();
  });

  it("Check-in opens and the zone go with the create, and a bad one is said under Check-in", () => {
    const zone = [
      { lat: "40.1", lng: "-88.2" },
      { lat: "40.1", lng: "-88.21" },
      { lat: "40.11", lng: "-88.2" },
    ];
    expect(
      okBody(
        draftNamed("Chapter", { checkInOpens: "30", zone, zoneName: " Hall " }),
      ),
    ).toMatchObject({
      check_in_opens_minutes: 30,
      check_in_zone: [
        { lat: 40.1, lng: -88.2 },
        { lat: 40.1, lng: -88.21 },
        { lat: 40.11, lng: -88.2 },
      ],
      check_in_zone_name: "Hall",
    });
    expect(
      okBody(draftNamed("Chapter")).check_in_opens_minutes,
    ).toBeUndefined();
    expect(
      checkEventForm(draftNamed("Chapter", { checkInOpens: "500" }), officer),
    ).toMatchObject({
      ok: false,
      field: "checkIn",
    });
    expect(eventFormZone(zone.slice(0, 2))).toEqual({
      ok: false,
      problem: EVENT_FORM_ZONE_WORDS.incomplete,
    });
  });

  it("Duplicate opens a past event a week at a time ahead of now, as a one-time event", () => {
    const past = {
      ...mixed,
      start_time: new Date(2026, 10, 29, 18, 0).toISOString(),
      end_time: new Date(2026, 10, 29, 19, 0).toISOString(),
    };
    const draft = eventFormDraftDuplicate(past, now);
    expect(draft).toMatchObject({
      name: "Chapter",
      date: "2026-12-06",
      startTime: "18:00",
      endTime: "19:00",
    });
    expect(draft.repeat.preset).toBe("NONE");
    expect(eventFormRequiredMixed(draft)).toBe(true);
  });
  it("names a bad corner by the row it is typed in, a blank row above it or not", () => {
    expect(
      eventFormZone([
        { lat: "", lng: "" },
        { lat: "95", lng: "1" },
        { lat: "1", lng: "1" },
        { lat: "2", lng: "2" },
      ]),
    ).toEqual({ ok: false, problem: EVENT_FORM_ZONE_WORDS.badPoint(2) });
  });

  it("Add to calendar from last year lands on the same weekday this year, its year moved on (#7811)", () => {
    const lastYear = {
      ...mixed,
      name: "Winter Formal 2025",
      start_time: new Date(2025, 11, 14, 18, 0).toISOString(),
      end_time: new Date(2025, 11, 14, 22, 0).toISOString(),
    };
    const draft = eventFormDraftLastYear(lastYear, now);
    expect(draft).toMatchObject({
      name: "Winter Formal 2026",
      startTime: "18:00",
      endTime: "22:00",
    });
    // A Sunday last year, a Sunday this year, a year on less a day.
    expect(new Date(`${draft.date}T12:00:00`).getDay()).toBe(0);
    expect(draft.date.startsWith("2026-12-")).toBe(true);
    expect(draft.repeat.preset).toBe("NONE");
  });

  it("Add to calendar from last year moves an all-day event by its own days, last day and year too (#7811)", () => {
    const kickoff = {
      ...mixed,
      name: "Kickoff 2025",
      timing: "all_day",
      start_date: "2025-12-31",
      end_date: "2026-01-01",
      // Its stored midnight, east of here: the day before in some zones.
      start_time: "2025-12-31T05:00:00.000Z",
      end_time: "2026-01-01T05:00:00.000Z",
    } as EventEditStored;
    const draft = eventFormDraftLastYear(kickoff, now);
    expect(draft.allDay).toBe(true);
    expect(draft.name).toBe("Kickoff 2026");
    expect(draft.date.startsWith("2026-12-")).toBe(true);
    expect(draft.lastDay).not.toBeNull();
    expect(draft.lastDay! > draft.date).toBe(true);
  });

  it("Duplicate moves an event of years ago to the next same weekday", () => {
    const old = {
      ...mixed,
      start_time: new Date(2023, 2, 5, 18, 0).toISOString(),
      end_time: new Date(2023, 2, 5, 19, 0).toISOString(),
    };
    const draft = eventFormDraftDuplicate(old, now);
    expect(draft.date >= "2026-12-04").toBe(true);
    expect(draft.date <= "2026-12-11").toBe(true);
    expect(new Date(`${draft.date}T12:00:00`).getDay()).toBe(0);
  });

  it("Everyone toggled in the chooser keeps a role's own answer", () => {
    const start = eventFormDraftOf(
      {
        ...mixed,
        attendance: {
          is_mandatory: false,
          others_invited: true,
          required_role_ids: ["role-officers"],
          optional_role_ids: [],
          excluded_role_ids: [],
        },
      },
      null,
    );
    const on = withEventFormEntryRequired(start, { kind: "everyone" }, true);
    const off = withEventFormEntryRequired(on, { kind: "everyone" }, false);
    expect(eventFormRequiredEntries(off)).toEqual(
      expect.arrayContaining([
        { kind: "everyone", required: false },
        { kind: "role", id: "role-officers", required: true },
      ]),
    );
  });

  it("a chair's Duplicate of a required event is optional for everyone, so it can be made", () => {
    const required = {
      ...mixed,
      start_time: new Date(2030, 0, 6, 18, 0).toISOString(),
      end_time: new Date(2030, 0, 6, 19, 0).toISOString(),
      attendance: {
        is_mandatory: true,
        others_invited: true,
        required_role_ids: [],
        optional_role_ids: [],
        excluded_role_ids: [],
      },
    };
    const draft = eventFormDraftDuplicate(required, now, false);
    expect(eventFormRequiredEntries(draft).every((e) => !e.required)).toBe(
      true,
    );
    expect(checkEventForm(draft, { now, setsRequirements: false }).ok).toBe(
      true,
    );
  });
});
