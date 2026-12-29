import { size, space } from "@repo/theme/phone";
import {
  Pressable,
  type PressableProps,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useHoverWord } from "../hover-word/hover-word.phone";
import { phoneLook } from "../look/phone";
import { pressState, pressTag } from "../press-name/press-name.phone";
import { takeLook } from "./take.look";
import { type CardTake, takePicks, type TakeProps } from "./take.model";

export type { CardTake };

const ui = phoneLook(takeLook);

/** A card's button. The press that lies over it is the caller's, and says it. */
export function Take(props: TakeProps) {
  const { tone, button } = takePicks(props);
  return (
    <View {...ui("frame", { tone, button })}>
      <Text {...ui("word", { tone })} numberOfLines={1} adjustsFontSizeToFit>
        {props.word}
      </Text>
    </View>
  );
}

/** The press over a card's gold button, and the reason a greyed one gives. */
export function TakePress({
  take: { track, label, unmet, pending, onPress },
  onHold,
}: {
  take: CardTake;
  onHold?: PressableProps["onLongPress"];
}) {
  const { anchor, show: say, node: reason } = useHoverWord();
  return (
    <View ref={anchor} collapsable={false} style={styles.take}>
      <Pressable
        {...pressTag(track, pressState(unmet !== null, pending))}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={unmet ?? undefined}
        accessibilityState={{
          disabled: unmet !== null || pending,
          busy: pending,
        }}
        onPress={() => {
          if (unmet !== null) say(unmet);
          else if (!pending) onPress();
        }}
        onLongPress={onHold}
        style={StyleSheet.absoluteFill}
      />
      {unmet === null ? null : reason}
    </View>
  );
}

const styles = StyleSheet.create({
  // From the button to the card's own edges.
  take: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: size.taskTake + space[6],
  },
});
