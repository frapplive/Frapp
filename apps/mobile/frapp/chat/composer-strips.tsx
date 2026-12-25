import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ComposerModel } from "@repo/chat-core/composer-model";
import {
  color,
  composerAnatomy as anatomy,
  space,
  text,
} from "@repo/theme/phone";
import { DictationOver } from "../ui/dictation";
import { dropParts } from "../ui/drop-foot";

/**
 * What is read over the words: why Send waits, and why a try at dictation
 * ended short, in the model's order. A send that failed is said in an error
 * toast instead (#8544).
 */
export function ComposerOver({
  model,
  dictated,
}: {
  model: ComposerModel;
  dictated: ComponentProps<typeof DictationOver>;
}) {
  const over = model.parts.filter((part) => part !== "box");
  if (over.length === 0) return null;
  const parts = {
    drop: null,
    dictated: <DictationOver key="dictated" {...dictated} />,
    status: (
      <Text
        key="status"
        testID="composer-status"
        accessibilityRole="alert"
        style={styles.hold}
      >
        {model.status.join("\n")}
      </Text>
    ),
  };
  return (
    <View style={[dropParts.line, styles.over]} testID="composer-over">
      {over.map((part) => parts[part])}
    </View>
  );
}

// Every size, gap and colour here is the composer's anatomy
// (`composerAnatomy`), the same values web's stylesheet is written from.
const styles = StyleSheet.create({
  over: { gap: anatomy.lines, marginBottom: space[2] },
  hold: { ...text("small"), color: color.textMuted },
});
