import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACT_COPY, TASK_NO_DUE_DATE_LABEL } from "@repo/validation";
import {
  askAgendaFace,
  askEventChangeFace,
  askEventFace,
  askPointsFace,
  askTaskFace,
} from "./ask-card-face";
import type { WhoDirectory } from "./task-who-picker";
import type { AiSuggestion } from "./use-ai-suggestions";

type Of<Kind extends keyof AiSuggestion> = NonNullable<AiSuggestion[Kind]>;

const NOW = new Date(2026, 11, 3, 12, 0);
const at = (hour: number) => new Date(2026, 11, 29, hour).toISOString();
const directory = {
  byId: new Map([["sam", { userId: "sam", name: "Sam Abernathy" }]]),
  sets: new Map(),
  groups: [],
} as unknown as WhoDirectory;

const words = (face: ReturnType<typeof askTaskFace>) =>
  face.details.map((detail) => detail.words);

// The clock is held: a day in the year being read is said without its year.
beforeEach(() => {
  vi.setSystemTime(new Date(2026, 11, 29, 12));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a suggested task", () => {
  const task = {
    title: "Take apron photos",
    description: null,
    assignee_id: "sam",
    due_date: "2026-12-29",
    due_at: at(17),
    point_reward: 5,
    proof_kind: "photo",
  } as unknown as Of<"task">;

  it("is a task card: whose it is, when it is due, and what else it asks", () => {
    const face = askTaskFace(task, directory, undefined, NOW);
    expect(face).toMatchObject({
      shape: "task",
      userId: "sam",
      title: "Take apron photos",
      line: "Due December 29 at 5 PM",
    });
    expect(words(face)).toEqual(["Sam Abernathy", "5 points", "Needs a photo"]);
    const whenever = { ...task, due_date: null, due_at: null };
    expect(askTaskFace(whenever, directory)).toMatchObject({
      line: TASK_NO_DUE_DATE_LABEL,
    });
  });

  it("has no face on it while nobody, or more than one, is to do it", () => {
    const nobody = askTaskFace({ ...task, assignee_id: null }, directory);
    expect(nobody).toMatchObject({ userId: undefined, symbol: "person" });
    expect(words(nobody)).not.toContain("Sam Abernathy");
    expect(
      askTaskFace(
        { ...task, assignee_id: null, audience: "everyone" },
        directory,
      ),
    ).toMatchObject({ userId: undefined, symbol: "people" });
  });
});

describe("a suggested event", () => {
  const event = {
    name: "Study hours",
    description: "Bring a laptop",
    location: "Library",
    start_time: at(18),
    end_time: at(20),
    point_value: 10,
    points_from: { kind: "event", name: "Study hours" },
    event_type_id: "study",
    is_mandatory: false,
    attendance: null,
    attendance_line: null,
    attendance_from: { kind: "event", name: "Study hours" },
    recurrence_rule: null,
    timing: "timed",
    start_date: null,
    end_date: null,
    is_tentative: false,
    calendar_only: false,
    end_guessed: false,
  } as unknown as Of<"new_event">;
  const face = (over: object = {}) =>
    askEventFace(
      { ...event, ...over },
      { type: { name: "Study", color_key: "teal" }, people: null, now: NOW },
    );

  it("is its ticket, with who it invites, its points and where they came from once", () => {
    const shown = face();
    expect(shown).toMatchObject({
      shape: "event",
      ticket: {
        time: "6:00 PM",
        title: "Study hours",
        day: "Tuesday, December 29",
        place: "Until 8:00 PM · Library",
        color: "teal",
      },
    });
    expect(words(shown)).toEqual([
      "Study",
      ACT_COPY.everyone_optional,
      "10 points",
      "Same as your last Study hours",
      "Bring a laptop",
    ]);
  });

  it("says an end nobody gave is a guess, and nothing of points nobody named", () => {
    const shown = face({ end_guessed: true, point_value: null });
    expect(shown).toMatchObject({
      ticket: { place: `${ACT_COPY.about_an_hour} · Library` },
    });
    expect(words(shown)).not.toContain("No points");
    expect(words(face({ point_value: 0 }))).toContain("No points");
  });
});

describe("the other things it can do", () => {
  it("gives points: how many to whom, and why", () => {
    const points = {
      amount: 5,
      reason: "Philanthropy",
      target_user_ids: ["sam"],
      event_name: null,
      event_start_time: null,
    } as unknown as Of<"points">;
    expect(askPointsFace(points)).toMatchObject({
      userId: "sam",
      title: "Give 5 points to 1 member",
      line: undefined,
      details: [{ words: "Philanthropy", long: true }],
    });
    expect(
      askPointsFace({ ...points, target_user_ids: ["sam", "ana"] }),
    ).toMatchObject({ userId: undefined, symbol: "points" });
  });

  const meeting = {
    id: "e-2",
    name: "Cabinet",
    start_time: at(18),
    end_time: at(19),
    start_date: null,
    end_date: null,
  };

  it("adds to an agenda: the event picked, and each item", () => {
    const face = askAgendaFace({
      items: ["Budget", "Formal"],
      events: [{ ...meeting, id: "e-1", name: "Chapter" }, meeting],
      event_id: "e-2",
    });
    expect(face).toMatchObject({
      title: "Cabinet",
      line: "Tuesday, December 29",
    });
    expect(words(face)).toEqual(["Budget", "Formal"]);
  });

  it("changes an event: what goes beside what comes, and notes that stay", () => {
    const face = askEventChangeFace({
      event: meeting,
      repeats: false,
      scope: "instance",
      changes: [
        { field: "location", before: "Library", after: "Den", added: null },
        { field: "notes", before: "Bring ID", after: "x", added: "And cash" },
      ],
    });
    expect(face.details).toEqual([
      {
        symbol: "place",
        words: "Place",
        was: "Library",
        now: "Den",
        long: true,
      },
      { symbol: "document", words: "Bring ID", long: true },
      {
        symbol: "plus",
        words: "Notes",
        was: null,
        now: "And cash",
        long: true,
      },
    ]);
  });
});
