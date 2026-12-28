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
  type CalendarScope,
} from "@repo/hooks";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { KindTile } from "@repo/ui/phone/kind-tile";
import { Popover, type Box, openBeside } from "@repo/ui/phone/popover";
import { PickerList, type PickerOption } from "@repo/ui/phone/picker";
import { pressTag } from "@repo/ui/phone/press-name";
import { Switch } from "@repo/ui/phone/switch";
import { RowArrow } from "@repo/ui/phone/row";
import { ShownWord } from "@repo/ui/phone/view-word";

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
        onBand
        label={CALENDAR_WORDS.shown}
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
                <KindTile
                  key={kind.key}
                  name={kind.name}
                  picture={kind.picture}
                  dot={kind.dot}
                  on={kind.on}
                  onPress={() => kind.show(!kind.on)}
                />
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
            <RowArrow />
          </Pressable>
        </ScrollView>
      </Popover>
    </>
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
  kinds: { flexDirection: "row", flexWrap: "wrap", paddingVertical: space[1] },
  pressed: { opacity: opacity.pressed },
});
