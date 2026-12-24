import { describe, expect, it } from "vitest";
import {
  findRecordMentionSpans,
  hasRecordMention,
  mentionableProse,
  plainRecordMentions,
  recordMentionSuggestions,
  recordMentionToken,
  recordOfMentionHref,
  recordPickLabel,
  recordTokensAsLabels,
  withNewRecordPick,
  withRecordPicksApplied,
  type RecordMentionPick,
} from "./record-mention";
import { findTaskMentionSpans, taskMentionToken } from "./task-mention";

const A = "0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f";
const B = "7e1d2c3b-4a5f-4e6d-8c7b-9a0f1e2d3c4b";
const C = "11111111-2222-4333-8444-555555555555";
const task = recordMentionToken("task", A);
const event = recordMentionToken("event", B);
const doc = recordMentionToken("document", C);

describe("the token", () => {
  it("is each record's own production address", () => {
    expect(task).toBe(`https://app.frapp.live/activity?task=${A}`);
    expect(event).toBe(`https://app.frapp.live/events?event=${B}`);
    expect(doc).toBe(`https://app.frapp.live/documents?document=${C}`);
    expect(taskMentionToken(A)).toBe(task);
  });

  it("round-trips each kind through an address, lower-casing the id", () => {
    expect(recordOfMentionHref(event)).toEqual({ kind: "event", id: B });
    expect(recordOfMentionHref(` ${doc} `)).toEqual({
      kind: "document",
      id: C,
    });
    expect(
      recordOfMentionHref(recordMentionToken("event", B.toUpperCase())),
    ).toEqual({ kind: "event", id: B });
    expect(recordOfMentionHref(`${event}&edit=1`)).toBeNull();
    expect(recordOfMentionHref("https://app.frapp.live/events")).toBeNull();
    expect(
      recordOfMentionHref(`https://staging.frapp.live/events?event=${B}`),
    ).toBeNull();
  });

  it("finds every kind in order, with its bounds", () => {
    const text = `see ${event}, then ${task} and **${doc}**.`;
    const spans = findRecordMentionSpans(text);
    expect(spans.map(({ kind, id }) => ({ kind, id }))).toEqual([
      { kind: "event", id: B },
      { kind: "task", id: A },
      { kind: "document", id: C },
    ]);
    for (const span of spans) {
      expect(text.slice(span.start, span.end)).toBe(
        recordMentionToken(span.kind, span.id),
      );
    }
  });

  it("is no token inside a word, with more parameters, or with a non-uuid id", () => {
    expect(findRecordMentionSpans(`x${event}`)).toEqual([]);
    expect(findRecordMentionSpans(`${event}&edit=1`)).toEqual([]);
    expect(findRecordMentionSpans(`${doc}abc`)).toEqual([]);
    expect(
      findRecordMentionSpans("https://app.frapp.live/events?event=42"),
    ).toEqual([]);
  });

  it("skips code and Markdown links once the prose is blanked", () => {
    const body = `\`${event}\` [x](${doc}) ${task}`;
    expect(
      findRecordMentionSpans(mentionableProse(body)).map((span) => span.kind),
    ).toEqual(["task"]);
  });

  it("keeps the task-only read to tasks", () => {
    expect(findTaskMentionSpans(`${event} ${task} ${doc}`)).toEqual([
      {
        start: event.length + 1,
        end: event.length + 1 + task.length,
        taskId: A,
      },
    ]);
  });

  it("checks cheaply for a kind", () => {
    expect(hasRecordMention(`hi ${event}`)).toBe(true);
    expect(hasRecordMention(`hi ${event}`, ["task"])).toBe(false);
    expect(hasRecordMention("hi")).toBe(false);
  });
});

describe("plainRecordMentions", () => {
  it("reads each token as its kind's neutral word, never a name", () => {
    expect(plainRecordMentions(`do ${task} before ${event}, see ${doc}`)).toBe(
      "do a task before an event, see a document",
    );
    expect(plainRecordMentions("no tokens")).toBe("no tokens");
  });

  it("puts in what its one reader may read, and the neutral word for the rest", () => {
    const words = (target: { kind: string; id: string }, alone: boolean) =>
      target.kind === "event" && target.id === B
        ? alone
          ? "Chapter, 8 PM"
          : "Chapter"
        : undefined;
    expect(plainRecordMentions(`do ${task} at ${event}`, [], words)).toBe(
      "do a task at Chapter",
    );
    // Alone: nothing but space beside it.
    expect(plainRecordMentions(` ${event}\n`, [], words)).toBe(
      " Chapter, 8 PM\n",
    );
    expect(plainRecordMentions(`${event} ${event}`, [], words)).toBe(
      "Chapter Chapter",
    );
  });
});

