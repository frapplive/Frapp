import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { size, space, text } from "@repo/theme/phone";
import { ChoiceMark } from "../choice-mark/choice-mark.phone";
import { emojiText } from "../emoji/emoji.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { ProgressBar } from "../progress/progress.phone";
import { Symbol } from "../symbol/symbol.phone";
import { chatChoiceLook } from "./chat-choice.look";
import {
  type ChatChoiceProps,
  type ChatChoicesProps,
  CHOICE_MARK,
  CHOICE_TRACK,
  choiceBar,
  choicePicks,
  isTicked,
} from "./chat-choice.model";

const ui = phoneLook(chatChoiceLook);
const ROLE = { one: "radio", any: "checkbox", take: "button" } as const;
/** One line of a row's words at the phone's usual text size. */
const LINE = text("label").lineHeight ?? 0;

/** A card's rows. Each says for itself what it answers. */
export function ChatChoices({ children }: ChatChoicesProps) {
  return <View {...ui("all")}>{children}</View>;
}

/** One answer to a card: its mark, its words, what it stands at, its share. */
export function ChatChoice({
  hint,
  onPress,
  ...props
}: ChatChoiceProps & {
  /** What it answers, for a screen reader: a poll's question. */
  hint?: string;
  onPress: () => void;
}) {
  const { pick, label, count, held, off, says, spoken, names } = props;
  // Words grow with the phone's text size, so what stands on their first line
  // does too.
  const line = { height: LINE * useWindowDimensions().fontScale };
  const mark = ui("mark");
  const shape = CHOICE_MARK[pick];
  const bar = choiceBar(props);
  const row = (pressed: boolean) =>
    ui("row", { press: pressed ? "fill" : undefined });
  return (
    <>
      <Pressable
        testID={row(false).testID}
        {...pressTag(CHOICE_TRACK[pick])}
        accessibilityRole={ROLE[pick]}
        accessibilityLabel={says}
        accessibilityHint={hint}
        accessibilityValue={spoken ? { text: spoken } : undefined}
        accessibilityState={
          shape
            ? { checked: held, disabled: off }
            : { selected: held, disabled: off }
        }
        disabled={off}
        onPress={onPress}
        style={({ pressed }) => [row(pressed).style, styles.row]}
      >
        <View {...ui("line")}>
          {shape ? (
            <View {...mark} style={[mark.style, line]}>
              <ChoiceMark shape={shape} checked={held} disabled={off} />
            </View>
          ) : null}
          <View {...ui("named")}>
            <Text {...ui("label", choicePicks(props))}>
              {emojiText(label, "label")}
            </Text>
            {isTicked(props) ? (
              <View {...mark} style={[mark.style, line]}>
                <Symbol name="check" size="small" />
              </View>
            ) : null}
          </View>
          <Count>{count}</Count>
        </View>
        {bar ? <ProgressBar {...bar} /> : null}
      </Pressable>
      {names ? (
        <Text {...ui("names")} numberOfLines={NAMES_LINES}>
          {emojiText(names, "meta")}
        </Text>
      ) : null}
    </>
  );
}

function Count({ children }: { children: string }) {
  const count = ui("count");
  return (
    <Text {...count} style={[count.style, styles.figures]}>
      {children}
    </Text>
  );
}

const NAMES_LINES = 2;

const styles = StyleSheet.create({
  row: {
    // The rows touch, so a finger's height has to be the row's own.
    minHeight: size.touch,
    justifyContent: "center",
    marginHorizontal: -space[2],
  },
  figures: { fontVariant: ["tabular-nums"] },
});
