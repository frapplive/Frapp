import { describe, expect, it } from "vitest";
import { findTimeCardView, findTimeNames } from "./find-time-card";
import type { FindTimePayload } from "./find-times";
import type { ChatMessage } from "./types";

// `npm test` runs in Los Angeles: these are 7 PM on the 2nd, 3rd and 4th.
const NOW = Date.parse("2026-11-30T20:00:00.000Z");
const CLOSES = "2026-12-02T12:00:00.000Z";
const AFTER = Date.parse(CLOSES) + 60_000;
const PAYLOAD: FindTimePayload = {
  title: "Formal planning",
  duration_minutes: 90,
  options: [
    { id: "a", starts_at: "2026-12-03T03:00:00.000Z" },
    { id: "b", starts_at: "2026-12-04T03:00:00.000Z" },
    { id: "c", starts_at: "2026-12-05T03:30:00.000Z" },
  ],
  closes_at: CLOSES,
  on_end: "make",
};
const PEOPLE = ["organizer", "u1", "u2", "me"];

/** Each person's answers, as "a:yes b:maybe". */
type Answers = Record<string, string>;

function draw(
  answers: Answers,
  over: Partial<Parameters<typeof findTimeCardView>[0]> & {
    card?: Partial<FindTimePayload>;
  } = {},
) {
  const { card, ...rest } = over;
  const payload = { ...PAYLOAD, ...card };
  const message = {
    sender_id: "organizer",
    _status: "confirmed",
    actions: Object.entries(answers).map(([user_id, said], i) => ({
      user_id,
      action_type: "availability",
      created_at: `2026-11-30T10:0${i}:00Z`,
      payload: {
        answers: Object.fromEntries(
          said.split(" ").map((each) => each.split(":")),
        ),
      },
    })),
  } as unknown as ChatMessage;
  return findTimeCardView({
    message,
    payload,
    viewerId: "organizer",
    readerIds: PEOPLE,
    canAct: true,
    canManageChannels: false,
    canCreateEvents: true,
    now: NOW,
    ...rest,
  });
}

const ALL_YES: Answers = {
  organizer: "a:yes b:yes",
  u1: "a:yes b:maybe",
  u2: "a:yes",
  me: "a:maybe c:no",
};

