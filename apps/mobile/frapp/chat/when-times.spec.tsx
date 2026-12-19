import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Picking when on the phone (#8284): Send later (R15Messages: "Press and
 * hold the arrow") beside Send, and Remind me (#7038) as sheets, both
 * through `WhenMenu`, web's `send-later.spec.tsx` and `remind-dialog.spec.tsx`
 * case for case. What a pick then does (the schedule, the reminder's write
 * and toast) is `composer.spec.tsx`'s and `channel-screen.spec.tsx`'s.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { SCHEDULE_COPY } from "@repo/hooks/scheduled-message-times";
import {
  MESSAGE_REMINDER_MAX_AHEAD_DAYS,
  MESSAGE_REMINDER_PRESETS,
} from "@repo/hooks/use-message-reminders";
import {
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
  REMINDER_WORDS,
  UNSAVED_CHANGES_WORDS,
} from "@repo/validation";
import { REMIND_TIMES, SEND_LATER_TIMES } from "@/frapp/chat/when-times";
import type { Box } from "@/frapp/ui/beside";
import { DateField, TimeField } from "@/frapp/ui/date-field";
import { FrappUi } from "@/frapp/ui/provider";
import { WhenMenu, type WhenStep, type WhenTimes } from "@/frapp/ui/when-menu";
import { screenText } from "@/test/screen-text";

let tree: ReactTestRenderer | undefined;
const pressable = (label: string) =>
  tree!.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );
const rows = () =>
  tree!.root
    .findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "menuitem",
    )
    .map((node) => node.props.accessibilityLabel as string);
const alertLine = () =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Text" &&
      node.props.accessibilityRole === "alert",
  )[0]?.props.children as string | undefined;

/** The composer's Send, low on the screen. */
const SEND: Box = { x: 340, y: 780, width: 36, height: 36 };

/** The menu, with its step kept as the composer keeps it. */
function Harness({
  start,
  times,
  beside,
  onPick,
}: {
  start: WhenStep;
  times: WhenTimes;
  beside: Box | null;
  onPick: (at: Date) => Promise<void> | void;
}) {
  const [step, setStep] = useState<WhenStep>(start);
  return (
    <WhenMenu
      step={step}
      onStep={setStep}
      beside={beside}
      times={times}
      onPick={onPick}
    />
  );
}
const draw = async (
  start: WhenStep,
  onPick: (at: Date) => Promise<void> | void,
  { times = SEND_LATER_TIMES, beside = null as Box | null } = {},
) => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <Harness start={start} times={times} beside={beside} onPick={onPick} />
      </FrappUi>,
    );
  });
};
const remind = (start: WhenStep, onPick: (at: Date) => void) =>
  draw(start, onPick, { times: REMIND_TIMES });

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("Send later's times", () => {
  it("lists three ready times, then a day and time of your own", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // A Thursday afternoon.
    vi.setSystemTime(new Date(2026, 10, 12, 15, 0));
    await draw("times", vi.fn());
    expect(screenText(tree!).split("\n")[0]).toBe(SCHEDULE_COPY.sendLater);
    expect(rows()).toEqual([
      SCHEDULE_COPY.inAnHour,
      "Tomorrow at 9:00 AM",
      "Monday at 9:00 AM",
      SCHEDULE_COPY.pickDayAndTime,
    ]);
  });

  it("opens beside Send as a menu, not a sheet", async () => {
    await draw("times", vi.fn(), { beside: SEND });
    expect(rows()).toContain(SCHEDULE_COPY.inAnHour);
    // A menu has no title line or glass X of a sheet's head.
    expect(screenText(tree!).split("\n")[0]).not.toBe(SCHEDULE_COPY.sendLater);
  });

  it("schedules a ready time from when the menu opened, and closes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 12, 15, 0));
    const onPick = vi.fn(async () => undefined);
    await draw("times", onPick, { beside: SEND });
    vi.setSystemTime(new Date(2026, 10, 12, 15, 5));
    await act(async () => pressable(SCHEDULE_COPY.inAnHour).props.onPress());
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 10, 12, 16, 0));
    expect(rows()).toEqual([]);
  });

  it("opens the day and time beside Send from its last row, scheduling nothing yet", async () => {
    const onPick = vi.fn(async () => undefined);
    await draw("times", onPick, { beside: SEND });
    await act(async () =>
      pressable(SCHEDULE_COPY.pickDayAndTime).props.onPress(),
    );
    expect(onPick).not.toHaveBeenCalled();
    expect(rows()).toEqual([]);
    // A bubble, named for a screen reader, rather than a second sheet.
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityViewIsModal === true &&
          node.props.accessibilityLabel === SCHEDULE_COPY.scheduleMessage,
      ),
    ).not.toHaveLength(0);
    expect(tree!.root.findAllByType(DateField)).toHaveLength(1);
  });
});

