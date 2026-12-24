import { describe, expect, it } from "vitest";
import {
  cardFacts,
  eventCardFacts,
  eventCardType,
  liveEventCard,
  drawnCardNote,
  type DrawnCard,
  pollCardFacts,
  pollCardType,
  readDrawnCard,
  readSharedRecord,
  taskCardFacts,
} from "./card-lines";
import { cardNote } from "./card-note";
import { recordMentionToken } from "@repo/validation";
import type { ChatMessage } from "./types";
import type { EventPayload } from "./integrations/payloads";
import type { PollPayload, PollTally } from "./polls";

const NOW = new Date(2026, 11, 1, 12, 0); // Tuesday, December 1

function event(overrides: Partial<EventPayload> = {}): EventPayload {
  return {
    event_id: "e1",
    name: "Power Point Night",
    start_time: new Date(2026, 11, 4, 20, 0).toISOString(),
    end_time: new Date(2026, 11, 4, 22, 0).toISOString(),
    location: "Chapter house",
    point_value: 5,
    is_mandatory: false,
    check_in_opens_minutes: 15,
    created_at: "",
    ...overrides,
  };
}

const POLL: PollPayload = {
  question: "formal date",
  options: [
    { id: "a", label: "april 11" },
    { id: "b", label: "april 18" },
  ],
  closes_at: new Date(2026, 11, 7, 21, 0).toISOString(),
};

function tally(voters: number): PollTally {
  return { byOption: {}, total: voters, voters, myVotes: [] };
}

describe("cardFacts", () => {
  it("joins the facts there are with a middle dot", () => {
    expect(cardFacts("a", null, "", false, undefined, "b")).toBe("a · b");
  });
});

describe("the event card's lines", () => {
  it("names the type when there is one", () => {
    expect(eventCardType("Brotherhood")).toBe("Event · Brotherhood");
    expect(eventCardType(null)).toBe("Event");
    expect(eventCardType("  ")).toBe("Event");
  });

  it("says when, where and the points", () => {
    expect(eventCardFacts(event(), NOW)).toBe(
      "Friday · 8:00 – 10:00 PM · Chapter house · 5 points",
    );
  });

  it("leaves out a place and points it doesn't have", () => {
    expect(eventCardFacts(event({ location: null, point_value: 0 }), NOW)).toBe(
      "Friday · 8:00 – 10:00 PM",
    );
  });

  it("takes the event's edits over the snapshot", () => {
    const card = liveEventCard(event(), {
      name: "Points Night",
      location: "",
      point_value: 10,
    });
    expect(card.name).toBe("Points Night");
    expect(card.location).toBeNull();
    expect(card.point_value).toBe(10);
    expect(liveEventCard(event(), null).name).toBe("Power Point Night");
  });

  it("draws an event edited to all day by its days, not its midnights", () => {
    const card = liveEventCard(event(), {
      timing: "all_day",
      start_time: new Date(2026, 11, 4).toISOString(),
      end_time: new Date(2026, 11, 5).toISOString(),
      start_date: "2026-12-04",
      end_date: null,
    });
    expect(card.timing).toBe("all_day");
    const facts = eventCardFacts(card, NOW);
    expect(facts).toMatch(/^Friday · All day · Chapter house/);
    expect(facts).not.toMatch(/12:00 AM/);
  });

  it("drops the points of an event edited to calendar only", () => {
    const card = liveEventCard(event(), { calendar_only: true });
    expect(card.calendar_only).toBe(true);
    expect(eventCardFacts(card, NOW)).toBe(
      "Friday · 8:00 – 10:00 PM · Chapter house",
    );
  });

  it("drops the points of an event edited to time TBD", () => {
    const card = liveEventCard(event(), {
      timing: "time_tbd",
      start_date: "2026-12-04",
      end_date: null,
    });
    expect(eventCardFacts(card, NOW)).not.toMatch(/points/);
  });

  it("ignores a shape it can't read", () => {
    const card = liveEventCard(event(), {
      timing: "someday",
      start_date: 4,
      calendar_only: "yes",
    });
    expect(card.timing).toBeUndefined();
    expect(card.start_date).toBeUndefined();
    expect(card.calendar_only).toBeUndefined();
  });
});

