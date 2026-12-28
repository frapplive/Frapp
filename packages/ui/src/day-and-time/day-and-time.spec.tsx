import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { DateField as PhoneDate } from "../date-field/date-field.phone";
import { DateField as WebDate } from "../date-field/date-field.web";
import { Field as PhoneField } from "../field/field.phone";
import { Field as WebField } from "../field/field.web";
import { TimeField as PhoneTime } from "../time-field/time-field.phone";
import { TimeField as WebTime } from "../time-field/time-field.web";
import { dayAndTimeLook } from "./day-and-time.look";
import { DayAndTime as PhoneMoment } from "./day-and-time.phone";
import { dayAndTimeStates } from "./day-and-time.states";
import { DayAndTime as WebMoment } from "./day-and-time.web";

vi.mock("../date-field/date-field.web", () => ({ DateField: () => null }));
vi.mock("../date-field/date-field.phone", () => ({ DateField: () => null }));
vi.mock("../time-field/time-field.web", () => ({ TimeField: () => null }));
vi.mock("../time-field/time-field.phone", () => ({ TimeField: () => null }));
vi.mock("../field/field.web", () => ({
  Field: ({ children }: { children: unknown }) => children,
}));
vi.mock("../field/field.phone", () => ({
  Field: ({ children }: { children: unknown }) => children,
}));

describe.each(Object.entries(dayAndTimeStates))("%s", (_, state) => {
  it("asks for the same moment on both", () => {
    const [onDate, onTime] = [vi.fn(), vi.fn()];
    const props = { ...state, onDate, onTime };
    const web = draw(WebMoment, props);
    const phone = draw(PhoneMoment, props);
    const { onWeb, onPhone } = drawnAlike(dayAndTimeLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    for (const [root, Field, Day, Time] of [
      [web, WebField, WebDate, WebTime],
      [phone, PhoneField, PhoneDate, PhoneTime],
    ] as const) {
      const [day, time] = [root.findByType(Day), root.findByType(Time)];
      expect(
        root
          .findAllByType(Field)
          .map(({ props: { label, error } }) => [label, error ?? null]),
      ).toEqual([
        [state.labels.date, null],
        [state.labels.time, state.problem],
      ]);
      expect([day.props.value, time.props.value]).toEqual([
        state.date || null,
        state.time || null,
      ]);
      expect([day.props.min, day.props.max]).toEqual([
        state.days.first,
        state.days.last,
      ]);
      act(() => day.props.onChange("2026-12-25"));
      act(() => time.props.onChange("20:00"));
    }
    expect(onDate.mock.calls).toEqual([["2026-12-25"], ["2026-12-25"]]);
    expect(onTime.mock.calls).toEqual([["20:00"], ["20:00"]]);
  });
});

it("says nothing is wrong until both are picked", () => {
  const web = draw(WebMoment, {
    ...dayAndTimeStates["one that has passed"]!,
    time: "",
    onDate: vi.fn(),
    onTime: vi.fn(),
  });
  expect(web.findAllByType(WebField)[1]!.props.error).toBeNull();
});
