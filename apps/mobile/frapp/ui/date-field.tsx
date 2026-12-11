import { type ReactNode, useRef, useState } from "react";
import {
  Keyboard,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import {
  formatDueTimeLabel,
  formatWeekdayDay,
  localClock,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import { CONTROL_WORDS } from "@repo/validation";
import { selectionHaptic } from "@/lib/haptics";
import { color, elevation, motion, radius, size, space } from "../theme";
import { useFieldControl } from "./field";
import { Layer } from "./layer";
import { PickerPill, type PickerSize } from "./picker";
import { useAccent } from "./provider";

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** `HH:mm` on a fixed day, for the pickers, or `null`. */
function timeOnADay(time: string | null | undefined): Date | null {
  const match = time ? TIME.exec(time) : null;
  return match
    ? new Date(2023, 0, 1, Number(match[1]), Number(match[2]))
    : null;
}

/**
 * `HH:mm` as the time field writes it: "6:30 PM", "9:00 PM". The words both
 * apps share (`formatDueTimeLabel`), with the minutes always written as the
 * boards draw a time field, and never the phone's locale, so a time reads
 * the same on web and on a phone set to the 24-hour clock. Empty for
 * anything that is not a time.
 */
export function formatTimeLabel(time: string | null | undefined): string {
  return time && TIME.test(time)
    ? formatDueTimeLabel(time, { minutes: "always" })
    : "";
}

/** A box on the screen, in window coordinates. */
export type Box = { x: number; y: number; width: number; height: number };

/** How far the bubble stands off its pill. */
const BESIDE_GAP = space[2];

/**
 * Where a picker's bubble goes (its top left corner): right under its pill
 * and lined up with the pill's trailing edge, as Apple Calendar's time and
 * date open under the value tapped, or right over the pill when there is
 * no room under it (a field near the foot of a sheet). Always kept inside
 * the window's insets, so no day or wheel is cut off.
 */
export function besidePosition(
  pill: Box,
  bubble: { width: number; height: number },
  frame: { width: number; height: number },
  inset: { top: number; bottom: number; side: number },
): { left: number; top: number } {
  const left = Math.min(
    Math.max(pill.x + pill.width - bubble.width, inset.side),
    Math.max(inset.side, frame.width - inset.side - bubble.width),
  );
  const below = pill.y + pill.height + BESIDE_GAP;
  const above = pill.y - BESIDE_GAP - bubble.height;
  const floor = frame.height - inset.bottom;
  const fitsBelow = below + bubble.height <= floor;
  const fitsAbove = above >= inset.top;
  // Under the pill by default; over it when only that fits; otherwise the
  // side with more room, pulled back inside the window.
  const roomBelow = floor - below;
  const roomAbove = pill.y - BESIDE_GAP - inset.top;
  const y = fitsBelow || (!fitsAbove && roomBelow >= roomAbove) ? below : above;
  const top = Math.min(
    Math.max(y, inset.top),
    Math.max(inset.top, floor - bubble.height),
  );
  return { left, top };
}

/**
 * Opens a pill's bubble: puts the keyboard away and measures the view
 * around the pill, so the bubble can stand beside it.
 */
function openBeside(node: View | null, setAt: (box: Box) => void): void {
  Keyboard.dismiss();
  if (node && typeof node.measureInWindow === "function") {
    node.measureInWindow((x, y, width, height) =>
      setAt({ x, y, width, height }),
    );
  } else {
    setAt({ x: 0, y: 0, width: 0, height: 0 });
  }
}

/**
 * The bubble a date or time pill opens beside itself (Paul, 2026-12-11:
 * picking a time "should NOT be a sheet. It should show up next to the
 * time"), as Apple Calendar's open under the value tapped. It floats over
 * the screen in the new tree's layer, solid like a menu; a tap anywhere
 * outside it puts it away. Every change in it is the value at once, so it
 * has no Done.
 */
function Beside({
  at,
  label,
  onClose,
  children,
}: {
  at: Box | null;
  label: string | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  const frame = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<{ width: number; height: number } | null>(
    null,
  );
  if (!at) return null;
  const place = besidePosition(at, box ?? { width: 0, height: 0 }, frame, {
    top: insets.top + space[2],
    bottom: insets.bottom + space[2],
    side: size.screenInset,
  });
  return (
    <Layer onBack={onClose}>
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={CONTROL_WORDS.close}
        onPress={onClose}
      />
      <Animated.View
        entering={FadeIn.duration(motion.micro.duration)}
        exiting={FadeOut.duration(motion.micro.duration)}
        // Shown once it knows its own size, so it never flashes in the
        // wrong place.
        style={[styles.bubble, place, !box && styles.measuring]}
        accessibilityLabel={label}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        onLayout={(event: LayoutChangeEvent) => {
          const { width, height } = event.nativeEvent.layout;
          setBox({ width, height });
        }}
      >
        {children}
      </Animated.View>
    </Layer>
  );
}

type DateFieldProps = {
  /** The picked day, `YYYY-MM-DD`, or `null`. */
  value: string | null;
  onChange: (day: string) => void;
  /**
   * What the date is: the pill's name, and the bubble's. "Due". Inside
   * a `Field`, its label, and then it can be left out.
   */
  label?: string;
  /** What the dashed pill says while no day is picked: "Add a date". */
  placeholder?: string;
  /** The first and last day that can be picked. */
  min?: string;
  max?: string;
  size?: PickerSize;
  disabled?: boolean;
  /** Today, for a test or a gallery that must not move. */
  now?: Date;
};

/**
 * A date is picked, never typed (P7.6). The pill reads the day written out
 * ("Saturday, December 12", with the year only when it is not this one),
 * the same words as web's, and opens the phone's own calendar: on an
 * iPhone in a bubble right beside the pill, where each day tapped is the
 * value at once and a tap outside puts it away, never a sheet; on Android
 * as the system's dialog. Web draws its own month under the pill; a
 * phone's own date picker is the one a thumb already knows.
 *
 * A day is an ISO day (`YYYY-MM-DD`) in the person's own time zone.
 */
export function DateField({
  value,
  onChange,
  label,
  placeholder,
  min,
  max,
  size: step = "small",
  disabled = false,
  now,
}: DateFieldProps) {
  const accent = useAccent();
  // Inside a `Field`, its label names the pill and the bubble, and its error
  // marks the pill and is read with it (`PickerPill`).
  const field = useFieldControl();
  const name = label ?? field?.label;
  const pill = useRef<View>(null);
  const [beside, setBeside] = useState<Box | null>(null);
  const today = now ?? new Date();
  const at = (value ? parseBareDateLocalNoon(value) : null) ?? today;
  const minimumDate = (min ? parseBareDateLocalNoon(min) : null) ?? undefined;
  const maximumDate = (max ? parseBareDateLocalNoon(max) : null) ?? undefined;
  const pick = (picked: Date) => {
    const day = localIsoDate(picked);
    if (day === value) return;
    selectionHaptic();
    onChange(day);
  };
  return (
    <>
      <View ref={pill} collapsable={false} style={styles.anchor}>
        <PickerPill
          shown={value ? formatWeekdayDay(value, today) : null}
          placeholder={placeholder}
          label={name}
          size={step}
          held={beside !== null}
          disabled={disabled}
          onPress={() => {
            if (Platform.OS === "android") {
              Keyboard.dismiss();
              DateTimePickerAndroid.open({
                value: at,
                mode: "date",
                minimumDate,
                maximumDate,
                onValueChange: (_event, picked) => pick(picked),
              });
            } else {
              openBeside(pill.current, setBeside);
            }
          }}
        />
      </View>
      <Beside at={beside} label={name} onClose={() => setBeside(null)}>
        <DateTimePicker
          value={at}
          mode="date"
          display="inline"
          themeVariant="dark"
          accentColor={accent.text}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          // Each day tapped is the value at once, and a tap outside puts
          // the bubble away: the calendar also reports a change when only
          // its month or year is turned, so a change can't close it.
          onValueChange={(_event, picked) => pick(picked)}
        />
      </Beside>
    </>
  );
}

type TimeFieldProps = {
  /** The picked time, `HH:mm` on the 24-hour clock, or `null`. */
  value: string | null;
  onChange: (time: string) => void;
  /**
   * What the time is: the pill's name, and the bubble's. "Starts".
   * Inside a `Field`, its label, and then it can be left out.
   */
  label?: string;
  /** What the dashed pill says while no time is picked: "Add a time". */
  placeholder?: string;
  /** Where the picker opens while no time is picked: an end field follows its start. */
  anchor?: string;
  size?: PickerSize;
  disabled?: boolean;
};

/**
 * A time is picked, never typed (P7.6). The pill reads the time as a clock
 * writes it ("6:30 PM"), the same words as web's, and opens the phone's own
 * time picker: on an iPhone the wheels in a bubble right beside the pill,
 * where a tap outside puts them away, never a sheet; on Android the
 * system's clock. Any minute can be picked: times are not
 * locked to steps.
 */
export function TimeField({
  value,
  onChange,
  label,
  placeholder,
  anchor = "19:00",
  size: step = "small",
  disabled = false,
}: TimeFieldProps) {
  const field = useFieldControl();
  const name = label ?? field?.label;
  const pill = useRef<View>(null);
  const [beside, setBeside] = useState<Box | null>(null);
  const at =
    timeOnADay(value) ?? timeOnADay(anchor) ?? new Date(2023, 0, 1, 19);
  const pick = (picked: Date) => {
    const time = localClock(picked);
    if (time !== value) onChange(time);
  };
  return (
    <>
      <View ref={pill} collapsable={false} style={styles.anchor}>
        <PickerPill
          shown={value ? formatTimeLabel(value) : null}
          placeholder={placeholder}
          label={name}
          size={step}
          held={beside !== null}
          disabled={disabled}
          onPress={() => {
            if (Platform.OS === "android") {
              Keyboard.dismiss();
              DateTimePickerAndroid.open({
                value: at,
                mode: "time",
                onValueChange: (_event, picked) => {
                  // The dialog's OK is the commit, and is felt. The wheels
                  // on an iPhone tick by themselves.
                  if (localClock(picked) !== value) selectionHaptic();
                  pick(picked);
                },
              });
            } else {
              openBeside(pill.current, setBeside);
            }
          }}
        />
      </View>
      <Beside at={beside} label={name} onClose={() => setBeside(null)}>
        <DateTimePicker
          value={at}
          mode="time"
          display="spinner"
          themeVariant="dark"
          // The wheels turn through many values on the way to one, so the
          // bubble stays up until a tap outside.
          onValueChange={(_event, picked) => pick(picked)}
        />
      </Beside>
    </>
  );
}

const styles = StyleSheet.create({
  // The pill keeps its own width; the view only gives the bubble a place.
  anchor: { alignSelf: "flex-start" },
  bubble: {
    position: "absolute",
    padding: space[1.5],
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
    ...elevation("float"),
  },
  measuring: { opacity: 0 },
});
