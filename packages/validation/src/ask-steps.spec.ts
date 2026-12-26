import { describe, expect, it } from "vitest";

import { parseAskStreamEvent, type AskStreamEvent } from "./ask";
import {
  askReadRows,
  askStepKind,
  askStepsOn,
  askStillThinking,
  askThinkingLine,
  askThoughtFor,
  type AskWorkStep,
} from "./ask-steps";

const status = (
  fields: Omit<Extract<AskStreamEvent, { type: "status" }>, "v" | "type">,
): AskStreamEvent => ({ v: 1, type: "status", ...fields });

const ended = (
  fields: Omit<Extract<AskStreamEvent, { type: "step" }>, "v" | "type">,
): AskStreamEvent => ({ v: 1, type: "step", ...fields });

const play = (events: AskStreamEvent[]) =>
  events.reduce<AskWorkStep[]>((steps, event) => askStepsOn(steps, event), []);

const DONE: AskStreamEvent = {
  v: 1,
  type: "done",
  answer: {
    status: "answered",
    text: "x",
    citations: [],
    sources: [],
    left_out_messages: 0,
  },
} as AskStreamEvent;

describe("askStepsOn: the tool loop (#5427)", () => {
  const slow = [
    status({ step: "searching" }),
    status({
      step: "reading",
      tool: "search_messages",
      label: "Searching messages",
      call: 1,
      kind: "chat",
    }),
    status({
      step: "reading",
      tool: "search_records",
      label: "Searching documents and minutes",
      call: 2,
      kind: "records",
    }),
  ];

  it("replaces the opening search with the first read, then adds one step per read", () => {
    const steps = play(slow);
    expect(steps.map((step) => [step.key, step.kind, step.state])).toEqual([
      ["call:1", "chat", "working"],
      ["call:2", "records", "working"],
    ]);
  });

  it("ends each read by its number, in whatever order they come back", () => {
    const steps = play([
      ...slow,
      ended({
        call: 2,
        tool: "search_records",
        kind: "records",
        outcome: "found",
        found: 2,
        names: ["Budget 2026", "Chapter meeting, Mar 3"],
      }),
    ]);
    expect(steps.map((step) => step.state)).toEqual(["working", "done"]);
    expect(askReadRows(steps)).toEqual([
      { kind: "chat", words: "Searching messages", failed: false },
      { kind: "records", words: "Read 2 records", failed: false },
    ]);
  });

  it("names a chat read by its channel", () => {
    const [chat] = play([
      ...slow,
      ended({
        call: 1,
        tool: "search_messages",
        outcome: "found",
        found: 3,
        names: ["#exec-board"],
      }),
    ]);
    expect(askReadRows([chat!])[0]!.words).toBe("Read #exec-board");
  });

  it("gives nothing found no row, and a failed read a quiet one", () => {
    const steps = play([
      ...slow,
      ended({
        call: 1,
        tool: "search_messages",
        outcome: "nothing",
        found: 0,
        names: [],
      }),
      ended({
        call: 2,
        tool: "search_records",
        outcome: "failed",
        found: 0,
        names: [],
      }),
    ]);
    expect(steps.map((step) => step.state)).toEqual(["nothing", "failed"]);
    expect(askReadRows(steps)).toEqual([
      {
        kind: "records",
        words: "Couldn't read the chapter's records",
        failed: true,
      },
    ]);
  });

  it("ends every read still working at the first word", () => {
    const steps = play([...slow, status({ step: "writing" })]);
    expect(steps.map((step) => step.state)).toEqual(["done", "done"]);
  });

  it("gives one row per kind, adding up its reads, with no row for lookups", () => {
    const read = (call: number, tool: string, kind: string) =>
      status({ step: "reading", tool, label: tool, call, kind });
    const back = (call: number, tool: string, found: number, names: string[]) =>
      ended({
        call,
        tool,
        outcome: found > 0 ? "found" : "nothing",
        found,
        names,
      });
    const steps = play([
      read(1, "list_meetings", "minutes"),
      read(2, "list_channels", "channels"),
      read(3, "read_minutes", "minutes"),
      read(4, "read_minutes", "minutes"),
      read(5, "read_channel", "chat"),
      read(6, "events", "events"),
      back(1, "list_meetings", 9, ["A", "B", "C"]),
      back(2, "list_channels", 30, ["#a"]),
      back(3, "read_minutes", 1, ["March 3"]),
      back(4, "read_minutes", 1, ["March 10"]),
      back(5, "read_channel", 12, ["#chapter-agenda"]),
      back(6, "events", 0, []),
      DONE,
    ]);
    expect(askReadRows(steps).map(({ words }) => words)).toEqual([
      "Read 2 meetings' minutes",
      "Read #chapter-agenda",
    ]);
  });

  it("gives the opening search no row until it ends", () => {
    expect(askReadRows(play([status({ step: "searching" })]))).toEqual([]);
  });

  it("shows no list for a turn that read nothing", () => {
    expect(play([status({ step: "searching" }), DONE])).toEqual([]);
  });

  it("shows a kind still being read as it is said", () => {
    const steps = play([
      status({ step: "searching" }),
      status({
        step: "reading",
        tool: "events",
        label: "Reading the events calendar",
        call: 1,
      }),
    ]);
    expect(askReadRows(steps)).toEqual([
      { kind: "events", words: "Reading the events calendar", failed: false },
    ]);
  });

  it("draws a kind it does not know as the plain mark", () => {
    const [step] = play([
      status({
        step: "reading",
        tool: "brand_new",
        label: "Reading something new",
        call: 1,
        kind: "galaxies",
      }),
    ]);
    expect(step!.kind).toBe("other");
  });
});

