import { StyleSheet, View } from "react-native";
import { RESOURCES_WORDS } from "@repo/hooks";
import { size, space } from "@repo/theme/phone";
import { Group } from "../ui/row";
import {
  Skeleton,
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
} from "../ui/states";

/** Resources while it loads: its search over Changed lately and the folders. */
export function ResourcesBars() {
  return (
    <Skeleton label={RESOURCES_WORDS.loading}>
      <View style={styles.body}>
        <View style={styles.field}>
          <SkeletonControl />
        </View>
        {[3, 4].map((rows) => (
          <View key={rows} style={styles.section}>
            <SkeletonHeading over="section" />
            <Group>
              {Array.from({ length: rows }, (_, row) => (
                <SkeletonRow
                  key={row}
                  lead="thing"
                  width={row % 2 ? "medium" : "long"}
                />
              ))}
            </Group>
          </View>
        ))}
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  field: { paddingHorizontal: size.screenInset },
  section: { gap: space[1] },
});
