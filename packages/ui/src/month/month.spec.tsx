import { CONTROL_WORDS } from "@repo/validation";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, partsOnWeb } from "../../testing/parts";
import { monthLook } from "./month.look";
import { dayAfterKey, monthOf } from "./month.model";
import { Month } from "./month.web";

// A press on an arrow puts its hover word away, which asks the window.
vi.stubGlobal("window", globalThis);

const DECEMBER = {
  value: "2026-12-12",
  today: "2026-12-03",
  min: "2026-11-30",
  max: "2027-01-01",
};

describe("the days of a month", () => {
  const { name, weeks, noEarlier, noLater } = monthOf("2026-12-12", DECEMBER);
  const day = (iso: string) => weeks.flat().find((at) => at.day === iso)!;

  it("are six weeks of seven, so it never changes height", () => {
    expect(name).toBe("December 2026");
    expect(weeks.map((week) => week.length)).toEqual([7, 7, 7, 7, 7, 7]);
    expect(weeks[0]![0]!.day).toBe("2026-11-29");
  });

  it("are each drawn as the strongest thing true of them", () => {
    expect(day("2026-12-03")).toMatchObject({ is: "today", isToday: true });
    expect(day("2026-12-12")).toMatchObject({ is: "picked", picked: true });
    expect(day("2026-12-13").is).toBeUndefined();
    // Outside the month and still there to pick (#6676), or not.
    expect(day("2026-11-30")).toMatchObject({ is: "outside", can: true });
    expect(day("2026-11-29")).toMatchObject({ is: "off", can: false });
    const today = monthOf("2026-12-03", {
      value: DECEMBER.today,
      today: DECEMBER.today,
    });
    expect(today.weeks.flat().find(({ isToday }) => isToday)).toMatchObject({
      is: "today",
      picked: true,
    });
  });

  it("page only to a month with a day that can be picked", () => {
    expect([noEarlier, noLater]).toEqual([false, false]);
    const november = monthOf("2026-11-30", DECEMBER);
    expect([november.noEarlier, november.noLater]).toEqual([true, false]);
    expect(monthOf("2027-01-01", DECEMBER).noLater).toBe(true);
  });
});

it.each([
  ["ArrowLeft", false, "2026-12-30"],
  ["ArrowRight", false, "2027-01-01"],
  ["ArrowUp", false, "2026-12-24"],
  ["ArrowDown", false, "2027-01-07"],
  ["Home", false, "2026-12-27"],
  ["End", false, "2027-01-02"],
  ["PageUp", false, "2026-11-30"],
  ["PageDown", false, "2027-01-31"],
  ["PageUp", true, "2025-12-31"],
  ["PageDown", true, "2027-12-31"],
  ["Tab", false, undefined],
])(
  "%s with shift %s, from the last of the year, goes to %s",
  (key, shiftKey, to) => {
    expect(dayAfterKey("2026-12-31", { key, shiftKey })).toBe(to);
  },
);

it("draws each day, picks the one pressed, and holds one it won't take", () => {
  const onPick = vi.fn();
  const drawn = draw(Month, { ...DECEMBER, onPick });
  expect(
    partsOnWeb(monthLook, drawn).filter((at) => at === "day"),
  ).toHaveLength(42);
  const cell = (iso: string) =>
    drawn.find(
      ({ type, props }) => type === "button" && props["data-day"] === iso,
    );
  act(() => cell("2026-12-18").props.onClick());
  act(() => cell("2026-11-29").props.onClick());
  expect(onPick.mock.calls).toEqual([["2026-12-18"]]);
  expect(cell("2026-11-29").props["aria-disabled"]).toBe(true);
  // One day is in the tab order: the one the keyboard is on.
  expect(
    drawn.findAll(
      ({ type, props }) =>
        type === "button" && props.role === "gridcell" && props.tabIndex === 0,
    ),
  ).toEqual([cell("2026-12-12")]);
  const next = drawn.find(
    ({ type, props }) =>
      type === "button" && props["aria-label"] === CONTROL_WORDS.nextMonth,
  );
  act(() => next.props.onClick());
  expect(drawn.findByProps({ "aria-live": "polite" }).props.children).toBe(
    "January 2027",
  );
  expect(onPick).toHaveBeenCalledOnce();
});