describe("a day and time of your own to send at", () => {
  it("opens on tomorrow at 9:00 AM within the limit, and schedules it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 12, 15, 0));
    const onPick = vi.fn(async () => undefined);
    await draw("pick", onPick);
    const day = tree!.root.findByType(DateField);
    expect(day.props.value).toBe("2026-11-13");
    expect(day.props.min).toBe("2026-11-12");
    expect(day.props.max).toBe("2027-03-12");
    expect(tree!.root.findByType(TimeField).props.value).toBe("09:00");
    await act(async () => pressable(SCHEDULE_COPY.schedule).props.onPress());
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 10, 13, 9, 0));
    expect(screenText(tree!)).not.toContain(SCHEDULE_COPY.scheduleMessage);
  });

  it("stays open when the schedule is refused, and says why inside itself", async () => {
    const onPick = vi.fn(async () => {
      throw new Error(SCHEDULE_COPY.offline);
    });
    await draw("pick", onPick, { beside: SEND });
    await act(async () => pressable(SCHEDULE_COPY.schedule).props.onPress());
    expect(onPick).toHaveBeenCalledOnce();
    expect(tree!.root.findAllByType(DateField)).toHaveLength(1);
    expect(alertLine()).toBe(SCHEDULE_COPY.offline);
  });

  it("says it couldn't schedule when the refusal gives no reason", async () => {
    const onPick = vi.fn(async () => {
      throw new Error("");
    });
    await draw("pick", onPick);
    await act(async () => pressable(SCHEDULE_COPY.schedule).props.onPress());
    expect(alertLine()).toBe(SCHEDULE_COPY.failed);
  });

  it("holds Schedule for a time that has passed, and says why", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 12, 15, 0));
    const onPick = vi.fn(async () => undefined);
    await draw("pick", onPick);
    await act(async () => {
      tree!.root.findByType(DateField).props.onChange("2026-11-12");
      tree!.root.findByType(TimeField).props.onChange("08:00");
    });
    expect(
      pressable(SCHEDULE_COPY.schedule).props.accessibilityHint,
    ).toBeTruthy();
    await act(async () => pressable(SCHEDULE_COPY.schedule).props.onPress());
    expect(onPick).not.toHaveBeenCalled();
  });

  it("asks before a tap outside the bubble drops a changed day and time", async () => {
    await draw("pick", vi.fn(), { beside: SEND });
    await act(async () =>
      tree!.root.findByType(TimeField).props.onChange("19:30"),
    );
    await act(async () => pressable(CONTROL_WORDS.close).props.onPress());
    expect(screenText(tree!)).toContain(UNSAVED_CHANGES_WORDS.title);
    expect(tree!.root.findAllByType(TimeField)).toHaveLength(1);
  });

  it("closes from the dim and from the sheet's leading Cancel", async () => {
    await draw("pick", vi.fn());
    expect(screenText(tree!)).toContain(CONTROL_WORDS.cancel);
    await act(async () => pressable(CONTROL_WORDS.close).props.onPress());
    expect(screenText(tree!)).not.toContain(SCHEDULE_COPY.scheduleMessage);
  });
});

describe("the reminder's times", () => {
  it("lists web's times under the sheet's title, then a day and time of your own", async () => {
    await remind("times", vi.fn());
    expect(screenText(tree!).split("\n")[0]).toBe(REMINDER_WORDS.title);
    expect(rows()).toEqual([
      ...MESSAGE_REMINDER_PRESETS.map((preset) => preset.label),
      MESSAGE_MENU_WORDS.remindPick,
    ]);
  });

  it("works a preset's time out as it is pressed, and closes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onPick = vi.fn();
    await remind("times", onPick);
    vi.setSystemTime(new Date(2026, 10, 14, 16, 0));
    await act(async () => pressable("In 1 hour").props.onPress());
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 10, 14, 17, 0));
    expect(rows()).toEqual([]);
  });
});

describe("a day and time of your own to be reminded at", () => {
  it("opens on tomorrow at 9:00 AM, and sets that when Set is pressed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onPick = vi.fn();
    await remind("pick", onPick);
    const text = screenText(tree!).split("\n");
    expect(text[0]).toBe(CONTROL_WORDS.cancel);
    expect(text[1]).toBe(REMINDER_WORDS.title);
    expect(text).toEqual(
      expect.arrayContaining([
        REMINDER_WORDS.day,
        "Sunday, November 15",
        REMINDER_WORDS.time,
        "9:00 AM",
      ]),
    );
    await act(async () => pressable(REMINDER_WORDS.set).props.onPress());
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 10, 15, 9, 0));
  });

  it("says a time that has passed has passed, and sets nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Opened just before nine tomorrow comes round.
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onPick = vi.fn();
    await remind("pick", onPick);
    vi.setSystemTime(new Date(2026, 10, 15, 9, 30));
    await act(async () => pressable(REMINDER_WORDS.set).props.onPress());
    expect(onPick).not.toHaveBeenCalled();
    expect(screenText(tree!)).toMatch(/already passed/);
  });

  it("offers today through a year out, and no day before or after", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    await remind("pick", vi.fn());
    const day = tree!.root.findByType(DateField);
    expect(day.props.min).toBe("2026-11-14");
    expect(MESSAGE_REMINDER_MAX_AHEAD_DAYS).toBe(365);
    expect(day.props.max).toBe("2027-11-14");
  });

  it("holds Set until there is both a day and a time, and says why", async () => {
    const onPick = vi.fn();
    await remind("pick", onPick);
    expect(
      pressable(REMINDER_WORDS.set).props.accessibilityHint,
    ).toBeUndefined();
    await act(async () => tree!.root.findByType(TimeField).props.onChange(""));
    expect(pressable(REMINDER_WORDS.set).props.accessibilityHint).toBe(
      REMINDER_WORDS.needsBoth,
    );
    await act(async () => pressable(REMINDER_WORDS.set).props.onPress());
    expect(onPick).not.toHaveBeenCalled();
  });
});
