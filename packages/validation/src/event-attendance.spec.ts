import { describe, expect, it } from "vitest";
import { NO_BASE_ROLE_ENTRY } from "./role-inclusion";
import {
  attendanceEntryName,
  attendanceFieldsOf,
  attendanceFloorOf,
  withRole,
  attendanceFromEvent,
  attendanceInvitesNobody,
  attendanceTierEntry,
  attendanceTierIdOf,
  splitAttendancePicks,
  attendanceToWire,
  attendanceChoices,
  attendanceOfRole,
  attendanceRows,
  attendanceSetApart,
  describeAttendance,
  eventAttendanceFor,
  eventLimitsAudience,
  eventOthersInvited,
  othersInvitedForCreate,
  eventRequiresAnyone,
  attendanceAnswerChoices,
  emptyAttendanceDraft,
  everyoneAnswer,
  roleAnswer,
  withEveryoneAnswer,
  attendanceOffEntries,
  eventSetsRolesApart,
  withAttendanceOff,
  withEveryone,
  withRoleAnswer,
  withPerson,
  personAnswerChoices,
  peopleForCreate,
} from "./event-attendance";

describe("eventAttendanceFor", () => {
  it("reads a row written before the new columns as before", () => {
    expect(eventAttendanceFor({ is_mandatory: true }, ["r"])).toEqual({
      status: "required",
      byRole: false,
      held: true,
    });
    expect(eventAttendanceFor({ is_mandatory: false }, [])).toEqual({
      status: "optional",
      byRole: false,
      held: true,
    });
  });

  it("keeps an older targeted row to its roles once migrated", () => {
    const event = { required_role_ids: ["exec"], others_invited: false };
    expect(eventAttendanceFor(event, ["exec"]).status).toBe("required");
    expect(eventAttendanceFor(event, ["member"]).status).toBe("not_invited");
  });

  it("gives a member with several listed roles the strongest", () => {
    const event = {
      required_role_ids: ["officer"],
      optional_role_ids: ["member"],
      excluded_role_ids: ["new"],
      others_invited: false,
    };
    expect(eventAttendanceFor(event, ["new", "officer"]).status).toBe(
      "required",
    );
    expect(eventAttendanceFor(event, ["new", "member"]).status).toBe(
      "optional",
    );
    expect(eventAttendanceFor(event, ["new"])).toEqual({
      status: "not_invited",
      byRole: true,
      held: true,
    });
    expect(eventAttendanceFor(event, ["alumni"])).toEqual({
      status: "not_invited",
      byRole: false,
      held: true,
    });
  });

  it("lets a listed role beat the default either way", () => {
    const event = {
      is_mandatory: true,
      optional_role_ids: ["alumni"],
      others_invited: true,
    };
    expect(eventAttendanceFor(event, ["alumni"]).status).toBe("optional");
    expect(eventAttendanceFor(event, ["member"]).status).toBe("required");
  });
});

describe("eventLimitsAudience / eventRequiresAnyone", () => {
  it("only limits the audience when someone is left out", () => {
    // A row without `others_invited` reads with the older meaning: a
    // non-empty required list was the whole audience.
    expect(eventLimitsAudience({ required_role_ids: ["x"] })).toBe(true);
    expect(
      eventLimitsAudience({ required_role_ids: ["x"], others_invited: true }),
    ).toBe(false);
    expect(eventLimitsAudience({ required_role_ids: [] })).toBe(false);
    expect(eventLimitsAudience({ others_invited: false })).toBe(true);
    expect(eventLimitsAudience({ excluded_role_ids: ["x"] })).toBe(true);
  });

  it("ignores is_mandatory when nobody else is invited", () => {
    expect(
      eventRequiresAnyone({ is_mandatory: true, others_invited: false }),
    ).toBe(false);
    expect(eventRequiresAnyone({ required_role_ids: ["x"] })).toBe(true);
    expect(eventRequiresAnyone({ is_mandatory: true })).toBe(true);
  });
});