describe("the poll card's line", () => {
  it("counts who voted of the members, and when it closes", () => {
    expect(pollCardFacts(POLL, tally(24), 47, NOW.getTime())).toMatch(
      /^24 of 47 voted · Closes .+$/,
    );
  });

  it("drops a member count lower than the voters", () => {
    expect(pollCardFacts(POLL, tally(3), 2, NOW.getTime())).toMatch(
      /^3 voted · /,
    );
  });

  it("says when nobody voted, when it is closed and when it has no end", () => {
    expect(
      pollCardFacts(
        { ...POLL, closed_at: NOW.toISOString(), closed_by: null },
        tally(0),
        null,
        NOW.getTime(),
      ),
    ).toBe("No votes yet · Closed");
    expect(
      pollCardFacts({ ...POLL, closes_at: null }, tally(1), 5, NOW.getTime()),
    ).toBe("1 of 5 voted · No end date");
  });

  it("says what a closed multi-choice poll allowed, as today's card does", () => {
    expect(
      pollCardFacts(
        { ...POLL, choice_mode: "multi", closed_at: NOW.toISOString() },
        tally(2),
        null,
        NOW.getTime(),
      ),
    ).toBe("More than one choice was allowed · 2 voted · Closed");
  });

  it("leaves pick any to the type line on a multi-choice poll (#8070)", () => {
    expect(
      pollCardFacts(
        { ...POLL, choice_mode: "multi", closes_at: null },
        tally(2),
        null,
        NOW.getTime(),
      ),
    ).toBe("2 voted · No end date");
  });
});

describe("the poll card's type line", () => {
  it("says Pick any only on an open poll that takes more than one pick", () => {
    const now = NOW.getTime();
    expect(pollCardType(POLL, now)).toBe("Poll");
    expect(pollCardType({ ...POLL, choice_mode: "multi" }, now)).toBe(
      "Poll · Pick any",
    );
    expect(
      pollCardType(
        { ...POLL, choice_mode: "multi", closed_at: NOW.toISOString() },
        now,
      ),
    ).toBe("Poll");
  });
});

describe("the task card's line", () => {
  it("says the due line, the proof and the points", () => {
    expect(
      taskCardFacts({ due: "Due Saturday", proofKind: "photo", points: 5 }),
    ).toBe("Due Saturday · A photo when done · 5 points");
    expect(taskCardFacts({ due: null, proofKind: "none", points: 0 })).toBe("");
  });
});

describe("readDrawnCard", () => {
  const row = (kind: string, payload: unknown, is_deleted = false) =>
    ({ kind, payload, is_deleted, content: "line" }) as unknown as ChatMessage;

  it("reads an event, a poll and a task", () => {
    expect(readDrawnCard(row("event", event()))?.kind).toBe("event");
    expect(readDrawnCard(row("poll", POLL))?.kind).toBe("poll");
    expect(
      readDrawnCard(
        row("task", {
          task_id: "t1",
          title: "Wash the kitchen rags",
          assigner_user_id: "u1",
          assigner_name: "Ben",
          assignee_user_id: "u2",
          assignee_name: "Devin",
          due_date: null,
          status: "TODO",
          point_reward: 5,
          created_at: "",
        }),
      )?.kind,
    ).toBe("task");
  });

  it("reads the cards today's chat draws (#7590)", () => {
    const kinds: [string, unknown][] = [
      ["signup", { title: "Setup crew", slots: [{ id: "s1", label: "6 PM" }] }],
      [
        "find_time",
        {
          title: "Retreat planning",
          options: [{ id: "o1", starts_at: "2026-12-04T20:00:00.000Z" }],
        },
      ],
      [
        "form",
        {
          title: "Formal RSVP",
          questions: [{ id: "q1", type: "short_answer", title: "Guest?" }],
        },
      ],
      [
        "points",
        {
          amount: 5,
          actor_name: "Ben",
          recipient_name: "Devin",
          reason: "Setup",
        },
      ],
      [
        "hours",
        {
          entry_id: "h1",
          user_id: "u1",
          user_name: "Devin",
          duration_minutes: 90,
          description: "Food bank",
          date: "2026-12-01",
        },
      ],
      ["role_picker", { title: "Committees", role_ids: ["r1"] }],
      [
        "rush",
        { candidate_id: "c1", display_name: "Alex", added_by_name: "Ben" },
      ],
    ];
    for (const [kind, payload] of kinds) {
      expect(readDrawnCard(row(kind, payload))?.kind).toBe(kind);
    }
    expect(readDrawnCard(row("announcement", null))).toEqual({
      kind: "announcement",
      payload: { body: "line" },
    });
  });

  it("leaves every other message to its one line", () => {
    expect(readDrawnCard(row("text", null))).toBeNull();
    expect(readDrawnCard(row("dues", { amount: 5 }))).toBeNull();
    expect(readDrawnCard(row("system_audit", { action: "x" }))).toBeNull();
    expect(readDrawnCard(row("ask_answer", { nope: true }))).toBeNull();
    expect(readDrawnCard(row("signup", { slots: [] }))).toBeNull();
    expect(
      readDrawnCard(row("poll", { question: "q", options: [] })),
    ).toBeNull();
    expect(readDrawnCard(row("event", event(), true))).toBeNull();
  });
});

