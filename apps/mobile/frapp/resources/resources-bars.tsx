import { StyleSheet, View } from "react-native";
import { RESOURCES_WORDS } from "@repo/hooks";
import { space } from "@repo/theme/phone";
import { Group } from "@repo/ui/phone/group";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";

/** Resources while it loads: the last meeting, then files; a folder is files. */
export function ResourcesBars({ folder = false }: { folder?: boolean }) {
  return (
    <Skeleton label={RESOURCES_WORDS.loading}>
      <View style={styles.page}>
        {folder ? null : (
          <View style={styles.section}>
            <SkeletonHeading />
            <SkeletonTicket next />
          </View>
        )}
        <View style={styles.section}>
          {folder ? null : <SkeletonHeading />}
          <Group>
            {Array.from({ length: 5 }, (_, row) => (
              <SkeletonRow
                key={row}
                lead="thing"
                width={row % 2 ? "medium" : "long"}
              />
            ))}
          </Group>
        </View>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[6] },
  section: { gap: space[1.5] },
});