describe("attendanceToWire / attendanceFromEvent", () => {
  it("round-trips a mixed rule and drops roles equal to the default", () => {
    const wire = attendanceToWire({
      everyone: "optional",
      roles: { officer: "required", member: "optional", new: "not_invited" },
    });
    expect(wire).toEqual({
      is_mandatory: false,
      others_invited: true,
      required_role_ids: ["officer"],
      optional_role_ids: [],
      excluded_role_ids: ["new"],
      required_user_ids: [],
      optional_user_ids: [],
      excluded_user_ids: [],
    });
    expect(attendanceFromEvent(wire)).toEqual({
      everyone: "optional",
      roles: { officer: "required", new: "not_invited" },
      people: {},
    });
  });

  it("reads an older targeted row as officers-only", () => {
    expect(
      attendanceFromEvent({
        is_mandatory: true,
        required_role_ids: ["exec"],
        others_invited: false,
      }),
    ).toEqual({
      everyone: "not_invited",
      roles: { exec: "required" },
      people: {},
    });
  });
});

describe("describeAttendance", () => {
  const names: Record<string, string> = {
    exec: "Executive Board",
    new: "New Members",
    a: "A",
    b: "B",
    c: "C",
  };
  const name = (id: string) => names[id];

  it("says the default alone when no role differs", () => {
    expect(describeAttendance({ everyone: "required", roles: {} }, name)).toBe(
      "Required for everyone",
    );
  });

  it("names the roles set apart, then the default", () => {
    expect(
      describeAttendance(
        { everyone: "required", roles: { new: "not_invited" } },
        name,
      ),
    ).toBe("New Members not invited, everyone else required");
  });

  it("groups by answer, required first, and shortens past two", () => {
    expect(
      describeAttendance(
        {
          everyone: "optional",
          roles: {
            c: "required",
            a: "required",
            b: "required",
            new: "not_invited",
          },
        },
        name,
      ),
    ).toBe("A, B +1 required, New Members not invited, everyone else optional");
  });

  // Whoever everyone leaves out is named only once invited (#8816).
  it.each([
    [{}, "Optional for everyone"],
    [{ a: "optional" }, "Optional for everyone and A"],
    [{ exec: "required" }, "Executive Board required, everyone else optional"],
    [
      { exec: "required", a: "optional" },
      "Executive Board required, everyone else and A optional",
    ],
  ] as const)("names a role invited beside everyone: %o", (roles, line) => {
    expect(
      describeAttendance(
        {
          everyone: "optional",
          off: ["a", "b"],
          roles: { a: "not_invited", b: "not_invited", ...roles },
        },
        name,
      ),
    ).toBe(line);
  });

  it("says nobody else is invited for an invite-only audience", () => {
    expect(
      describeAttendance(
        {
          everyone: "not_invited",
          roles: { exec: "required", new: "optional" },
        },
        name,
      ),
    ).toBe(
      "Executive Board required, New Members optional, nobody else invited",
    );
  });

  it("says nobody is invited yet when nothing is", () => {
    expect(
      describeAttendance({ everyone: "not_invited", roles: {} }, name),
    ).toBe("Nobody invited yet");
  });
});

describe("attendanceRows", () => {
  const roles = [
    { id: "b", name: "Brothers" },
    { id: "a", name: "Alumni" },
    { id: "o", name: "Officers" },
    { id: "n", name: "New Members" },
  ];

  it("puts the roles set apart first, then the rest, each by name", () => {
    expect(
      attendanceRows(roles, ["o", "a"], "", "Removed role").map((r) => r.id),
    ).toEqual(["a", "o", "b", "n"]);
  });

  it("keeps a row for a role deleted since, so it can be reset", () => {
    expect(attendanceRows(roles, ["gone"], "", "Removed role")[0]).toEqual({
      id: "gone",
      name: "Removed role",
    });
  });

  it("matches every typed word", () => {
    expect(
      attendanceRows(roles, [], "new mem", "Removed role").map((r) => r.id),
    ).toEqual(["n"]);
  });

  it("offers a hidden role (Everyone, #4191) only once it is set apart", () => {
    const withEveryone = [
      ...roles,
      { id: "e", name: "Everyone", hidden: true },
    ];
    expect(
      attendanceRows(withEveryone, [], "", "Removed role").map((r) => r.id),
    ).toEqual(["a", "b", "n", "o"]);
    expect(
      attendanceRows(withEveryone, ["e"], "", "Removed role").map((r) => r.id),
    ).toEqual(["e", "a", "b", "n", "o"]);
  });
});

