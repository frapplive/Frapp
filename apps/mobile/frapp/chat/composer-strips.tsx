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
import { menuParts } from "../ui/menu";

/**
 * What is read over the box: why Send waits, and why a try at dictation ended
 * short, in the model's order. A send that failed is said in an error toast
 * instead (#8544), and what is being replied to or changed sits inside the
 * box (`ComposerQuote`, #8755). It sits on a solid card, since the messages
 * pass under the composer (the glass rule, #6445).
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
    <View style={[menuParts.surface, styles.over]} testID="composer-over">
      {over.map((part) => parts[part])}
    </View>
  );
}

// Every size, gap and colour here is the composer's anatomy
// (`composerAnatomy`), the same values web's stylesheet is written from.
const styles = StyleSheet.create({
  over: { gap: anatomy.lines, paddingHorizontal: space[2.5] },
  hold: { ...text("small"), color: color.textMuted },
});
