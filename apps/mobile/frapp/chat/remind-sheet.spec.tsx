import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Remind me on the phone (#7038): the sheet of web's times, and a day and
 * time of your own, web's `RemindDialog`
 * (`apps/web/frapp/chat/remind-dialog.spec.tsx`) case for case as a sheet.
 * What a pick then does (the write, the toast) is `channel-screen.spec.tsx`'s.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import {
  MESSAGE_REMINDER_MAX_AHEAD_DAYS,
  MESSAGE_REMINDER_PRESETS,
} from "@repo/hooks/use-message-reminders";
import {
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
  REMINDER_WORDS,
} from "@repo/validation";
import { RemindSheet, RemindTimesSheet } from "@/frapp/chat/remind-sheet";
import { DateField, TimeField } from "@/frapp/ui/date-field";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{ui}</FrappUi>);
  });
  return tree!;
};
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

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

describe("the reminder's times", () => {
  it("lists web's times under the sheet's title, then a day and time of your own", async () => {
    await draw(
      <RemindTimesSheet
        open
        onClose={vi.fn()}
        onRemind={vi.fn()}
        onPick={vi.fn()}
      />,
    );
    expect(screenText(tree!).split("\n")[0]).toBe(REMINDER_WORDS.title);
    expect(rows()).toEqual([
      ...MESSAGE_REMINDER_PRESETS.map((preset) => preset.label),
      MESSAGE_MENU_WORDS.remindPick,
    ]);
  });

  it("works a preset's time out as it is pressed, and closes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onRemind = vi.fn();
    const onClose = vi.fn();
    await draw(
      <RemindTimesSheet
        open
        onClose={onClose}
        onRemind={onRemind}
        onPick={vi.fn()}
      />,
    );
    vi.setSystemTime(new Date(2026, 10, 14, 16, 0));
    act(() => pressable("In 1 hour").props.onPress());
    expect(onRemind).toHaveBeenCalledWith(new Date(2026, 10, 14, 17, 0));
    expect(onClose).toHaveBeenCalled();
  });

  it("opens the day and time of your own from its last row", async () => {
    const onPick = vi.fn();
    const onRemind = vi.fn();
    await draw(
      <RemindTimesSheet
        open
        onClose={vi.fn()}
        onRemind={onRemind}
        onPick={onPick}
      />,
    );
    act(() => pressable(MESSAGE_MENU_WORDS.remindPick).props.onPress());
    expect(onPick).toHaveBeenCalled();
    expect(onRemind).not.toHaveBeenCalled();
  });
});

describe("the reminder sheet", () => {
  it("opens on tomorrow at 9:00 AM, and sets that when Set is pressed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onPick = vi.fn();
    await draw(<RemindSheet open onClose={vi.fn()} onPick={onPick} />);
    const text = screenText(tree!).split("\n");
    expect(text[0]).toBe(REMINDER_WORDS.title);
    expect(text).toEqual(
      expect.arrayContaining([
        REMINDER_WORDS.day,
        "Sunday, November 15",
        REMINDER_WORDS.time,
        "9:00 AM",
      ]),
    );
    act(() => pressable(REMINDER_WORDS.set).props.onPress());
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 10, 15, 9, 0));
  });

  it("says a time that has passed has passed, and sets nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Opened just before nine tomorrow comes round.
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onPick = vi.fn();
    await draw(<RemindSheet open onClose={vi.fn()} onPick={onPick} />);
    vi.setSystemTime(new Date(2026, 10, 15, 9, 30));
    act(() => pressable(REMINDER_WORDS.set).props.onPress());
    expect(onPick).not.toHaveBeenCalled();
    expect(screenText(tree!)).toMatch(/already passed/);
  });

  it("offers today through a year out, and no day before or after", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    await draw(<RemindSheet open onClose={vi.fn()} onPick={vi.fn()} />);
    const day = tree!.root.findByType(DateField);
    expect(day.props.min).toBe("2026-11-14");
    expect(MESSAGE_REMINDER_MAX_AHEAD_DAYS).toBe(365);
    expect(day.props.max).toBe("2027-11-14");
  });

  it("holds Set until there is both a day and a time, and says why", async () => {
    const onPick = vi.fn();
    await draw(<RemindSheet open onClose={vi.fn()} onPick={onPick} />);
    expect(
      pressable(REMINDER_WORDS.set).props.accessibilityHint,
    ).toBeUndefined();
    act(() => tree!.root.findByType(TimeField).props.onChange(""));
    expect(pressable(REMINDER_WORDS.set).props.accessibilityHint).toBe(
      REMINDER_WORDS.needsBoth,
    );
    act(() => pressable(REMINDER_WORDS.set).props.onPress());
    expect(onPick).not.toHaveBeenCalled();
  });

  it("closes from the dim, with no Cancel of its own", async () => {
    const onClose = vi.fn();
    await draw(<RemindSheet open onClose={onClose} onPick={vi.fn()} />);
    expect(screenText(tree!)).not.toContain(CONTROL_WORDS.cancel);
    act(() => pressable(CONTROL_WORDS.close).props.onPress());
    expect(onClose).toHaveBeenCalled();
  });

  it("starts from tomorrow morning again each time it opens", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 14, 15, 0));
    const onPick = vi.fn();
    await draw(<RemindSheet open onClose={vi.fn()} onPick={onPick} />);
    await act(async () =>
      tree!.update(
        <FrappUi>
          <RemindSheet open={false} onClose={vi.fn()} onPick={onPick} />
        </FrappUi>,
      ),
    );
    vi.setSystemTime(new Date(2026, 10, 20, 15, 0));
    await act(async () =>
      tree!.update(
        <FrappUi>
          <RemindSheet open onClose={vi.fn()} onPick={onPick} />
        </FrappUi>,
      ),
    );
    act(() => pressable(REMINDER_WORDS.set).props.onPress());
    expect(onPick).toHaveBeenCalledWith(new Date(2026, 10, 21, 9, 0));
  });
});