describe("attendanceChoices", () => {
  it("drops Required unless allowed or already held", () => {
    expect(attendanceChoices("optional", true)).toEqual([
      "required",
      "optional",
      "not_invited",
    ]);
    expect(attendanceChoices("optional", false)).toEqual([
      "optional",
      "not_invited",
    ]);
    expect(attendanceChoices("required", false)).toEqual([
      "required",
      "optional",
      "not_invited",
    ]);
  });
});

describe("attendanceOfRole", () => {
  it("reads a role's own answer, else the default", () => {
    const draft = {
      everyone: "optional" as const,
      roles: { o: "required" as const },
    };
    expect(attendanceOfRole(draft, "o")).toBe("required");
    expect(attendanceOfRole(draft, "b")).toBe("optional");
  });
});

describe("others_invited on a row written without it", () => {
  it("derives it from required_role_ids, the older meaning", () => {
    expect(eventOthersInvited({})).toBe(true);
    expect(eventOthersInvited({ others_invited: null })).toBe(true);
    expect(eventOthersInvited({ required_role_ids: ["o"] })).toBe(false);
    expect(
      eventOthersInvited({ required_role_ids: ["o"], others_invited: true }),
    ).toBe(true);
    expect(
      eventAttendanceFor({ is_mandatory: true, required_role_ids: ["o"] }, [
        "m",
      ]).status,
    ).toBe("not_invited");
  });

  it("is sent on create only when a null would read differently", () => {
    const wire = (others: boolean, required: string[] = []) => ({
      is_mandatory: false,
      others_invited: others,
      required_role_ids: required,
      optional_role_ids: [],
      excluded_role_ids: [],
    });
    expect(othersInvitedForCreate(wire(true))).toBeUndefined();
    expect(othersInvitedForCreate(wire(false, ["o"]))).toBeUndefined();
    expect(othersInvitedForCreate(wire(true, ["o"]))).toBe(true);
    expect(othersInvitedForCreate(wire(false))).toBe(false);
  });

  it("refuses a rule that invites nobody", () => {
    expect(
      attendanceInvitesNobody(
        attendanceToWire({ everyone: "not_invited", roles: {} }),
      ),
    ).toBe(true);
    expect(
      attendanceInvitesNobody(
        attendanceToWire({ everyone: "not_invited", roles: { o: "optional" } }),
      ),
    ).toBe(false);
  });
});

