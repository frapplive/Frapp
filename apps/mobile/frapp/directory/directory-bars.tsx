import { StyleSheet, View } from "react-native";
import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { size, space } from "@repo/theme/phone";
import { Group } from "@repo/ui/phone/group";
import {
  Skeleton,
  SkeletonFace,
  SkeletonHeading,
  SkeletonRow,
  SkeletonWords,
} from "@repo/ui/phone/skeleton";

const NAMES = ["medium", "short", "medium", "long", "short", "medium"] as const;

/** The Directory's list while it loads, under its officers where it has them. */
export function DirectoryBars({ led = false }: { led?: boolean }) {
  return (
    <Skeleton label={WORDS.loading}>
      <View style={styles.page}>
        {led ? (
          <View>
            <SkeletonHeading />
            <View style={styles.strip}>
              {NAMES.slice(0, 5).map((_, at) => (
                <View key={at} style={styles.person}>
                  <SkeletonFace size="strip" />
                  <SkeletonWords size="label" width="medium" centered />
                </View>
              ))}
            </View>
          </View>
        ) : null}
        <View>
          {led ? <SkeletonHeading /> : null}
          <Group>
            {NAMES.map((width, row) => (
              <SkeletonRow key={row} lead="member" width={width} />
            ))}
          </Group>
        </View>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4] },
  strip: {
    flexDirection: "row",
    gap: space[2],
    overflow: "hidden",
    paddingTop: space[1],
  },
  person: { width: size.person, alignItems: "center", gap: space[1.5] },
});