describe("picks", () => {
  const picks: RecordMentionPick[] = [
    { kind: "event", id: B, label: "+Formal" },
    { kind: "task", id: A, label: "+Formal ride list" },
    { kind: "document", id: C, label: "+Risk policy" },
  ];

  it("labels a pick with + and the name, or the kind's word when it has none", () => {
    expect(recordPickLabel("  Risk   policy ", "document")).toBe(
      "+Risk policy",
    );
    expect(recordPickLabel("", "event")).toBe("+event");
    expect(recordPickLabel("", "document")).toBe("+document");
  });

  it("cuts a long name on a code point, never through an emoji", () => {
    const label = recordPickLabel(`${"a".repeat(58)}🎉 and more`, "event");
    expect(label).toBe(`+${"a".repeat(58)}🎉…`);
    expect(label.isWellFormed()).toBe(true);
  });

  it("sends each label still whole as its own kind's token, longest first", () => {
    expect(
      withRecordPicksApplied(
        "read +Risk policy before +Formal, and +Formal ride list.",
        picks,
      ),
    ).toBe(`read ${doc} before ${event}, and ${task}.`);
  });

  it("leaves an edited label as the words written", () => {
    expect(withRecordPicksApplied("+Formals are fun", picks)).toBe(
      "+Formals are fun",
    );
  });

  it("keeps a task and an event that share a name apart, in pick order", () => {
    const same: RecordMentionPick[] = [
      { kind: "task", id: A, label: "+Formal" },
      { kind: "event", id: B, label: "+Formal" },
    ];
    expect(withRecordPicksApplied("+Formal and +Formal", same)).toBe(
      `${task} and ${event}`,
    );
  });

  it("drops a pick whose label was erased when the same label is picked again", () => {
    const first: RecordMentionPick = { kind: "task", id: A, label: "+Formal" };
    const again: RecordMentionPick = { kind: "event", id: B, label: "+Formal" };
    expect(withNewRecordPick([first], "", again)).toEqual([again]);
    expect(withNewRecordPick([first], "+Formal ", again)).toEqual([
      first,
      again,
    ]);
  });

  it("shows a sent body's tokens as labels and saves them back unchanged", () => {
    const names: Record<string, string> = {
      [A]: "Ride list",
      [B]: "Formal",
      [C]: "Risk policy",
    };
    const body = `read ${doc} before ${event}, then ${task}`;
    const shown = recordTokensAsLabels(body, ({ kind, id }) =>
      recordPickLabel(names[id] ?? "", kind),
    );
    expect(shown.text).toBe(
      "read +Risk policy before +Formal, then +Ride list",
    );
    expect(shown.picks.map((pick) => pick.kind)).toEqual([
      "document",
      "event",
      "task",
    ]);
    expect(withRecordPicksApplied(shown.text, shown.picks)).toBe(body);
  });

  it("reads only the kinds asked for", () => {
    const body = `${event} ${task}`;
    const shown = recordTokensAsLabels(body, () => "+X", ["task"]);
    expect(shown.text).toBe(`${event} +X`);
    expect(shown.picks).toEqual([{ kind: "task", id: A, label: "+X" }]);
  });

  it("leaves a token in code or a link as written", () => {
    const body = `\`${event}\` and [x](${doc})`;
    expect(recordTokensAsLabels(body, () => "+X")).toEqual({
      text: body,
      picks: [],
    });
  });
});