describe("tiers in Who's coming (Paul, 2026-11-22)", () => {
  const TIER = "11111111-2222-3333-4444-555555555555";
  const cabinet = attendanceTierEntry(TIER);

  it("spells a tier as an entry and reads it back", () => {
    expect(cabinet).toBe(`tier:${TIER}`);
    expect(attendanceTierIdOf(cabinet)).toBe(TIER);
    expect(attendanceTierIdOf("role-1")).toBeNull();
  });

  it("keeps the picks only when a list names a tier", () => {
    expect(
      splitAttendancePicks({
        required_role_ids: ["r1"],
        optional_role_ids: [],
        excluded_role_ids: null,
      }),
    ).toEqual({
      attendance_picks: null,
      required_role_ids: ["r1"],
      optional_role_ids: [],
      excluded_role_ids: null,
    });
    expect(
      splitAttendancePicks({
        required_role_ids: [cabinet, "r1"],
        optional_role_ids: [cabinet],
        excluded_role_ids: null,
      }),
    ).toEqual({
      attendance_picks: {
        required: [cabinet, "r1"],
        optional: [cabinet],
        not_invited: [],
      },
      required_role_ids: ["r1"],
      optional_role_ids: null,
      excluded_role_ids: null,
    });
  });

  it("opens the editor on the picks, not the expanded roles", () => {
    const fields = attendanceFieldsOf({
      others_invited: false,
      required_role_ids: ["r-president", "r-treasurer"],
      attendance_picks: { required: [cabinet], optional: [], not_invited: [] },
    });
    expect(attendanceFromEvent(fields)).toEqual({
      everyone: "not_invited",
      roles: { [cabinet]: "required" },
      people: {},
    });
  });

  it("names a tier in the summary", () => {
    const nameOf = attendanceEntryName(
      [{ id: "r1", name: "Treasurer" }],
      [{ id: TIER.toUpperCase(), name: "Cabinet" }],
    );
    expect(
      describeAttendance(
        { everyone: "not_invited", roles: { [cabinet]: "required" } },
        nameOf,
      ),
    ).toBe("Cabinet required, nobody else invited");
    expect(nameOf("r1")).toBe("Treasurer");
  });

  it("never lets a role off its tier: only answers at or above it", () => {
    const draft = {
      everyone: "optional" as const,
      roles: { [cabinet]: "optional" as const },
    };
    expect(attendanceFloorOf(draft, cabinet)).toBe("optional");
    expect(attendanceChoices("optional", true, "optional")).toEqual([
      "required",
      "optional",
    ]);
    // Raised above the tier, it is set apart; back to the tier's, it follows.
    const raised = withRole(draft, "r1", "required", cabinet);
    expect(raised.roles.r1).toBe("required");
    expect(withRole(raised, "r1", "optional", cabinet).roles).toEqual({
      [cabinet]: "optional",
    });
  });

  it("lowercases a tier sent in another case", () => {
    expect(
      splitAttendancePicks({
        required_role_ids: [`TIER:${TIER.toUpperCase()}`],
        optional_role_ids: null,
        excluded_role_ids: null,
      }).attendance_picks?.required,
    ).toEqual([cabinet]);
  });

  it("answers a role that follows its tier as the tier does", () => {
    const draft = {
      everyone: "optional" as const,
      roles: { [cabinet]: "required" as const },
    };
    expect(attendanceOfRole(draft, "r1", cabinet)).toBe("required");
    expect(attendanceOfRole(draft, "r1", null)).toBe("optional");
    expect(
      attendanceOfRole(
        { ...draft, roles: { ...draft.roles, r1: "not_invited" } },
        "r1",
        cabinet,
      ),
    ).toBe("required");
  });

  it("sends a tier through the wire as an entry", () => {
    expect(
      attendanceToWire({
        everyone: "not_invited",
        roles: { [cabinet]: "required" },
      }),
    ).toMatchObject({ others_invited: false, required_role_ids: [cabinet] });
  });
});