describe("a Find a time card", () => {
  it("says how long it runs and on whose clock", () => {
    const view = draw({});
    expect(view.type).toBe("Find a time");
    expect(view.facts).toBe("1.5 hours · PST");
    expect(draw({}, { card: { duration_minutes: 45 } }).facts).toBe(
      "45 min · PST",
    );
    expect(draw({}, { card: { duration_minutes: 150 } }).facts).toBe(
      "2.5 hours · PST",
    );
  });

  it("gives each time a day, a clock time, its counts and its bar", () => {
    const rows = draw(ALL_YES, { viewerId: "me" }).rows;
    expect(rows[0]).toEqual({
      id: "a",
      day: "Wednesday, December 2",
      time: "7 PM",
      counts: "3 yes, 1 if needed",
      yesShare: 0.75,
      maybeShare: 0.25,
      mine: "maybe",
      label: "Wednesday, December 2 · 7:00 – 8:30 PM",
      makeLabel: null,
    });
    expect(rows[1]!.counts).toBe("1 yes, 1 if needed");
    expect(rows[1]!.mine).toBeNull();
    expect(rows[2]).toMatchObject({ time: "7:30 PM", counts: "Nobody yet" });
    expect(draw({}).rows[0]!.counts).toBe("No answers yet");
  });

  it("never draws a bar past its end when more answered than are here now", () => {
    const row = draw(ALL_YES, { readerIds: ["me"] }).rows[0]!;
    expect(row.yesShare + row.maybeShare).toBe(1);
  });

  it("counts who has answered, and says when it ends", () => {
    expect(draw({}).footer).toBe(
      "No one has answered yet · Ends Wednesday at 4 AM",
    );
    expect(draw({ u1: "a:yes" }).footer).toBe(
      "1 of 4 answered · Ends Wednesday at 4 AM",
    );
    expect(draw(ALL_YES).footer).toBe(
      "Everyone answered · Ends Wednesday at 4 AM",
    );
    expect(
      draw({ u1: "a:yes" }, { card: { closes_at: undefined } }).footer,
    ).toBe("1 of 4 answered · No end date");
    // Not known yet who is here.
    expect(draw({ u1: "a:yes" }, { readerIds: null }).footer).toBe(
      "1 person answered · Ends Wednesday at 4 AM",
    );
    // Someone who answered and left isn't one of the four.
    expect(draw({ gone: "a:yes", u1: "a:no" }).footer).toBe(
      "1 of 4 answered · Ends Wednesday at 4 AM",
    );
  });

  it("says it is closed, and what tied", () => {
    expect(draw({}, { now: AFTER }).footer).toBe("No one answered · Closed");
    expect(draw({ u1: "a:yes" }, { now: AFTER }).footer).toBe(
      "1 of 4 answered · Closed",
    );
    expect(draw({ u1: "a:yes b:yes" }, { now: AFTER }).footer).toBe(
      "1 of 4 answered · Closed · 2 times tied",
    );
    expect(draw(ALL_YES, { now: AFTER }).footer).toBe("Everyone answered");
  });

  it("takes answers only while it is open and the conversation takes them", () => {
    expect(draw({}).canAnswer).toBe(true);
    expect(draw({}, { now: AFTER }).canAnswer).toBe(false);
    expect(draw({}, { canAct: false }).canAnswer).toBe(false);
    expect(draw({}, { viewerId: null }).canAnswer).toBe(false);
  });

  it("becomes its event once one is made", () => {
    const view = draw(ALL_YES, {
      now: AFTER,
      card: { closed_at: CLOSES, scheduled_option_id: "a", event_id: "ev" },
    });
    expect(view.type).toBe("Find a time · Scheduled");
    expect(view.made).toEqual({
      eventId: "ev",
      when: "Wednesday, December 2 · 7:00 – 8:30 PM",
      counts: "3 yes, 1 if needed",
    });
    expect(view.ask).toBeNull();
    expect(view.rows.map((row) => row.makeLabel)).toEqual(
      view.rows.map(() => null),
    );
  });
});

describe("making the event by hand", () => {
  /** What an opened time links to. */
  const link = (over: Parameters<typeof draw>[1] = {}, row = 0) =>
    draw(ALL_YES, over).rows[row]!.makeLabel;

  it("is offered to whoever may make it, open or closed", () => {
    const officer = { viewerId: "me", canManageChannels: true };
    expect(link()).toBe("Make the event now");
    expect(link({ viewerId: "me" })).toBeNull();
    expect(link(officer)).toBe("Make the event now");
    expect(link({ ...officer, now: AFTER, card: { on_end: "ask" } })).toBe(
      "Make the event",
    );
    expect(link({ canCreateEvents: false })).toBeNull();
    expect(link({ canAct: false })).toBeNull();
  });

  it("isn't offered twice for the time the card asks about", () => {
    const view = draw(ALL_YES, { now: AFTER, card: { on_end: "ask" } });
    expect(view.ask).toEqual({ kind: "make", optionId: "a" });
    expect(view.rows.map((row) => row.makeLabel)).toEqual([
      null,
      ...view.rows.slice(1).map(() => "Use this time instead"),
    ]);
  });

  it("isn't offered while the server is making it", () => {
    expect(link({ now: AFTER })).toBeNull();
    expect(link({ now: AFTER }, 1)).toBeNull();
    const late = { now: Date.parse(CLOSES) + 16 * 60_000 };
    expect(draw(ALL_YES, late).ask).toEqual({ kind: "make", optionId: "a" });
    expect(link(late, 1)).toBe("Use this time instead");
  });
});

