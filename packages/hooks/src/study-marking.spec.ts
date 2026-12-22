import { describe, expect, it } from "vitest";
import type { StudyOwed, StudyWeekRead } from "./study-hours";
import {
  studyMarkedHere,
  studyMarkMenu,
  studyMarking,
  studyMarkingGroups,
  studyMarkingLine,
  studyStanding,
} from "./study-marking";
import { attendancePersonFixture as person } from "./take-attendance-fixtures";

/**
 * Marking hours at a study event (#8758), which web and the phone both draw:
 * the amounts beside a name, who owes hours first, and a row's quiet line.
 */

/** Wednesday, January 20, 2027. */
const NOW = new Date(2027, 0, 20, 12);

const owes = (id: string, owed: Partial<StudyOwed> = {}) => ({
  user_id: id,
  display_name: id,
  avatar_url: null,
  owed: {
    kind: "weekly" as const,
    minutes: 180,
    due_on: null,
    done_minutes: 112,
    ...owed,
  },
  sessions: [],
});
const week = (...members: StudyWeekRead["members"]): StudyWeekRead => ({
  week_start: "2027-01-17",
  members,
});
const marking = (read: StudyWeekRead | null, thisWeek = true, minutes = 120) =>
  studyMarking(minutes, read, thisWeek, NOW);

describe("the amounts beside a name", () => {
  const menu = (minutes: number | null, session = 120, invited = true) =>
    studyMarkMenu(marking(null, true, session), { minutes, invited });
  const labels = (rows: ReturnType<typeof menu>) =>
    rows.map((row) => (row.checked ? `✓ ${row.label}` : row.label));

  it("offers every half hour up to the whole session, the one given ticked", () => {
    expect(labels(menu(120))).toEqual([
      "30 minutes",
      "1 hour",
      "1 hour 30 minutes",
      "✓ 2 hours",
    ]);
    expect(labels(menu(60))).toContain("✓ 1 hour");
    // A session that isn't a round length still gives all of itself.
    expect(labels(menu(50, 50))).toEqual(["30 minutes", "✓ 50 minutes"]);
  });

  it("lists an amount given before the event's times changed, in its place", () => {
    expect(labels(menu(75))).toEqual([
      "30 minutes",
      "1 hour",
      "✓ 1 hour 15 minutes",
      "1 hour 30 minutes",
      "2 hours",
    ]);
    // Longer than the session is now.
    expect(labels(menu(150))).toEqual([
      "30 minutes",
      "1 hour",
      "1 hour 30 minutes",
      "2 hours",
      "✓ 2 hours 30 minutes",
    ]);
  });

  it("ticks none for a mark that gave no hours", () => {
    expect(labels(menu(null))).toEqual([
      "30 minutes",
      "1 hour",
      "1 hour 30 minutes",
      "2 hours",
    ]);
  });

  it("offers someone no longer invited no other amount", () => {
    expect(menu(120, 120, false)).toEqual([]);
  });
});

describe("what stands beside a name", () => {
  const given = { minutes: 120, length: "2 hours" };
  const itself = { checkedIn: true };

  it.each([
    ["the hours a host gave", person("Amy", "PRESENT", given), "2 hours", true],
    [
      "the hours of someone late",
      person("Amy", "LATE", given),
      "2 hours",
      true,
    ],
    // Before the event counted hours, a host's own, or from another list.
    ["Here with no hours", person("Amy", "PRESENT"), "Here", false],
    ["Late with no hours", person("Amy", "LATE"), "Late", false],
    ["Excused", person("Amy", "EXCUSED"), "Excused", false],
    [
      "a check-in by someone no longer invited, which can still be cleared",
      person("Amy", "PRESENT", { ...itself, invited: false }),
      "Here",
      false,
    ],
  ])("is %s", (_what, someone, text, hours) => {
    expect(studyStanding(someone)).toEqual({ text, hours });
  });

  it.each([
    ["nobody has marked them", person("Amy")],
    ["they only checked themselves in", person("Amy", "PRESENT", itself)],
    ["they checked themselves in late", person("Amy", "LATE", itself)],
  ])("is the one press, Here, while %s", (_what, someone) => {
    expect(studyStanding(someone)).toBeNull();
  });

  it("counts as here whoever a host marked Here or Late, hours or none", () => {
    expect(
      [
        person("given", "PRESENT", given),
        person("here", "PRESENT"),
        person("late", "LATE"),
        person("excused", "EXCUSED"),
        person("checked in", "PRESENT", itself),
        person("nobody"),
      ]
        .filter(studyMarkedHere)
        .map(({ userId }) => userId),
    ).toEqual(["given", "here", "late"]);
  });
});