describe("On the calendar only (#6098)", () => {
  const base = {
    everyone: "required" as const,
    roles: { exec: "optional" as const, pledges: "not_invited" as const },
  };

  it("is an answer on Everyone else, keeping only the roles left out", () => {
    const draft = withEveryoneAnswer(base, "calendar_only");
    expect(draft).toEqual({
      calendarOnly: true,
      everyone: "optional",
      roles: { pledges: "not_invited" },
      people: {},
    });
    expect(everyoneAnswer(draft)).toBe("calendar_only");
    expect(roleAnswer(draft, "exec")).toBe("calendar_only");
    expect(roleAnswer(draft, "pledges")).toBe("not_invited");
  });

  it("goes out as nobody required and nothing Required or Optional", () => {
    const draft = withEveryoneAnswer(base, "calendar_only");
    expect(attendanceToWire(draft)).toEqual({
      is_mandatory: false,
      others_invited: true,
      required_role_ids: [],
      optional_role_ids: [],
      excluded_role_ids: ["pledges"],
      required_user_ids: [],
      optional_user_ids: [],
      excluded_user_ids: [],
    });
    expect(describeAttendance(draft, (id) => id)).toBe(
      "pledges not invited, everyone else on the calendar only",
    );
    expect(
      describeAttendance(
        withEveryoneAnswer(emptyAttendanceDraft(), "calendar_only"),
        () => undefined,
      ),
    ).toBe("On the calendar only for everyone");
  });

  it("reads back from a stored event", () => {
    expect(
      attendanceFromEvent({
        calendar_only: true,
        others_invited: true,
        excluded_role_ids: ["pledges"],
      }),
    ).toEqual({
      calendarOnly: true,
      everyone: "optional",
      roles: { pledges: "not_invited" },
      people: {},
    });
  });

  it("offers role rows only calendar only or Not invited while it holds", () => {
    const draft = withEveryoneAnswer(base, "calendar_only");
    const options = { allowRequired: true, calendarOnlyAllowed: true };
    expect(
      attendanceAnswerChoices(draft, { kind: "everyone" }, options),
    ).toEqual(["required", "optional", "calendar_only", "not_invited"]);
    expect(
      attendanceAnswerChoices(
        draft,
        { kind: "role", current: "calendar_only" },
        options,
      ),
    ).toEqual(["calendar_only", "not_invited"]);
    expect(
      attendanceAnswerChoices(
        base,
        { kind: "everyone" },
        {
          ...options,
          calendarOnlyAllowed: false,
        },
      ),
    ).toEqual(["required", "optional", "not_invited"]);
  });

  it("offers only Not invited under a tier that is left out", () => {
    const draft = withEveryoneAnswer(
      { everyone: "optional", roles: { "tier:cab": "not_invited" } },
      "calendar_only",
    );
    expect(
      attendanceAnswerChoices(
        draft,
        { kind: "role", current: "not_invited" },
        {
          allowRequired: true,
          calendarOnlyAllowed: true,
          floor: "not_invited",
        },
      ),
    ).toEqual(["not_invited"]);
  });

  it("leaves calendar only for an ordinary answer with the left-out roles kept", () => {
    const draft = withEveryoneAnswer(
      withEveryoneAnswer(base, "calendar_only"),
      "optional",
    );
    expect(draft).toEqual({
      everyone: "optional",
      roles: { pledges: "not_invited" },
      people: {},
    });
    expect(
      withRoleAnswer(
        withEveryoneAnswer(base, "calendar_only"),
        "exec",
        "not_invited",
      ).roles,
    ).toEqual({ pledges: "not_invited", exec: "not_invited" });
  });
});

