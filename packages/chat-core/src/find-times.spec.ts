import { describe, expect, it } from "vitest";
import {
  availabilityPayload,
  buildFindTimeMessage,
  canScheduleFindTime,
  castAvailability,
  findTimeDraftErrors,
  findTimeEventDraft,
  findTimeNotLinkedLine,
  findTimeNotLinkedToast,
  findTimeEyebrow,
  findTimeFooter,
  findTimeLeadLine,
  findTimeNamesLine,
  findTimeClosesAt,
  findTimeCloseSummary,
  FIND_TIME_CLOSE_CHOICES,
  leadingFindTimeOption,
  nextFindTimeStart,
  readFindTimePayload,
  tallyFindTime,
  type FindTimePayload,
} from "./find-times";
import {
  findTimeSchedule,
  handFindTimeSchedule,
  handedFindTimeSchedule,
} from "./find-time-schedule";
import type { ChatMessage } from "./types";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");

const payload: FindTimePayload = {
  title: "Formal planning",
  duration_minutes: 90,
  options: [
    { id: "a", starts_at: "2026-12-03T03:00:00.000Z" },
    { id: "b", starts_at: "2026-12-04T03:00:00.000Z" },
    { id: "c", starts_at: "2026-12-05T03:00:00.000Z" },
  ],
  closes_at: "2026-12-02T12:00:00.000Z",
};

function message(
  actions: { user: string; answers: unknown; at: string }[],
  extra: Partial<ChatMessage> = {},
): ChatMessage {
  return {
    id: "m1",
    sender_id: "organizer",
    kind: "find_time",
    _status: "confirmed",
    payload,
    actions: actions.map((a, i) => ({
      id: `act-${i}`,
      message_id: "m1",
      user_id: a.user,
      action_type: "availability",
      payload: { answers: a.answers },
      created_at: a.at,
    })),
    ...extra,
  } as unknown as ChatMessage;
}

describe("readFindTimePayload", () => {
  it("reads a stored card and drops what it can't read", () => {
    const read = readFindTimePayload({
      payload: {
        ...payload,
        options: [...payload.options, { id: "x", starts_at: "later" }, null],
        closed_at: "2026-12-01T00:00:00Z",
        closed_by: "organizer",
        scheduled_option_id: "b",
        event_id: "ev-1",
      },
    } as unknown as ChatMessage);
    expect(read?.options.map((o) => o.id)).toEqual(["a", "b", "c"]);
    expect(read?.event_id).toBe("ev-1");
    expect(read?.closed_by).toBe("organizer");
  });

  it("is null for a card with no times", () => {
    expect(
      readFindTimePayload({ payload: { title: "x", options: [] } } as never),
    ).toBeNull();
  });
});

describe("buildFindTimeMessage", () => {
  it("sorts the times, trims the text and gives each time an id", () => {
    const built = buildFindTimeMessage({
      title: "  Formal planning ",
      note: "  ",
      durationMinutes: 60,
      startsAt: [payload.options[2]!.starts_at, payload.options[0]!.starts_at],
      closesAt: null,
    });
    expect(built.content).toBe("Formal planning");
    expect(built.payload.note).toBeUndefined();
    expect(built.payload.closes_at).toBeUndefined();
    expect(built.payload.options.map((o) => o.starts_at)).toEqual([
      payload.options[0]!.starts_at,
      payload.options[2]!.starts_at,
    ]);
    expect(new Set(built.payload.options.map((o) => o.id)).size).toBe(2);
  });
});

describe("findTimeDraftErrors", () => {
  it("asks for a title and at least three future, distinct times", () => {
    const errors = findTimeDraftErrors(
      {
        title: " ",
        startsAt: [
          "2026-12-01T00:00:00.000Z",
          "2026-12-01T00:00:00.000Z",
          "2026-11-01T00:00:00.000Z",
          null,
        ],
      },
      NOW,
    );
    expect(errors.title).toBe("Add a title.");
    expect(errors.time).toEqual({
      1: "This time is already listed.",
      2: "Pick a time that hasn't passed.",
      3: "Pick a date and time.",
    });
    expect(errors.times).toBeUndefined();
    expect(
      findTimeDraftErrors(
        { title: "x", startsAt: ["2026-12-01T00:00:00.000Z"] },
        NOW,
      ).times,
    ).toBe("Propose at least 3 times.");
  });

  it("passes a good draft", () => {
    expect(
      findTimeDraftErrors(
        { title: "x", startsAt: payload.options.map((o) => o.starts_at) },
        NOW,
      ),
    ).toEqual({});
  });
});