describe("who owes hours, above everyone else", () => {
  const people = [person("Amy"), person("Ben"), person("Cal")];
  const grouped = (study: ReturnType<typeof marking>, list = people) =>
    studyMarkingGroups(list, study).map((group) => [
      group.title,
      group.people.map((one) => one.userId),
    ]);

  it("puts them first, each group in the roll call's order", () => {
    expect(grouped(marking(week(owes("Cal"), owes("Amy"))))).toEqual([
      ["Owe hours this week", ["Amy", "Cal"]],
      ["Everyone else", ["Ben"]],
    ]);
  });

  it("says that week for an event in another one", () => {
    expect(grouped(marking(week(owes("Amy")), false))[0]![0]).toBe(
      "Owe hours that week",
    );
  });

  it("is one list with no heading where there is nothing to tell apart", () => {
    const one = [[null, ["Amy", "Ben", "Cal"]]];
    // A host who doesn't manage study hours isn't told who owes them.
    expect(grouped(marking(null))).toEqual(one);
    expect(grouped(marking(week()))).toEqual(one);
    // Whoever owes hours isn't at this event.
    expect(grouped(marking(week(owes("Dov"))))).toEqual(one);
  });

  it("has no Everyone else when everyone here owes hours", () => {
    expect(
      grouped(marking(week(owes("Amy"))), [person("Amy")]).map(
        ([title]) => title,
      ),
    ).toEqual(["Owe hours this week"]);
  });
});

describe("a row's line", () => {
  const wait = { text: "Asked to be excused · Away", tone: "warn" } as const;

  it("says how far along someone who owes hours is", () => {
    const study = marking(week(owes("Amy")));
    expect(studyMarkingLine(person("Amy"), study)).toEqual({
      text: "1.8 of 3 hours",
      tone: "muted",
    });
    expect(studyMarkingLine(person("Ben"), study)).toBeNull();
    expect(
      studyMarkingLine(person("Amy"), marking(week(owes("Amy")), false))?.text,
    ).toBe("1.8 of 3 hours");
    expect(
      studyMarkingLine(
        person("Amy"),
        marking(
          week(
            owes("Amy", { kind: "once", due_on: "2027-01-31", minutes: 360 }),
          ),
        ),
      )?.text,
    ).toBe("1.8 of 6 hours by Sunday, January 31");
  });

  it("says a day just past New Year without its year", () => {
    const december = new Date(2026, 11, 22, 12);
    const owed = owes("Amy", {
      kind: "once",
      due_on: "2027-01-09",
      minutes: 360,
    });
    expect(
      studyMarkingLine(
        person("Amy"),
        studyMarking(120, week(owed), true, december),
      )?.text,
    ).toBe("1.8 of 6 hours by Saturday, January 9");
  });

  it("keeps an excuse that waits, in its tone, after what they owe", () => {
    const study = marking(week(owes("Amy")));
    expect(
      studyMarkingLine(person("Amy", null, { line: wait }), study),
    ).toEqual({
      text: "1.8 of 3 hours · Asked to be excused · Away",
      tone: "warn",
    });
    expect(studyMarkingLine(person("Ben", null, { line: wait }), study)).toBe(
      wait,
    );
  });

  it("says who isn't on the event's list any more, hours or none", () => {
    const line = {
      text: "No longer on this event's list · Marked here by you just now",
      tone: "muted",
    } as const;
    const gone = person("Ben", "PRESENT", {
      line,
      minutes: 120,
      length: "2 hours",
      invited: false,
    });
    expect(studyMarkingLine(gone, marking(null))).toBe(line);
  });

  it("leaves out who marked them once the hours beside the name say it", () => {
    const line = {
      text: "Marked here by you just now",
      tone: "muted",
    } as const;
    const marked = { line, minutes: 120, length: "2 hours" };
    expect(
      studyMarkingLine(person("Ben", "PRESENT", marked), marking(null)),
    ).toBeNull();
    expect(
      studyMarkingLine(
        person("Amy", "PRESENT", marked),
        marking(week(owes("Amy"))),
      )?.text,
    ).toBe("1.8 of 3 hours");
  });
});
