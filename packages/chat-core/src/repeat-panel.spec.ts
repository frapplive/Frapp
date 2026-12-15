import { describe, expect, it } from "vitest";
import { noRepeatDraft, noTaskRepeatDraft } from "@repo/validation";
import {
  repeatDayChips,
  repeatEndChoices,
  repeatMenuChoices,
  repeatPanel,
  repeatPanelCaption,
  repeatPanelSummary,
  repeatUnitChoices,
} from "./repeat-panel";

// A Sunday evening on this device's clock, so it reads the same in any zone.
const sunday = new Date(2026, 11, 13, 18, 45);

describe("the repeats panel", () => {
  it("says Does not repeat until a unit is picked", () => {
    const draft = noRepeatDraft();
    expect(repeatPanelSummary("event", draft, sunday)).toBe("Does not repeat");
    expect(repeatPanelCaption("event", draft, sunday)).toBeNull();
  });

  it("writes the days out, Sunday first, the first event's day on", () => {
    const weekly = repeatPanel.unit(noRepeatDraft(), "WEEKLY");
    const chips = repeatDayChips(weekly, sunday);
    expect(chips.map((chip) => chip.label)).toEqual([
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ]);
    expect(chips.filter((chip) => chip.on).map((chip) => chip.day)).toEqual([
      "SU",
    ]);
    const both = repeatPanel.day(weekly, "WE", sunday);
    expect(
      repeatDayChips(both, sunday)
        .filter((chip) => chip.on)
        .map((chip) => chip.day),
    ).toEqual(["SU", "WE"]);
    // A plain weekly series is sent as the legacy token, read as its name.
    expect(repeatPanelSummary("event", weekly, sunday)).toBe("Every week");
  });

  it("names the unit by Every N", () => {
    expect(repeatUnitChoices("1").map((c) => c.label)).toEqual([
      "Does not repeat",
      "day",
      "week",
      "month",
    ]);
    expect(repeatUnitChoices("2")[2]!.label).toBe("weeks");
  });

  it("offers Never to a task only", () => {
    expect(repeatEndChoices("event").map((c) => c.value)).toEqual([
      "until",
      "count",
    ]);
    expect(repeatEndChoices("task").map((c) => c.value)).toEqual([
      "never",
      "until",
      "count",
    ]);
  });

  it("says how long a task repeats", () => {
    const weekly = repeatPanel.unit(noTaskRepeatDraft(), "WEEKLY");
    expect(repeatPanelCaption("task", weekly, sunday)?.text).toBe(
      "Repeats until you stop it.",
    );
  });
});

describe("the Repeats menu (#7976)", () => {
  it("lists the common repeats written out, then Custom, Does not repeat on", () => {
    const lines = repeatMenuChoices("task", noTaskRepeatDraft(), sunday);
    expect(lines.map((line) => line.key)).toEqual([
      "NONE",
      "DAILY",
      "WEEKLY",
      "MONTHLY",
      "CUSTOM",
    ]);
    expect(lines[0]).toMatchObject({ label: "Does not repeat", on: true });
    expect(lines[2]?.label).toBe(
      repeatPanelSummary("task", repeatPanel.unit(noTaskRepeatDraft(), "WEEKLY"), sunday),
    );
    expect(lines.at(-1)).toMatchObject({ label: "Custom", on: false });
  });

  it("marks the line the form holds, and Custom for anything else", () => {
    const weekly = repeatPanel.unit(noRepeatDraft(), "WEEKLY");
    const on = (draft: typeof weekly) =>
      repeatMenuChoices("event", draft, sunday)
        .filter((line) => line.on)
        .map((line) => line.key);
    expect(on(weekly)).toEqual(["WEEKLY"]);
    expect(on(repeatPanel.interval(weekly, "2"))).toEqual(["CUSTOM"]);
    expect(on(repeatPanel.day(weekly, "WE", sunday))).toEqual(["CUSTOM"]);
  });

  it("picks a plain repeat even from a custom one", () => {
    const custom = repeatPanel.interval(
      repeatPanel.unit(noRepeatDraft(), "WEEKLY"),
      "3",
    );
    const weekly = repeatMenuChoices("event", custom, sunday).find(
      (line) => line.key === "WEEKLY",
    );
    expect(weekly?.draft.intervalInput).toBe("1");
    expect(weekly?.draft.preset).toBe("WEEKLY");
  });

  it("calls a custom end Custom, and picking the line that is on changes nothing", () => {
    const weekly = repeatPanel.unit(noRepeatDraft(), "WEEKLY");
    const five = { ...weekly, countInput: "5" };
    const fiveLines = repeatMenuChoices("event", five, sunday);
    expect(fiveLines.filter((line) => line.on).map((line) => line.key)).toEqual(
      ["CUSTOM"],
    );
    const on = repeatMenuChoices("event", weekly, sunday).find(
      (line) => line.on,
    );
    expect(on?.draft).toBe(weekly);
  });

  it("opens Custom on a weekly repeat when the form doesn't repeat yet", () => {
    const custom = repeatMenuChoices("event", noRepeatDraft(), sunday).at(-1);
    expect(custom?.draft.preset).toBe("WEEKLY");
    const weekly = repeatPanel.unit(noRepeatDraft(), "WEEKLY");
    expect(
      repeatMenuChoices("event", weekly, sunday).at(-1)?.draft,
    ).toBe(weekly);
  });
});