describe("the day's sign-ups (#5985)", () => {
  const DAY = {
    day: "2026-12-21",
    starts_at: "2026-12-21T05:00:00.000Z",
    ends_at: "2026-12-22T05:00:00.000Z",
    newest_at: "2026-12-21T18:00:00.000Z",
  };
  const row = (payload: unknown) =>
    ({
      kind: "rush_signups",
      payload,
      is_deleted: false,
      content: "Sign-ups on Monday, December 21",
    }) as unknown as ChatMessage;

  it("reads the day, and keeps one that doesn't read to its line", () => {
    expect(readDrawnCard(row(DAY))).toEqual({
      kind: "rush_signups",
      payload: DAY,
    });
    expect(readDrawnCard(row({ ...DAY, ends_at: null }))).toBeNull();
  });
});

describe("the minutes card (#7285)", () => {
  const MINUTES = {
    meeting_id: "m1",
    event_id: "e1",
    title: "Chapter",
    starts_at: "2026-11-29T23:00:00.000Z",
    meeting_type: "chapter",
    other_label: null,
    content_is_label: false,
  };
  const row = (
    payload: unknown,
    content = "minutes are up",
    is_deleted = false,
  ) =>
    ({
      kind: "minutes",
      payload,
      is_deleted,
      content,
    }) as unknown as ChatMessage;

  it("reads the server's card", () => {
    expect(readDrawnCard(row(MINUTES))).toEqual({
      kind: "minutes",
      payload: MINUTES,
    });
  });

  it("keeps one that doesn't read, or was deleted, to its one line", () => {
    expect(readDrawnCard(row({ ...MINUTES, meeting_id: "" }))).toBeNull();
    expect(
      readDrawnCard(row({ ...MINUTES, meeting_type: "standards" })),
    ).toBeNull();
    expect(readDrawnCard(row(MINUTES, "x", true))).toBeNull();
  });
});

describe("cardNote (#8187)", () => {
  const row = (kind: string, payload: unknown, content = "See you there") =>
    ({ kind, payload, content }) as unknown as ChatMessage;

  it.each(["poll", "task", "event", "minutes"])(
    "draws a %s card's note when it says its text is no label",
    (kind) => {
      expect(cardNote(row(kind, { content_is_label: false }))).toBe(
        "See you there",
      );
    },
  );

  it.each(["poll", "task", "event", "minutes"])(
    "draws no note on a %s card whose text is its label",
    (kind) => {
      expect(cardNote(row(kind, { content_is_label: true }))).toBeNull();
    },
  );

  it("draws no note when the text is empty", () => {
    expect(cardNote(row("task", { content_is_label: false }, "  "))).toBeNull();
  });

  it("reads an older poll, task or event card's text as its label, never a note", () => {
    expect(
      cardNote(row("poll", { question: "Formal venue?" }, "Formal venue?")),
    ).toBeNull();
    expect(
      cardNote(row("task", { task_id: "t1" }, 'Assigned "Dues" to Sam')),
    ).toBeNull();
    expect(cardNote(row("event", null, 'Sam scheduled "Chapter"'))).toBeNull();
  });

  it("reads minutes that say nothing about their text as carrying a note", () => {
    expect(cardNote(row("minutes", {}))).toBe("See you there");
  });

  it("gives minutes no note when the text is the server's line", () => {
    expect(
      cardNote(
        row(
          "minutes",
          { content_is_label: true },
          "Minutes · Chapter · Sunday, November 29 · Chapter meeting",
        ),
      ),
    ).toBeNull();
  });

  it("gives no note to any other kind", () => {
    expect(cardNote(row("text", { content_is_label: false }))).toBeNull();
    expect(cardNote(row("signup", { content_is_label: false }))).toBeNull();
  });
});

