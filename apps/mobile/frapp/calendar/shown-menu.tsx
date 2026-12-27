import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import {
  CALENDAR_WORDS,
  calendarKinds,
  calendarShown,
  type CalendarData,
  type CalendarKind,
  type CalendarScope,
} from "@repo/hooks";
import { dot, paper } from "@repo/theme/paper";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { Picture } from "@repo/ui/phone/drawing";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { Popover, type Box, openBeside } from "@repo/ui/phone/popover";
import { PickerList, type PickerOption } from "../ui/picker";
import { pressTag } from "@repo/ui/phone/press-name";
import { Switch } from "@repo/ui/phone/switch";
import { Symbol } from "@repo/ui/phone/symbol";
import { ShownWord } from "../ui/view-word";

const SCOPES: readonly PickerOption<CalendarScope>[] = [
  { value: "mine", label: CALENDAR_WORDS.mine },
  { value: "chapter", label: CALENDAR_WORDS.chapter },
];

/** How much of the screen the list takes before it scrolls. */
const TALLEST = 0.7;

/**
 * Calendar's word on the month's band (#9143): whose it shows, and in the list
 * it opens, what else is on it. Each kind of thing is its picture over the dot
 * it has on the days, so the list says what the dots mean as well as hiding
 * them. Whose closes it; the rest stay for another.
 */
export function ShownMenu({
  data,
  onTasks,
}: {
  data: CalendarData;
  /** To the Tasks page. */
  onTasks: () => void;
}) {
  const word = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const { height } = useWindowDimensions();
  const { picks, setPicks } = data;
  const shown = calendarShown(picks);
  const close = () => setAt(null);
  return (
    <>
      <ShownWord
        ref={word}
        words={shown.word}
        lit={shown.lit}
        ink={paper.inkLight}
        label={`${CALENDAR_WORDS.shown}, ${shown.word}`}
        track="Calendar shown"
        open={at !== null}
        onPress={() => openBeside(word.current, setAt)}
      />
      <Popover at={at} label={CALENDAR_WORDS.shown} onClose={close} wide>
        <ScrollView style={{ maxHeight: height * TALLEST }} bounces={false}>
          <PickerList
            beside
            label={CALENDAR_WORDS.whose}
            track="Calendar whose"
            value={picks.scope}
            options={SCOPES}
            onPick={(scope) => {
              close();
              setPicks({ scope });
            }}
          />
          <View style={[styles.row, styles.ruled]}>
            <Text style={styles.words}>{CALENDAR_WORDS.requiredOnly}</Text>
            <Switch
              label={CALENDAR_WORDS.requiredOnly}
              checked={picks.required}
              onCheckedChange={(required) => setPicks({ required })}
            />
          </View>
          <View style={styles.ruled}>
            <Text accessibilityRole="header" style={styles.heading}>
              {CALENDAR_WORDS.shown}
            </Text>
            <View style={styles.kinds}>
              {calendarKinds(data).map((kind) => (
                <Kind key={kind.key} kind={kind} />
              ))}
            </View>
          </View>
          <Pressable
            {...pressTag("Calendar to Tasks")}
            accessibilityRole="button"
            onPress={() => {
              close();
              onTasks();
            }}
            style={({ pressed }) => [
              styles.row,
              styles.ruled,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.words}>{CALENDAR_WORDS.goToTasks}</Text>
            <Symbol name="open" size="small" tint={color.textMuted} />
          </Pressable>
        </ScrollView>
      </Popover>
    </>
  );
}

function Kind({ kind }: { kind: CalendarKind }) {
  return (
    <Pressable
      {...pressTag("Calendar kind")}
      accessibilityRole="checkbox"
      accessibilityLabel={kind.name}
      accessibilityState={{ checked: kind.on }}
      onPress={() => {
        selectionHaptic();
        kind.show(!kind.on);
      }}
      style={({ pressed }) => [styles.kind, pressed && styles.pressed]}
    >
      <View style={!kind.on && styles.off}>
        <Picture name={kind.picture} style={styles.picture} />
      </View>
      <Text numberOfLines={2} style={[styles.name, !kind.on && styles.nameOff]}>
        {kind.name}
      </Text>
      <View
        style={[
          styles.dot,
          { borderColor: dot[kind.dot] },
          kind.on && { backgroundColor: dot[kind.dot] },
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.controlLarge,
    paddingHorizontal: space[3.5],
  },
  ruled: {
    marginTop: space[1],
    paddingTop: space[1],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  words: { flex: 1, ...text("bodyLarge", "medium"), color: color.text },
  heading: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[3.5],
    paddingTop: space[1.5],
  },
  // Four to a line: the longest of the types' own names has room for its word.
  kinds: { flexDirection: "row", flexWrap: "wrap", paddingVertical: space[1] },
  kind: {
    width: "25%",
    alignItems: "center",
    gap: space[1],
    paddingVertical: space[1.5],
    paddingHorizontal: space[0.5],
  },
  pressed: { opacity: opacity.pressed },
  off: { opacity: opacity.disabled },
  picture: { width: size.faceLarge, height: size.faceLarge },
  name: { ...text("small"), color: color.text, textAlign: "center" },
  nameOff: { color: color.textMuted },
  dot: {
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
    borderWidth: 1,
  },
});
