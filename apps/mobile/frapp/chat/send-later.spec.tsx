import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Send later on the phone (R15Messages: "Press and hold the arrow"): its
 * sheet of ready times, and a day and time of the member's own, web's
 * `send-later.spec.tsx` case for case as sheets. What a pick then schedules
 * is `composer.spec.tsx`'s.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { SCHEDULE_COPY } from "@repo/hooks/scheduled-message-times";
import { CONTROL_WORDS } from "@repo/validation";
import { SendLaterSheets, type SendLaterStep } from "@/frapp/chat/send-later";
import { DateField, TimeField } from "@/frapp/ui/date-field";
import { FrappUi } from "@/frapp/ui/provider";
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

/** The two sheets, with their step kept as the composer keeps it. */
function Harness({
  start,
  onPick,
}: {
  start: SendLaterStep;
  onPick: (at: Date) => Promise<void>;
}) {
  const [step, setStep] = useState<SendLaterStep>(start);
  return <SendLaterSheets step={step} onStep={setStep} onPick={onPick} />;
}
const draw = async (
  start: SendLaterStep,
  onPick: (at: Date) => Promise<void>,
) => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <Harness start={start} onPick={onPick} />
      </FrappUi>,
    );
  });
};

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("Send later's times", () => {
  it("lists three ready times under its title, then a day and time of your own", async () => {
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

  it("schedules a ready time from when the sheet opened, and closes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 12, 15, 0));
    const onPick = vi.fn(async () => undefined);
    await draw("times", onPick);
    await act(async () => pressable(SCHEDULE_COPY.inAnHour).props.onPress());
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 10, 12, 16, 0));
    expect(rows()).toEqual([]);
  });

  it("opens the day and time from its last row, scheduling nothing yet", async () => {
    const onPick = vi.fn(async () => undefined);
    await draw("times", onPick);
    await act(async () =>
      pressable(SCHEDULE_COPY.pickDayAndTime).props.onPress(),
    );
    expect(onPick).not.toHaveBeenCalled();
    expect(screenText(tree!).split("\n")[0]).toBe(
      SCHEDULE_COPY.scheduleMessage,
    );
  });
});

describe("a day and time of your own", () => {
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
    // Scheduled: the sheet has closed.
    expect(screenText(tree!)).not.toContain(SCHEDULE_COPY.scheduleMessage);
  });

  it("stays open when the schedule is refused, and says why inside itself", async () => {
    const onPick = vi.fn(async () => {
      throw new Error(SCHEDULE_COPY.offline);
    });
    await draw("pick", onPick);
    await act(async () => pressable(SCHEDULE_COPY.schedule).props.onPress());
    expect(onPick).toHaveBeenCalledOnce();
    expect(screenText(tree!)).toContain(SCHEDULE_COPY.scheduleMessage);
    // The sheet covers the composer's line, so the reason is said here.
    const alert = tree!.root.find(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.props.accessibilityRole === "alert",
    );
    expect(alert.props.children).toBe(SCHEDULE_COPY.offline);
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

  it("closes from the dim, with no Cancel of its own", async () => {
    await draw("pick", vi.fn());
    expect(screenText(tree!)).not.toContain(SCHEDULE_COPY.cancel);
    await act(async () => pressable(CONTROL_WORDS.close).props.onPress());
    expect(screenText(tree!)).not.toContain(SCHEDULE_COPY.scheduleMessage);
  });
});
