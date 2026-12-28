import { StyleSheet, Text } from "react-native";
import type { PointLine } from "@repo/hooks/profile-records";
import { color, text } from "@repo/theme/phone";
import { KindDay } from "@repo/ui/phone/kind-mark";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";

/** Every line behind someone's points: its day on its kind's color, and its amount. */
export function PointLines({ lines }: { lines: readonly PointLine[] }) {
  return (
    <Group>
      {lines.map((line) => (
        <Row
          key={line.id}
          size="base"
          lead={<KindDay color={line.color} day={line.day} />}
          title={line.title}
          meta={line.meta || undefined}
          label={line.spoken}
          wrap
          trailing={<Text style={styles.amount}>{line.amount}</Text>}
        />
      ))}
    </Group>
  );
}

const styles = StyleSheet.create({
  amount: {
    ...text("bodyLarge", "bold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