describe("people one by one (#6304)", () => {
  const cabinetOptional = {
    others_invited: false,
    is_mandatory: false,
    optional_role_ids: ["cabinet"],
  };

  it("lets a person's own answer beat every role's", () => {
    const event = {
      ...cabinetOptional,
      required_user_ids: ["alex"],
      excluded_user_ids: ["sam"],
      optional_user_ids: ["guest"],
    };
    // Three of Cabinet required, the rest optional (Paul, 2026-11-30).
    expect(eventAttendanceFor(event, ["cabinet"], "alex")).toEqual({
      status: "required",
      byRole: true,
      held: true,
    });
    expect(eventAttendanceFor(event, ["cabinet"], "kim").status).toBe(
      "optional",
    );
    // One member of an invited role left out.
    expect(eventAttendanceFor(event, ["cabinet"], "sam").status).toBe(
      "not_invited",
    );
    // A guest outside the invited roles is asked.
    expect(eventAttendanceFor(event, ["member"], "guest").status).toBe(
      "optional",
    );
    expect(eventAttendanceFor(event, ["member"], "other").status).toBe(
      "not_invited",
    );
    // No member in hand reads the roles alone.
    expect(eventAttendanceFor(event, ["cabinet"], null).status).toBe(
      "optional",
    );
  });

  it("counts named people in the audience and requirement checks", () => {
    expect(eventLimitsAudience({ excluded_user_ids: ["sam"] })).toBe(true);
    expect(eventLimitsAudience({ optional_user_ids: ["sam"] })).toBe(false);
    expect(eventRequiresAnyone({ required_user_ids: ["alex"] })).toBe(true);
    expect(eventRequiresAnyone({ optional_user_ids: ["alex"] })).toBe(false);
    expect(
      attendanceInvitesNobody(
        attendanceToWire(
          withPerson(
            { everyone: "not_invited", roles: {} },
            "guest",
            "optional",
          ),
        ),
      ),
    ).toBe(false);
  });

  it("round-trips through the wire and back into a draft", () => {
    const draft = withPerson(
      withPerson(
        withPerson(emptyAttendanceDraft(), "alex", "required"),
        "sam",
        "not_invited",
      ),
      "kim",
      "optional",
    );
    const wire = attendanceToWire(draft);
    expect(wire).toMatchObject({
      required_user_ids: ["alex"],
      optional_user_ids: ["kim"],
      excluded_user_ids: ["sam"],
    });
    expect(attendanceFromEvent(wire).people).toEqual({
      alex: "required",
      kim: "optional",
      sam: "not_invited",
    });
    // Off the list, they follow their roles again.
    expect(withPerson(draft, "alex", null).people).toEqual({
      kim: "optional",
      sam: "not_invited",
    });
  });

  it("names people after the roles in their answer", () => {
    const draft = withPerson(
      withPerson(
        { everyone: "not_invited", roles: { cabinet: "optional" } },
        "alex",
        "required",
      ),
      "sam",
      "not_invited",
    );
    const people: Record<string, string> = { alex: "Alex Kim", sam: "Sam Lee" };
    expect(
      describeAttendance(
        draft,
        (id) => (id === "cabinet" ? "Cabinet" : undefined),
        (id) => people[id],
      ),
    ).toBe(
      "Alex Kim required, Cabinet optional, Sam Lee not invited, nobody else invited",
    );
    expect(
      describeAttendance(
        withPerson(emptyAttendanceDraft(), "alex", "required"),
        () => undefined,
        (id) => people[id],
      ),
    ).toBe("Alex Kim required, everyone else optional");
  });

  it("keeps only the people left out on the calendar only", () => {
    const draft = withEveryoneAnswer(
      withPerson(
        withPerson(emptyAttendanceDraft(), "alex", "required"),
        "sam",
        "not_invited",
      ),
      "calendar_only",
    );
    expect(draft.people).toEqual({ sam: "not_invited" });
    expect(withPerson(draft, "alex", "required").people).toEqual({
      sam: "not_invited",
    });
    expect(personAnswerChoices(draft, "not_invited", true)).toEqual([
      "not_invited",
    ]);
    expect(attendanceToWire(draft)).toMatchObject({
      required_user_ids: [],
      optional_user_ids: [],
      excluded_user_ids: ["sam"],
    });
  });

  it("reads the people lists off a loose row", () => {
    expect(
      attendanceFieldsOf({
        required_user_ids: ["alex", 3],
        excluded_user_ids: null,
      }),
    ).toMatchObject({ required_user_ids: ["alex"], excluded_user_ids: null });
  });
});

describe("peopleForCreate (#6304)", () => {
  it("sends only the lists that name someone", () => {
    const wire = attendanceToWire(
      withPerson(emptyAttendanceDraft(), "alex", "required"),
    );
    expect(peopleForCreate(wire)).toEqual({ required_user_ids: ["alex"] });
    expect(peopleForCreate(attendanceToWire(emptyAttendanceDraft()))).toEqual(
      {},
    );
  });
});