describe("steps the server never counted, and turns that broke", () => {
  it("settles a read and a card, with a row for the read only", () => {
    const steps = play([
      status({ step: "searching" }),
      status({
        step: "reading",
        tool: "events",
        label: "Reading the events calendar",
        call: 1,
      }),
      status({ step: "proposing" }),
      DONE,
    ]);
    expect(steps.map((step) => [step.key, step.state])).toEqual([
      ["call:1", "done"],
      ["propose", "done"],
    ]);
    expect(askReadRows(steps)[0]!.words).toBe("Read the calendar");
  });

  it("draws no list once the stream broke", () => {
    expect(
      play([
        ...[status({ step: "searching" })],
        status({
          step: "reading",
          tool: "events",
          label: "Reading the events calendar",
          call: 1,
        }),
        { v: 1, type: "error", code: "x", retryable: true },
      ]),
    ).toEqual([]);
  });
});

describe("the wire", () => {
  it("reads a step event and the new keys on a status", () => {
    expect(
      parseAskStreamEvent(
        JSON.stringify({
          v: 1,
          type: "step",
          call: 1,
          tool: "events",
          kind: "events",
          outcome: "found",
          found: 1,
          names: ["Spring Formal"],
        }),
      ),
    ).toMatchObject({ type: "step", call: 1, names: ["Spring Formal"] });
    expect(
      parseAskStreamEvent(
        JSON.stringify({
          v: 1,
          type: "status",
          step: "reading",
          call: 2,
          kind: "chat",
        }),
      ),
    ).toMatchObject({ call: 2, kind: "chat" });
  });

  it("keeps at most three names, once each, from a server that sends more", () => {
    const [step] = play([
      status({ step: "reading", tool: "x", label: "Reading x", call: 1 }),
      ended({
        call: 1,
        tool: "x",
        outcome: "found",
        found: 5,
        names: ["A", "A", "B", "C", "D"],
      }),
    ]);
    expect(step!.names).toEqual(["A", "B", "C"]);
    expect(askReadRows([step!])[0]!.words).toBe("Read 5 results");
  });

  it("counts a thing read twice once, and a busy chat by its messages", () => {
    const steps = play([
      status({
        step: "reading",
        tool: "events",
        label: "e",
        call: 1,
        kind: "events",
      }),
      status({
        step: "reading",
        tool: "open_event",
        label: "o",
        call: 2,
        kind: "events",
      }),
      status({
        step: "reading",
        tool: "search_messages",
        label: "m",
        call: 3,
        kind: "chat",
      }),
      ended({
        call: 1,
        tool: "events",
        outcome: "found",
        found: 2,
        names: ["Formal", "Rush"],
      }),
      ended({
        call: 2,
        tool: "open_event",
        outcome: "found",
        found: 1,
        names: ["Formal"],
      }),
      ended({
        call: 3,
        tool: "search_messages",
        outcome: "found",
        found: 9,
        names: ["#a", "#b", "#c"],
      }),
    ]);
    expect(askReadRows(steps).map(({ words }) => words)).toEqual([
      "Read 2 events",
      "Read 9 messages",
    ]);
  });
});

