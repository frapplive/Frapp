import { describe, expect, it } from "vitest";
import { noRepeatDraft, noTaskRepeatDraft } from "@repo/validation";
import {
  repeatDayChips,
  repeatEndChoices,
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