describe("what the organizer is asked", () => {
  const ask = (answers: Answers, over: Parameters<typeof draw>[1] = {}) =>
    draw(answers, { now: AFTER, card: { on_end: "ask" }, ...over }).ask;

  it("is the time that won, once answers are in", () => {
    expect(ask(ALL_YES)).toEqual({ kind: "make", optionId: "a" });
    expect(ask(ALL_YES, { now: NOW })).toBeNull();
  });

  it("is only theirs", () => {
    expect(
      ask(ALL_YES, { viewerId: "me", canManageChannels: true }),
    ).toBeNull();
  });

  it("is each time that tied, or that nobody said yes to", () => {
    expect(ask({ u1: "a:yes b:yes" })).toEqual({
      kind: "pick",
      times: [
        { optionId: "a", label: "7 PM on Wednesday, December 2" },
        { optionId: "b", label: "7 PM on Thursday, December 3" },
      ],
    });
    expect(ask({ u1: "c:maybe b:no" })).toEqual({
      kind: "pick",
      times: [{ optionId: "c", label: "7:30 PM on Friday, December 4" }],
    });
  });

  it("is each time when nobody could make any", () => {
    expect(ask({ u1: "a:no" })).toMatchObject({
      times: [{ optionId: "a" }, { optionId: "b" }, { optionId: "c" }],
    });
  });

  it("is only between times still ahead, and nothing once they have all gone", () => {
    const later = Date.parse("2026-12-03T04:00:00Z");
    const offered = { kind: "pick", times: [{ optionId: "b" }] };
    // The time that won has gone, and of two that tied, one has.
    expect(ask(ALL_YES, { now: later })).toMatchObject(offered);
    expect(ask({ u1: "a:yes b:yes" }, { now: later })).toMatchObject(offered);
    expect(
      draw({ u1: "a:yes b:yes" }, { now: later, card: { on_end: "ask" } })
        .footer,
    ).toBe("1 of 4 answered · Closed");
    expect(
      ask(ALL_YES, { now: Date.parse("2026-12-06T00:00:00Z") }),
    ).toBeNull();
  });

  it("leaves the year to the time's own row", () => {
    const card = {
      on_end: "ask" as const,
      options: [{ id: "a", starts_at: "2027-01-14T02:30:00.000Z" }],
    };
    const view = draw({}, { now: AFTER, card });
    expect(view.rows[0]!.day).toBe("Wednesday, January 13, 2027");
    expect(view.ask).toEqual({
      kind: "pick",
      times: [{ optionId: "a", label: "6:30 PM on Wednesday, January 13" }],
    });
  });

  it("waits while the event is being made, then asks if it never was", () => {
    const make = (over: Parameters<typeof draw>[1]) =>
      ask(ALL_YES, { card: { on_end: "make" }, ...over });
    expect(make({})).toBeNull();
    expect(make({ now: Date.parse(CLOSES) + 16 * 60_000 })).not.toBeNull();
    // The server has done its part: it could not decide.
    expect(make({ card: { on_end: "make", ended_at: CLOSES } })).not.toBeNull();
  });

  it("is asked of a card from before there was a choice", () => {
    expect(ask(ALL_YES, { card: { on_end: undefined } })).toEqual({
      kind: "make",
      optionId: "a",
    });
  });
});

describe("who said what for one time", () => {
  const names: Record<string, string> = {
    u1: "Jo",
    u2: "Sam",
    organizer: "Kai",
  };
  const nameOf = (id: string) => names[id] ?? id;

  it("names each answer's people, You first, then who hasn't said", () => {
    const card = draw({ u1: "a:yes", me: "a:yes", u2: "a:no b:yes" });
    expect(findTimeNames(card, "a", PEOPLE, "me", nameOf)).toEqual([
      { label: "Yes", names: "You and Jo" },
      { label: "No", names: "Sam" },
      { label: "No answer yet", names: "Kai" },
    ]);
    expect(findTimeNames(card, "a", null, "me", nameOf)).toHaveLength(2);
  });

  it("promises no more answers once it has closed", () => {
    const card = draw({ u1: "a:yes b:no" }, { now: AFTER });
    expect(card.rows.map((row) => row.counts)).toEqual([
      "1 yes",
      "Nobody",
      "No answers",
    ]);
    expect(findTimeNames(card, "a", ["u1", "u2"], "me", nameOf)).toEqual([
      { label: "Yes", names: "Jo" },
      { label: "No answer", names: "Sam" },
    ]);
  });

  it("counts the rest of a long list", () => {
    const many = Array.from({ length: 50 }, (_, i) => `Member ${i + 1}`);
    const [line] = findTimeNames(draw({}), "a", many, null, nameOf);
    expect(line!.names).toMatch(/^Member 1, .+, Member 8 and 42 more$/);
  });
});
