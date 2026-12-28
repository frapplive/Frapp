import { size, space } from "@repo/theme/phone";
import { Children, type ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { CardPress } from "../card-press/card-press.phone";
import { phoneLook } from "../look/phone";
import { classCardLook } from "./class-card.look";
import { classCardPicks, type ClassCardProps } from "./class-card.model";

const ui = phoneLook(classCardLook);

/** A class. What a press does is the caller's, around it. */
export function ClassCard(props: ClassCardProps) {
  const { code, name, line } = props;
  const picks = classCardPicks(props);
  return (
    <View {...ui("frame")}>
      <View {...ui("band", picks)}>
        <Text {...ui("code")}>{code}</Text>
      </View>
      <View {...ui("body", picks)}>
        {name ? (
          <Text {...ui("name", { size: picks.size })}>{name}</Text>
        ) : null}
        <Text {...ui("line", { size: picks.size })}>{line}</Text>
      </View>
    </View>
  );
}

/** A class under a finger. */
export function PressedClassCard({
  track,
  label,
  onOpen,
  ...drawn
}: {
  track: string;
  /** All it says, in one line. */
  label: string;
  onOpen: () => void;
} & Pick<ClassCardProps, "code" | "name" | "line" | "color">) {
  return (
    <CardPress track={track} label={label} onPress={onOpen} fills>
      <ClassCard {...drawn} />
    </CardPress>
  );
}

/** Classes in one line, running off the screen's edge to be swiped along. */
export function ClassStrip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="list"
      accessibilityLabel={label}
      contentContainerStyle={styles.strip}
    >
      {Children.map(children, (child) => (
        <View style={styles.inStrip}>{child}</View>
      ))}
    </ScrollView>
  );
}

/** Below this, in points of the words' own size, a class has the whole line. */
const TWO_ACROSS_FROM = 300;

/** Classes two to a line, or one where the words are set too large for two. */
export function ClassGrid({ children }: { children: ReactNode }) {
  const { width, fontScale } = useWindowDimensions();
  const across = width / fontScale < TWO_ACROSS_FROM ? 1 : 2;
  const cards = Children.toArray(children);
  const lines = Array.from(
    { length: Math.ceil(cards.length / across) },
    (_, line) => cards.slice(line * across, (line + 1) * across),
  );
  return (
    <View style={styles.grid}>
      {lines.map((line, at) => (
        <View key={at} style={styles.line}>
          {line.map((card, place) => (
            <View key={place} style={styles.inLine}>
              {card}
            </View>
          ))}
          {line.length < across ? <View style={styles.inLine} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { gap: space[2.5], paddingHorizontal: size.screenInset },
  inStrip: { width: size.classCardWide },
  grid: { gap: space[3], paddingHorizontal: size.screenInset },
  line: { flexDirection: "row", gap: space[3] },
  inLine: { flex: 1 },
});