describe("tallying and the card's lines", () => {
  const card = message([
    { user: "u1", answers: { a: "yes", b: "maybe" }, at: "2026-11-30T10:00Z" },
    { user: "me", answers: { a: "no", b: "yes" }, at: "2026-11-30T11:00Z" },
    {
      user: "u2",
      answers: { b: "yes", z: "yes", c: "sure" },
      at: "2026-11-30T09:00Z",
    },
    { user: "u3", answers: {}, at: "2026-11-30T09:30Z" },
  ]);
  const tally = tallyFindTime(card, payload, "me");

  it("counts by time and answer, in the order members first answered", () => {
    expect(tally.byOption.a).toEqual({ yes: ["u1"], maybe: [], no: ["me"] });
    expect(tally.byOption.b).toEqual({
      yes: ["u2", "me"],
      maybe: ["u1"],
      no: [],
    });
    expect(tally.byOption.c).toEqual({ yes: [], maybe: [], no: [] });
    // An emptied row doesn't count as answering.
    expect(tally.people).toBe(3);
    expect(tally.mine).toEqual({ a: "no", b: "yes" });
  });

  it("leads with the most yes, then if needed, then the earliest", () => {
    expect(leadingFindTimeOption(payload, tally)?.id).toBe("b");
    const tie = tallyFindTime(
      message([
        { user: "u1", answers: { a: "yes", c: "yes" }, at: "x" },
        { user: "u2", answers: { c: "maybe" }, at: "y" },
      ]),
      payload,
      null,
    );
    expect(leadingFindTimeOption(payload, tie)?.id).toBe("c");
    expect(
      leadingFindTimeOption(payload, tallyFindTime(message([]), payload, null)),
    ).toBeNull();
  });

  it("words the lead, eyebrow and footer", () => {
    expect(findTimeLeadLine(payload, tally)).toMatch(
      /^Leading: .+ · 2 yes, 1 if needed$/,
    );
    expect(findTimeEyebrow(payload, NOW)).toBe("Find a time");
    expect(findTimeEyebrow({ ...payload, closes_at: undefined }, NOW)).toBe(
      "Find a time · No end date",
    );
    expect(findTimeEyebrow(payload, Date.parse("2026-12-03T00:00Z"))).toBe(
      "Find a time · Closed",
    );
    expect(
      findTimeEyebrow(
        {
          ...payload,
          closed_at: "2026-12-01T00:00Z",
          scheduled_option_id: "b",
          event_id: "ev-1",
        },
        NOW,
      ),
    ).toBe("Find a time · Scheduled");
    expect(findTimeFooter(payload, tally, NOW)).toMatch(
      /^You answered 2 of 3 times · Ends /,
    );
    const others = tallyFindTime(card, payload, "nobody");
    expect(
      findTimeFooter({ ...payload, closes_at: undefined }, others, NOW),
    ).toBe("3 people answered");
  });

  it("names who answered, You first", () => {
    const names: Record<string, string> = {
      u1: "Ryan Castellano",
      u2: "Aaron Whitfield",
      u4: "Jo",
      u5: "Sam",
    };
    const nameOf = (id: string) => names[id] ?? id;
    expect(findTimeNamesLine(["u2", "me"], "me", nameOf)).toBe(
      "You and Aaron Whitfield",
    );
    expect(findTimeNamesLine(["u1", "u2", "u4", "u5"], "me", nameOf)).toBe(
      "Ryan Castellano, Aaron Whitfield, Jo and 1 more",
    );
    expect(findTimeNamesLine([], "me", nameOf)).toBe("");
  });
});

describe("answering", () => {
  it("sets an answer, and a second tap on it takes it back", () => {
    expect(availabilityPayload({ a: "no" }, "b", "yes")).toEqual({
      answers: { a: "no", b: "yes" },
    });
    expect(availabilityPayload({ a: "no", b: "yes" }, "b", "yes")).toEqual({
      answers: { a: "no" },
    });
    expect(availabilityPayload({ a: "no" }, "a", "maybe")).toEqual({
      answers: { a: "maybe" },
    });
  });

  it("builds a quick second tap on the first, until the card catches up", () => {
    const tally = tallyFindTime(message([]), payload, "me");
    const pending = { current: null };
    expect(castAvailability(tally, pending, "a", "yes", NOW)).toEqual({
      answers: { a: "yes" },
    });
    expect(castAvailability(tally, pending, "b", "no", NOW + 1_000)).toEqual({
      answers: { a: "yes", b: "no" },
    });
    // Ten seconds on, the card's own answers are the truth again.
    expect(castAvailability(tally, pending, "c", "yes", NOW + 20_000)).toEqual({
      answers: { c: "yes" },
    });
  });
});

