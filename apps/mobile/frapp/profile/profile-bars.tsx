import { StyleSheet, View } from "react-native";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { size, space } from "@repo/theme/phone";
import { Group } from "../ui/row";
import { Skeleton, SkeletonFace, SkeletonWords } from "../ui/states";

/** The numbers under your name, on their way. */
export function FigureBars() {
  return (
    <View style={styles.figures}>
      {[0, 1, 2].map((figure) => (
        <View key={figure} style={styles.figure}>
          <SkeletonWords size="title" />
          <SkeletonWords size="meta" width="long" />
        </View>
      ))}
    </View>
  );
}

/** A label over its words (`StackedRow`): your bio, your roles. */
function StackedBars({ width }: { width: "long" | "full" }) {
  return (
    <View style={styles.stacked}>
      <SkeletonWords size="meta" width="short" />
      <SkeletonWords size="label" width={width} />
    </View>
  );
}

/** A label beside its value (`OwnFactRow`). */
function FactBars() {
  return (
    <View style={styles.fact}>
      <View style={styles.factLabel}>
        <SkeletonWords size="label" width="long" />
      </View>
      <View style={styles.factValue}>
        <SkeletonWords size="label" width="medium" />
      </View>
    </View>
  );
}

/** Your card, on its way. */
export function CardBars() {
  return (
    <Skeleton label={OWN_PROFILE_WORDS.loading}>
      <Group>
        <StackedBars width="full" />
        <StackedBars width="long" />
        <FactBars />
        <FactBars />
        <FactBars />
      </Group>
    </Skeleton>
  );
}

/** Your Profile while it loads: your photo and name over your card. */
export function ProfileBars() {
  return (
    <>
      <View style={styles.top}>
        <SkeletonFace size="portrait" />
        <View style={styles.name}>
          <SkeletonWords size="display" width="full" />
          <View style={styles.status}>
            <SkeletonWords size="label" width="full" />
          </View>
        </View>
        <View style={styles.figuresUnder}>
          <FigureBars />
        </View>
      </View>
      <CardBars />
    </>
  );
}

const styles = StyleSheet.create({
  top: {
    alignItems: "center",
    gap: space[3],
    paddingTop: space[4],
    paddingBottom: space[5],
  },
  name: { width: "50%", alignItems: "center", gap: space[1] },
  status: { width: "40%" },
  figuresUnder: { paddingTop: space[1] },
  figures: { flexDirection: "row", gap: space[8] },
  figure: { width: size.faceCard, gap: space[0.5] },
  stacked: {
    gap: space[0.5],
    paddingVertical: space[2.5],
    paddingHorizontal: size.controlInset,
  },
  fact: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.row,
    paddingHorizontal: size.controlInset,
  },
  factLabel: { width: "33%" },
  factValue: { flex: 1 },
});
