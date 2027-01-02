import { ScrollView, StyleSheet, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  ReduceMotion,
} from "react-native-reanimated";
import type { plusCreatePills } from "@repo/chat-core/plus-menu";
import type { CreateKind } from "@repo/hooks/create-drafts";
import { color, motion, radius, size, space } from "@repo/theme/phone";
import { useUi } from "@repo/ui/phone/around";
import { Button } from "@repo/ui/phone/button";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { CREATE_CARD_WORDS } from "@repo/validation";

/** Each form's symbol, as web's `CREATE_ICONS`. */
const SYMBOLS: Record<CreateKind, SymbolName> = {
  poll: "poll",
  event: "event",
  find_time: "findTime",
  task: "task",
};

/** Each pill's recorded name (`press-name`): its label comes from the model. */
const TRACKS: Record<CreateKind, string> = {
  poll: "composer: poll",
  event: "composer: event",
  find_time: "composer: find a time",
  task: "composer: task",
};

const COMES = motion.context.duration;
const slidesIn = FadeInDown.duration(COMES).reduceMotion(ReduceMotion.Never);
const fadesIn = FadeIn.duration(motion.standard.duration).reduceMotion(
  ReduceMotion.Never,
);
const goes = FadeOut.duration(motion.standard.duration).reduceMotion(
  ReduceMotion.Never,
);

/**
 * What the plus offers to make, in a row over the bar while its library is
 * out (#9544): Poll, Event, Find a time and Task, as the shared
 * `plusCreatePills` gives them for this member. One that can't be made now is
 * grey and a press says why ("Reconnect first"); one whose form keeps a draft
 * carries a dot. They come and go with the library.
 */
export function ComposerPills({
  pills,
  drafts,
  onOpen,
}: {
  pills: ReturnType<typeof plusCreatePills>;
  drafts: ReadonlySet<CreateKind>;
  onOpen: (kind: CreateKind) => void;
}) {
  const { reduceMotion } = useUi();
  return (
    <Animated.View
      entering={reduceMotion ? fadesIn : slidesIn}
      exiting={goes}
      testID="composer-pills"
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.row}
      >
        {pills.map(({ kind, label, why }) => {
          const kept = drafts.has(kind);
          return (
            <View key={kind}>
              <Button
                label={label}
                says={kept ? `${label}, ${CREATE_CARD_WORDS.draft}` : undefined}
                track={TRACKS[kind]}
                symbol={SYMBOLS[kind]}
                size="small"
                unmet={why}
                onPress={() => onOpen(kind)}
              />
              {kept ? (
                <View
                  pointerEvents="none"
                  style={styles.dot}
                  testID={`composer-pill-draft-${kind}`}
                />
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  dot: {
    position: "absolute",
    top: 0,
    right: 0,
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
    backgroundColor: color.text,
  },
});