describe("the thinking line (#6287)", () => {
  it.each([
    [300, "Thought for 1 second"],
    [12_400, "Thought for 12 seconds"],
    [60_000, "Thought for 1 minute"],
    [65_000, "Thought for 1 minute 5 seconds"],
    [181_000, "Thought for 3 minutes 1 second"],
  ])("%d ms reads %s", (ms, words) => {
    expect(askThoughtFor(ms)).toBe(words);
  });

  it("says what it is reading, and keeps saying it until the next read", () => {
    const read = (call: number, label: string) =>
      status({ step: "reading", call, tool: "my_tasks", label });
    const line = (...events: AskStreamEvent[]) =>
      askThinkingLine({ phase: "working", steps: play(events), answer: null })
        ?.words;
    const first = [status({ step: "searching" })];
    expect(line(...first)).toBe("Thinking");
    first.push(read(1, "Reading your tasks"));
    expect(line(...first)).toBe("Reading your tasks");
    first.push(
      ended({
        call: 1,
        tool: "my_tasks",
        kind: "tasks",
        outcome: "found",
        found: 2,
        names: ["Order the banner"],
      }),
    );
    expect(line(...first)).toBe("Reading your tasks");
    first.push(read(2, "Reading the minutes"));
    expect(line(...first)).toBe("Reading the minutes");
  });

  it("reads points in the chapter's own word", () => {
    const steps = play([
      status({
        step: "reading",
        call: 1,
        tool: "my_points",
        kind: "points",
        label: "Reading your points",
      }),
    ]);
    expect(
      askThinkingLine(
        { phase: "working", steps, answer: null },
        { point: "merit", points: "merits" },
      )?.words,
    ).toBe("Reading your merits");
  });

  it("says Thinking until the answer begins, then how long", () => {
    expect(askThinkingLine({ phase: "working", answer: null })).toEqual({
      words: "Thinking",
      thinking: true,
    });
    expect(
      askThinkingLine({ phase: "done", thoughtMs: 12_000, answer: null }),
    ).toEqual({ words: "Thought for 12 seconds", thinking: false });
  });

  it("has no line for a turn that failed or was never attempted", () => {
    expect(
      askThinkingLine({ phase: "failed", thoughtMs: 5_000, answer: null }),
    ).toBeNull();
    expect(
      askThinkingLine({
        phase: "done",
        thoughtMs: 5_000,
        answer: { status: "unavailable" },
      }),
    ).toBeNull();
    expect(askThinkingLine({ phase: "done", answer: null })).toBeNull();
  });

  it("is still thinking until its answer begins", () => {
    const working = { phase: "working", answer: null } as const;
    expect(askStillThinking(working)).toBe(true);
    expect(askStillThinking({ ...working, thoughtMs: 5_000 })).toBe(false);
    expect(askStillThinking({ ...working, phase: "failed" })).toBe(false);
    expect(askStillThinking(undefined)).toBe(false);
  });

  it("knows no kind for an inherited key", () => {
    expect(askStepKind("toString")).toBe("other");
    expect(askStepKind(undefined)).toBe("other");
  });
});
