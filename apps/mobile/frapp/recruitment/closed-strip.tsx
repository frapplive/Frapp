import { StyleSheet, Text, View } from "react-native";
import type { RushPipelineCandidate, RushStage } from "@repo/hooks";
import { rushClosedStrip } from "@repo/hooks/rush-close";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { StatusSymbol } from "../ui/status-symbol";

/**
 * The strip on a closed prospect's page (R15Recruit), web's on the phone:
 * that they are closed and why, "Closed · Said no to a bid", with its
 * symbol. Nothing on a prospect who isn't closed; where a bid stands is the
 * header's line.
 */
export function ClosedStrip({
  candidate,
  stages,
}: {
  candidate: RushPipelineCandidate;
  stages: readonly RushStage[];
}) {
  const strip = rushClosedStrip(candidate, stages);
  if (!strip) return null;
  return (
    <View style={styles.strip} testID="closed-strip">
      <StatusSymbol status={strip.status} word={strip.word} />
      <Text style={styles.lead}>{strip.lead}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  lead: { flex: 1, ...text("label", "semibold"), color: color.text },
});
