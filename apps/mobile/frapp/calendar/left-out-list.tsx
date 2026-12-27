import { ScrollView, StyleSheet, Text, View } from "react-native";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";

/**
 * How tall the list stands before it scrolls, so the bubble stays small: a
 * half row last, which says there is more under it.
 */
const LIST_HEIGHT = size.touch * 5.5;

/** One of those Everyone leaves out: a role, or members with no base role. */
export interface LeftOutLine {
  id: string;
  name: string;
  /** How many members it is, or `null` when that can't be read. */
  count: number | null;
  /** The role's own colour, or `null` for none. */
  color: string | null;
  /** Brought in beside Everyone. */
  added: boolean;
}

/**
 * Whom Everyone leaves out, in the bubble under New event's Not invited row
 * and New task's Left out row (#8816): each with how many they are and the
 * button that brings them in, or, once in, its word and the × that puts
 * them back. Web
 * draws the same as chips in the row and beside Everyone.
 */
export function LeftOutList({
  lines,
  words,
  track,
  onChange,
}: {
  lines: readonly LeftOutLine[];
  words: {
    add: string;
    /** Beside one brought in: "Invited". */
    added: string;
    /** Each control's own name: "Add Alumni", "Remove Alumni". */
    addNamed: (name: string) => string;
    removeNamed: (name: string) => string;
  };
  /** What its presses are recorded under: names never are. */
  track: string;
  onChange: (id: string, added: boolean) => void;
}) {
  return (
    <ScrollView style={styles.scroll} accessibilityRole="list">
      {lines.map((each) => (
        <View key={each.id} style={styles.line}>
          <View
            style={[
              styles.dot,
              { backgroundColor: each.color ?? color.textMuted },
            ]}
          />
          <Text numberOfLines={1} style={styles.name}>
            {each.name}
          </Text>
          {each.count === null ? null : (
            <Text style={styles.count}>{each.count}</Text>
          )}
          <View style={styles.spacer} />
          {each.added ? <Text style={styles.count}>{words.added}</Text> : null}
          {each.added ? (
            <IconButton
              track={`${track}: put back`}
              symbol="close"
              size="small"
              label={words.removeNamed(each.name)}
              onPress={() => onChange(each.id, false)}
            />
          ) : (
            <Button
              track={`${track}: add`}
              size="small"
              label={words.add}
              says={words.addNamed(each.name)}
              onPress={() => onChange(each.id, true)}
            />
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: LIST_HEIGHT },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.touch,
    paddingHorizontal: space[2],
  },
  dot: { width: size.dot, height: size.dot, borderRadius: radius.full },
  // A long role's name gives way; its count and its button never do.
  name: { flexShrink: 1, ...text("body"), color: color.text },
  count: { ...text("body"), color: color.textMuted },
  spacer: { flex: 1 },
});