describe("scheduling", () => {
  const card = message([]);
  it("is offered to the organizer or a channel manager who can make events", () => {
    expect(canScheduleFindTime(card, payload, "organizer", false, true)).toBe(
      true,
    );
    expect(canScheduleFindTime(card, payload, "organizer", false, false)).toBe(
      false,
    );
    expect(canScheduleFindTime(card, payload, "member", false, true)).toBe(
      false,
    );
    expect(canScheduleFindTime(card, payload, "officer", true, true)).toBe(
      true,
    );
    expect(
      canScheduleFindTime(
        card,
        { ...payload, scheduled_option_id: "a", event_id: "ev-1" },
        "organizer",
        false,
        true,
      ),
    ).toBe(false);
  });

  it("fills New event with the title, details and the time", () => {
    expect(
      findTimeEventDraft(
        { ...payload, note: "Bring ideas" },
        payload.options[1]!,
      ),
    ).toEqual({
      name: "Formal planning",
      description: "Bring ideas",
      startsAt: "2026-12-04T03:00:00.000Z",
      endsAt: "2026-12-04T04:30:00.000Z",
    });
  });
});

describe("form helpers", () => {
  it("sets a deadline from a close choice", () => {
    expect(findTimeClosesAt("1d", NOW)).toBe("2026-12-01T12:00:00.000Z");
    expect(findTimeClosesAt("never", NOW)).toBeNull();
    // The poll's choices, less an hour.
    expect(FIND_TIME_CLOSE_CHOICES.map((c) => c.id)).toEqual([
      "1d",
      "3d",
      "1w",
      "never",
    ]);
    expect(findTimeCloseSummary("3d")).toBe("Answers close in 3 days");
    expect(findTimeCloseSummary("never")).toBe("Answers don't close");
  });

  it("starts the first time tomorrow at 7 PM and walks a day on after that", () => {
    const first = nextFindTimeStart([], NOW);
    expect(first.getHours()).toBe(19);
    const second = nextFindTimeStart([first.toISOString()], NOW);
    expect(second.getTime() - first.getTime()).toBe(24 * 3_600_000);
  });
});

describe("findTimeSchedule (#7590)", () => {
  it("fills New event from the card and one time, on this device's clock", () => {
    const scheduled = findTimeSchedule(
      message([], {
        channel_id: "c1",
        payload: { ...payload, note: "Bring ideas" },
      } as Partial<ChatMessage>),
      "b",
      new Date(NOW),
    );
    // 2026-12-04T03:00Z is 7:00 PM on Dec 3 in Los Angeles (`npm test`'s
    // zone), and it runs 90 minutes.
    expect(scheduled?.template).toMatchObject({
      key: "find-time:m1:b",
      channelId: "c1",
      draft: {
        name: "Formal planning",
        description: "Bring ideas",
        date: "2026-12-03",
        startTime: "19:00",
        endTime: "20:30",
        endDate: "2026-12-03",
        allDay: false,
      },
    });
    expect(scheduled?.link).toEqual({
      channelId: "c1",
      messageId: "m1",
      optionId: "b",
      threadRootId: null,
    });
  });

  it("ends the next day for a time that runs past midnight, and keeps the card's thread", () => {
    const late = findTimeSchedule(
      message([], {
        channel_id: "c1",
        thread_root_id: "root",
        payload: {
          ...payload,
          options: [{ id: "z", starts_at: "2026-12-04T07:30:00.000Z" }],
        },
      } as Partial<ChatMessage>),
      "z",
      new Date(NOW),
    );
    expect(late?.template.draft).toMatchObject({
      date: "2026-12-03",
      startTime: "23:30",
      endTime: "01:00",
      endDate: "2026-12-04",
    });
    expect(late?.link.threadRootId).toBe("root");
  });

  it("is null for a time the card doesn't have, or a message that isn't one", () => {
    expect(findTimeSchedule(message([]), "nope")).toBeNull();
    expect(
      findTimeSchedule(
        { id: "x", channel_id: "c1", payload: null } as unknown as ChatMessage,
        "a",
      ),
    ).toBeNull();
  });

  it("hands a Schedule over beside its address, read back only under its key", () => {
    const scheduled = findTimeSchedule(message([]), "b", new Date(NOW))!;
    handFindTimeSchedule(scheduled);
    expect(handedFindTimeSchedule("find-time:m1:b")).toBe(scheduled);
    // Read, not taken: a second render reads it again.
    expect(handedFindTimeSchedule("find-time:m1:b")).toBe(scheduled);
    expect(handedFindTimeSchedule("find-time:m1:a")).toBeNull();
    expect(handedFindTimeSchedule(null)).toBeNull();
    handFindTimeSchedule(null);
    expect(handedFindTimeSchedule("find-time:m1:b")).toBeNull();
  });

  it("says where the event is when the link fails, in today's words", () => {
    expect(findTimeNotLinkedLine("Formal")).toBe(
      "Formal is on the calendar, but Find a time couldn't link to it.",
    );
    expect(findTimeNotLinkedToast("Formal")).toBe(
      "Couldn't link the event. Formal is on the calendar, but Find a time couldn't link to it.",
    );
  });
});