describe("whom Everyone leaves out (#8816)", () => {
  const roles = [
    { id: "actives", system_key: "MEMBER" },
    { id: "grads", system_key: "ALUMNI", included_in_events: false },
    { id: "abroad", included_in_events: false },
    { id: "cabinet" },
  ];
  const off = attendanceOffEntries(roles);
  /** A new event for everyone as the API stores it. */
  const stored = {
    is_mandatory: true,
    others_invited: true,
    excluded_role_ids: ["grads", "abroad"],
    no_base_role: "not_invited",
    base_role_ids: ["actives", "grads"],
    unheld_role_ids: [],
  };

  it("reads who is left out off the event alone", () => {
    const status = (held: string[]) =>
      eventAttendanceFor(stored, held, null).status;
    expect(status(["actives"])).toBe("required");
    expect(status(["grads"])).toBe("not_invited");
    expect(status(["actives", "abroad"])).toBe("not_invited");
    expect(status(["cabinet"])).toBe("not_invited");
    expect(status([])).toBe("not_invited");
    expect(eventLimitsAudience(stored)).toBe(true);
  });

  it("reaches them when the event names their role or them", () => {
    const named = {
      ...stored,
      required_role_ids: ["cabinet"],
      optional_user_ids: ["sam"],
    };
    expect(eventAttendanceFor(named, ["grads", "cabinet"], null).status).toBe(
      "required",
    );
    expect(eventAttendanceFor(named, ["cabinet"], null).status).toBe(
      "required",
    );
    expect(eventAttendanceFor(named, ["grads"], "sam").status).toBe("optional");
  });

  it("shows an older event to Alumni and holds them to nothing", () => {
    const older = {
      is_mandatory: true,
      others_invited: true,
      unheld_role_ids: ["grads"],
    };
    expect(eventAttendanceFor(older, ["grads"], null)).toEqual({
      status: "optional",
      byRole: false,
      held: false,
    });
    // With another role that isn't named, too; and named, they are held.
    expect(eventAttendanceFor(older, ["grads", "cabinet"], null).held).toBe(
      false,
    );
    expect(
      eventAttendanceFor(
        { ...older, required_role_ids: ["cabinet"] },
        ["grads", "cabinet"],
        null,
      ),
    ).toEqual({ status: "required", byRole: true, held: true });
    // No base role asks nothing new of an older event.
    expect(eventAttendanceFor(older, [], null).status).toBe("required");
    expect(eventLimitsAudience(older)).toBe(false);
  });

  it("starts a new event with them not invited", () => {
    const draft = emptyAttendanceDraft(off);
    expect(draft.roles).toEqual({
      grads: "not_invited",
      abroad: "not_invited",
      "no-base-role": "not_invited",
    });
    expect(attendanceToWire(draft)).toEqual({
      is_mandatory: false,
      others_invited: true,
      required_role_ids: [],
      optional_role_ids: [],
      excluded_role_ids: ["grads", "abroad"],
      required_user_ids: [],
      optional_user_ids: [],
      excluded_user_ids: [],
      no_base_role: "not_invited",
    });
    expect(describeAttendance(draft, (id) => id)).toBe("Optional for everyone");
  });

  it("sends an invitation that matches everyone's answer", () => {
    let draft = withRole(emptyAttendanceDraft(off), "grads", "optional");
    draft = withRole(draft, NO_BASE_ROLE_ENTRY, "optional");
    const wire = attendanceToWire(draft);
    expect(wire.optional_role_ids).toEqual(["grads"]);
    expect(wire.excluded_role_ids).toEqual(["abroad"]);
    expect(wire.no_base_role).toBe("optional");
    expect(
      describeAttendance(draft, (id) => (id === "grads" ? "Alumni" : id)),
    ).toBe("Optional for everyone, Alumni +1");
    // Required for everyone leaves them optional, and back again.
    const required = withEveryone(draft, "required");
    expect(required.roles.grads).toBe("optional");
    expect(withEveryone(required, "optional").roles.grads).toBe("optional");
    // Taken off again, they are left out rather than following everyone.
    expect(withRole(draft, "grads", null).roles.grads).toBe("not_invited");
  });

  it("drops them while only some are invited, and leaves them out again after", () => {
    const draft = emptyAttendanceDraft(off);
    const narrowed = withEveryone(draft, "not_invited");
    expect(narrowed.roles).toEqual({});
    expect(attendanceInvitesNobody(attendanceToWire(narrowed))).toBe(true);
    expect(withEveryone(narrowed, "optional").roles).toEqual(draft.roles);
  });

  it("keeps an invitation on the calendar only", () => {
    const draft = withEveryoneAnswer(
      withRole(emptyAttendanceDraft(off), "grads", "required"),
      "calendar_only",
    );
    const wire = attendanceToWire(draft);
    expect(wire.optional_role_ids).toEqual(["grads"]);
    expect(wire.excluded_role_ids).toEqual(["abroad"]);
    const back = attendanceFromEvent(
      { ...wire, calendar_only: true, base_role_ids: ["actives"] },
      off,
    );
    expect(attendanceToWire(back)).toEqual(wire);
  });

  it("keeps someone invited by name on the calendar only, since Everyone may leave them out", () => {
    const draft = withEveryoneAnswer(
      withPerson(
        withPerson(emptyAttendanceDraft(off), "alex", "required"),
        "sam",
        "not_invited",
      ),
      "calendar_only",
    );
    const wire = attendanceToWire(draft);
    expect(wire).toMatchObject({
      required_user_ids: [],
      optional_user_ids: ["alex"],
      excluded_user_ids: ["sam"],
    });
    const event = { ...wire, calendar_only: true, base_role_ids: ["actives"] };
    expect(eventAttendanceFor(event, ["grads"], "alex").status).toBe(
      "optional",
    );
    expect(attendanceToWire(attendanceFromEvent(event, off))).toEqual(wire);
    expect(
      describeAttendance(
        withPerson(draft, "sam", null),
        () => undefined,
        () => "Alex Kim",
      ),
    ).toBe("On the calendar only for everyone and Alex Kim");
  });

  it("reads a stored event back, keeping an invitation", () => {
    const event = {
      ...stored,
      is_mandatory: false,
      optional_role_ids: ["grads"],
      excluded_role_ids: ["abroad"],
    };
    const draft = attendanceFromEvent(event, off);
    expect(draft.roles).toEqual({
      grads: "optional",
      abroad: "not_invited",
      "no-base-role": "not_invited",
    });
    expect(draft.off).toEqual(off);
  });

  it("leaves an older event for everyone alone", () => {
    const older = { others_invited: true, unheld_role_ids: ["grads"] };
    const draft = attendanceFromEvent(older, off);
    expect(draft.roles).toEqual({});
    expect(draft.off).toBeUndefined();
    expect(attendanceToWire(draft).no_base_role).toBeUndefined();
  });

  it("follows the switches while the form is open, keeping what was picked", () => {
    const picked = withRole(emptyAttendanceDraft(off), "grads", "required");
    const later = withAttendanceOff(picked, ["grads", "cabinet"]);
    expect(later.roles).toEqual({
      grads: "required",
      cabinet: "not_invited",
    });
  });

  it("doesn't call an ordinary event set apart", () => {
    expect(eventSetsRolesApart(stored)).toBe(true);
    expect(eventSetsRolesApart(stored, off)).toBe(false);
    expect(
      eventSetsRolesApart({ ...stored, optional_role_ids: ["grads"] }, off),
    ).toBe(true);
  });
});

describe("attendanceSetApart (#8816)", () => {
  const off = ["grads", "abroad", NO_BASE_ROLE_ENTRY];

  it("drops whom Everyone leaves out anyway", () => {
    const draft = emptyAttendanceDraft(off);
    expect(attendanceSetApart(draft)).toEqual({
      ...draft,
      off: undefined,
      roles: {},
    });
  });

  it("keeps one invited anyway, and says it was", () => {
    const draft = withRole(emptyAttendanceDraft(off), "grads", "optional");
    const apart = attendanceSetApart(draft);
    expect(apart.off).toEqual(["grads"]);
    expect(apart.roles).toEqual({ grads: "optional" });
    // The form that opens it leaves out whom the switches say then.
    expect(withAttendanceOff(apart, off).roles).toEqual({
      grads: "optional",
      abroad: "not_invited",
      [NO_BASE_ROLE_ENTRY]: "not_invited",
    });
  });

  it("keeps a role left out by hand", () => {
    const draft = withRole(emptyAttendanceDraft(off), "exec", "not_invited");
    expect(attendanceSetApart(draft).roles).toEqual({ exec: "not_invited" });
  });
});
