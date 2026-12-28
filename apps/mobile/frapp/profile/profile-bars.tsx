import { StyleSheet, View } from "react-native";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { color, radius, size, space, useNarrowPhone } from "@repo/theme/phone";
import { NameCardBars } from "../ui/name-card-bars";
import { Group } from "@repo/ui/phone/group";
import { Skeleton, SkeletonWords } from "@repo/ui/phone/skeleton";

/** Your numbers, on their way: the strip they stand in. */
export function FigureBars() {
  return (
    <View style={styles.figures}>
      {[0, 1, 2].map((figure) => (
        <View key={figure} style={styles.figure}>
          <SkeletonWords size="title" width="short" />
          <SkeletonWords size="meta" width="medium" />
        </View>
      ))}
    </View>
  );
}

/** Your facts, on their way: a label beside its value (`FactRow`). */
export function FactBars() {
  const narrow = useNarrowPhone();
  return (
    <Skeleton label={OWN_PROFILE_WORDS.loading}>
      <Group>
        {[0, 1, 2].map((fact) => (
          <View key={fact} style={styles.fact}>
            <View style={narrow ? styles.labelSmall : styles.label}>
              <SkeletonWords size="label" width="long" />
            </View>
            <View style={styles.value}>
              <SkeletonWords size="body" width="medium" />
            </View>
          </View>
        ))}
      </Group>
    </Skeleton>
  );
}

/** Your card and your numbers while your profile loads. */
export function ProfileBars() {
  return (
    <Skeleton label={OWN_PROFILE_WORDS.loading}>
      <View style={styles.top}>
        <NameCardBars />
        <FigureBars />
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  top: { gap: space[4], paddingHorizontal: size.screenInset },
  figures: {
    flexDirection: "row",
    paddingVertical: space[3],
    borderRadius: radius.pane,
    backgroundColor: color.pane,
  },
  figure: { flex: 1, paddingHorizontal: space[4] },
  fact: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.row,
    paddingHorizontal: size.controlInset,
  },
  label: { width: size.factLabel },
  labelSmall: { width: size.factLabelSmall },
  value: { flex: 1 },
});