describe("recordMentionSuggestions", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  const ev = (id: string, name: string, start_time: string) => ({
    id,
    name,
    start_time,
  });
  const dc = (id: string, title: string, created_at: string | null = null) => ({
    id,
    title,
    created_at,
  });
  const tasks = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `t${i}`, title: `Task ${i}` }));
  const events = [
    ev("past-old", "Rush dinner", "2026-11-01T00:00:00Z"),
    ev("soon", "Risk committee meeting", "2026-12-08T00:00:00Z"),
    ev("later", "Formal", "2026-12-20T00:00:00Z"),
    ev("past-new", "Retreat", "2026-12-01T00:00:00Z"),
  ];
  const documents = [
    dc("d-old", "Bylaws", "2026-01-01T00:00:00Z"),
    dc("d-new", "Risk management policy", "2026-12-01T00:00:00Z"),
    dc("d-mid", "Budget", "2026-06-01T00:00:00Z"),
  ];
  const ids = (
    rows: ReturnType<
      typeof recordMentionSuggestions<
        { id: string },
        (typeof events)[number],
        (typeof documents)[number]
      >
    >,
  ) =>
    rows.map((row) =>
      row.kind === "event"
        ? row.event.id
        : row.kind === "task"
          ? row.task.id
          : row.document.id,
    );

  it("lists events, then tasks, then documents, at 2, 4 and 2", () => {
    const rows = recordMentionSuggestions(
      { tasks: tasks(6), events, documents },
      "",
      now,
    );
    expect(ids(rows)).toEqual([
      "soon",
      "later",
      "t0",
      "t1",
      "t2",
      "t3",
      "d-new",
      "d-mid",
    ]);
  });

  it("gives a short kind's room to the others, in the same order", () => {
    const rows = recordMentionSuggestions(
      { tasks: tasks(1), events, documents },
      "",
      now,
    );
    // 2 + 1 + 2, then three spare rows: an event, a document, an event.
    expect(ids(rows)).toEqual([
      "soon",
      "later",
      "past-new",
      "past-old",
      "t0",
      "d-new",
      "d-mid",
      "d-old",
    ]);
  });

  it("never passes eight rows, and offers nothing of a kind passed empty", () => {
    const rows = recordMentionSuggestions(
      { tasks: tasks(20), events, documents: [] },
      "",
      now,
    );
    expect(rows).toHaveLength(8);
    // The documents' two rows go to an event, then a task.
    expect(rows.filter((row) => row.kind === "event")).toHaveLength(3);
    expect(rows.filter((row) => row.kind === "task")).toHaveLength(5);
    expect(rows.some((row) => row.kind === "document")).toBe(false);
  });

  it("orders events upcoming soonest first, then past newest first", () => {
    const rows = recordMentionSuggestions(
      { tasks: [], events, documents: [] },
      "",
      now,
    );
    expect(ids(rows)).toEqual(["soon", "later", "past-new", "past-old"]);
  });

  it("matches every word typed and ranks a name that starts with the query first", () => {
    const rows = recordMentionSuggestions(
      {
        tasks: [],
        events: [
          ev("contains", "Chapter risk review", "2026-12-07T00:00:00Z"),
          ev("starts", "Risk committee meeting", "2026-12-30T00:00:00Z"),
        ],
        documents: [
          dc("d1", "Insurance and risk"),
          dc("d2", "Risk management policy"),
        ],
      },
      "ri",
      now,
    );
    expect(ids(rows)).toEqual(["starts", "contains", "d2", "d1"]);
    expect(
      recordMentionSuggestions(
        { tasks: [], events, documents },
        "risk policy",
        now,
      ),
    ).toEqual([{ kind: "document", document: documents[1] }]);
  });
});

describe("a token on the reader's own origin (#7609)", () => {
  const STAGING = "https://app.staging.frapp.live";
  const stagingDoc = `${STAGING}/documents?document=${C}`;
  const stagingTask = `${STAGING}/activity?task=${A.toUpperCase()}`;

  it("is read on a build whose own origin it is", () => {
    expect(recordOfMentionHref(stagingDoc, [STAGING])).toEqual({
      kind: "document",
      id: C,
    });
    expect(
      findRecordMentionSpans(`see ${stagingTask} and ${event}`, [
        `${STAGING}/`,
      ]),
    ).toEqual([
      { kind: "task", id: A, start: 4, end: 4 + stagingTask.length },
      {
        kind: "event",
        id: B,
        start: 9 + stagingTask.length,
        end: 9 + stagingTask.length + event.length,
      },
    ]);
    expect(hasRecordMention(stagingDoc, ["document"], [STAGING])).toBe(true);
    expect(plainRecordMentions(`open ${stagingDoc}`, [STAGING])).toBe(
      "open a document",
    );
  });

  it("stays a plain link on a build of another origin", () => {
    expect(recordOfMentionHref(stagingDoc)).toBeNull();
    expect(findRecordMentionSpans(`see ${stagingDoc}`)).toEqual([]);
    expect(hasRecordMention(stagingDoc)).toBe(false);
    expect(
      recordOfMentionHref(stagingDoc, ["https://app.dev.frapp.live"]),
    ).toBeNull();
  });

  it("ignores an origin that doesn't parse, and still reads production", () => {
    expect(recordOfMentionHref(doc, ["not an origin"])).toEqual({
      kind: "document",
      id: C,
    });
  });

  it("edits a token on the own origin as its label, saving production's", () => {
    const shown = recordTokensAsLabels(
      `read ${stagingDoc}`,
      () => "+Bylaws",
      undefined,
      [STAGING],
    );
    expect(shown.text).toBe("read +Bylaws");
    expect(withRecordPicksApplied(shown.text, shown.picks)).toBe(`read ${doc}`);
  });

  it("never changes what is minted", () => {
    expect(recordMentionToken("document", C)).toBe(doc);
  });
});
