import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  REMIND_TIMES,
  SEND_LATER_TIMES,
  useWhenForm,
  whenEntries,
  type WhenTimes,
} from "./when-times";
import { MESSAGE_REMINDER_PRESETS } from "./use-message-reminders";

/** A Thursday afternoon. */
const NOW = new Date(2026, 10, 12, 15, 0);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => void vi.useRealTimers());

const form = (
  times: WhenTimes,
  onPick: (at: Date) => Promise<void> | void = vi.fn(),
) => {
  const onDone = vi.fn();
  const { result } = renderHook(() => useWhenForm({ times, onPick, onDone }));
  return { form: result, onDone };
};

describe.each([
  ["Send later", SEND_LATER_TIMES, "2027-03-12"],
  ["Remind me", REMIND_TIMES, "2027-11-12"],
])("%s at a day and time of your own", (_, times, last) => {
  it("opens on tomorrow at 9:00 AM, within its limit", () => {
    const { fields, changed, unmet } = form(times).form.current;
    expect(fields).toMatchObject({
      date: "2026-11-13",
      time: "09:00",
      days: { first: "2026-11-12", last },
      problem: null,
    });
    expect([changed, unmet]).toEqual([false, null]);
  });

  it("takes the time, and is done", async () => {
    const onPick = vi.fn();
    const { form: shown, onDone } = form(times, onPick);
    act(() => shown.current.fields.onTime("19:30"));
    expect(shown.current.changed).toBe(true);
    act(() => shown.current.take());
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 10, 13, 19, 30));
  });

  it("says why a time that has passed can't be taken", () => {
    const onPick = vi.fn();
    const { form: shown } = form(times, onPick);
    act(() => shown.current.fields.onDate("2026-11-12"));
    expect(shown.current.fields.problem).toBeTruthy();
    expect(shown.current.unmet).toBe("Time already passed");
    act(() => shown.current.take());
    expect(onPick).not.toHaveBeenCalled();
  });

  it("finds a time that passed while it stood open", () => {
    const onPick = vi.fn();
    const { form: shown } = form(times, onPick);
    vi.setSystemTime(new Date(2026, 10, 13, 9, 30));
    act(() => shown.current.take());
    expect(onPick).not.toHaveBeenCalled();
    expect(shown.current.fields.problem).toBeTruthy();
  });

  it("waits for both a day and a time", () => {
    const { form: shown } = form(times);
    act(() => shown.current.fields.onTime(""));
    expect(shown.current.unmet).toMatch(/needed$/);
  });
});

it("stays, and can be pressed again, when the time is refused", async () => {
  const onPick = vi.fn(async () => {
    throw new Error("offline");
  });
  const { form: shown, onDone } = form(SEND_LATER_TIMES, onPick);
  act(() => shown.current.take());
  // A second press while the first is out does nothing.
  act(() => shown.current.take());
  expect(onPick).toHaveBeenCalledOnce();
  await waitFor(() => expect(shown.current.pending).toBe(false));
  expect(onDone).not.toHaveBeenCalled();
});

describe.each([
  [
    "Send later",
    SEND_LATER_TIMES,
    ["In an hour", "Tomorrow at 9:00 AM", "Monday at 9:00 AM"],
    new Date(2026, 10, 12, 16, 0),
  ],
  [
    "Remind me",
    REMIND_TIMES,
    MESSAGE_REMINDER_PRESETS.map((preset) => preset.label),
    new Date(2026, 10, 12, 15, 20),
  ],
] as const)("%s's menu", (_, times, ready, first) => {
  const menu = (onPick = vi.fn(), onOwn = vi.fn()) => {
    const rows = whenEntries({ times, opened: NOW, onPick, onOwn });
    return { onPick, onOwn, rows: rows.filter((row) => row !== "separator") };
  };

  it("offers its ready times, then a day and time of your own", () => {
    const { rows, onPick, onOwn } = menu();
    expect(rows.map((row) => row.label)).toEqual([...ready, times.words.pick]);
    rows.at(-1)!.onSelect();
    expect(onOwn).toHaveBeenCalledOnce();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("takes a ready time as it is pressed", () => {
    const { rows, onPick } = menu();
    rows[0]!.onSelect();
    expect(onPick).toHaveBeenCalledWith(first);
  });
});