describe("readSharedRecord (#8187, #8279)", () => {
  const DOC = "5b1f4b7e-8d2a-4c3e-9f10-2a6b7c8d9e01";
  const text = (content: string, extra: Partial<ChatMessage> = {}) =>
    ({ kind: "text", content, is_deleted: false, ...extra }) as ChatMessage;
  const token = recordMentionToken("document", DOC);
  const eventToken = recordMentionToken("event", DOC);

  it("reads a message that is the token alone, or the token then a note, as the document's card", () => {
    expect(readSharedRecord(text(token))).toEqual({
      kind: "document",
      payload: { record_id: DOC, note: null },
    });
    expect(
      readSharedRecord(text(`${token}\nRead section 4\nby Sunday`))?.payload,
    ).toEqual({ record_id: DOC, note: "Read section 4\nby Sunday" });
    expect(readDrawnCard(text(`${token}\nRead it`))).toEqual({
      kind: "document",
      payload: { record_id: DOC, note: "Read it" },
    });
  });

  it("reads an event's token alone as a shared event, drawn from each reader's own read", () => {
    expect(readDrawnCard(text(`${eventToken}\nAnything helps`))).toEqual({
      kind: "shared_event",
      payload: { record_id: DOC, note: "Anything helps" },
    });
    expect(readDrawnCard(text(eventToken))).toEqual({
      kind: "shared_event",
      payload: { record_id: DOC, note: null },
    });
  });

  it("leaves a token in running words, a task's token, and a deleted message alone", () => {
    expect(readSharedRecord(text(`see ${token}`))).toBeNull();
    expect(readSharedRecord(text(`${token} today`))).toBeNull();
    expect(readSharedRecord(text(`${eventToken} at 5`))).toBeNull();
    expect(readSharedRecord(text(recordMentionToken("task", DOC)))).toBeNull();
    expect(readSharedRecord(text(token, { is_deleted: true }))).toBeNull();
    expect(
      readSharedRecord(text(token, { kind: "poll" } as Partial<ChatMessage>)),
    ).toBeNull();
  });

  it("draws no note for a note of only spaces", () => {
    expect(readSharedRecord(text(`${token}\n   `))?.payload.note).toBeNull();
  });
});

describe("drawnCardNote", () => {
  const row = (kind: string, payload: unknown, content: string) =>
    ({ kind, payload, content }) as unknown as ChatMessage;

  it("draws a document's or a shared event's own note, never its whole text", () => {
    const message = row("text", null, "the address\nRead this first");
    for (const kind of ["document", "shared_event"] as const) {
      const card = {
        kind,
        payload: { record_id: "r1", note: "Read this first" },
      };
      expect(drawnCardNote(message, card)).toBe("Read this first");
      expect(
        drawnCardNote(message, {
          kind,
          payload: { record_id: "r1", note: null },
        }),
      ).toBeNull();
    }
  });

  it("draws every other card's note as cardNote reads it", () => {
    const card = { kind: "poll", payload: {} } as unknown as DrawnCard;
    expect(
      drawnCardNote(row("poll", { content_is_label: false }, "Vote"), card),
    ).toBe("Vote");
    expect(
      drawnCardNote(row("poll", { content_is_label: true }, "Venue?"), card),
    ).toBeNull();
  });

  it("draws nothing over a message with no card, whatever it says", () => {
    expect(
      drawnCardNote(row("poll", { content_is_label: false }, "Vote"), null),
    ).toBeNull();
  });
});
