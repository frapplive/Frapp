import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useMinutesShownRows } from "@repo/hooks/minutes-page";
import { size, space } from "@repo/theme/phone";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";

/**
 * A section of the minutes that shows its first few, then Show all
 * (`minutesPreviewCuts`): what was decided, Tasks and People. `children`
 * draws the ones that show, in whatever holds them.
 */
export function CutSection<T>({
  title,
  count,
  action,
  rows,
  shown,
  children,
}: {
  title: string;
  count: string | number;
  action?: ReactNode;
  rows: readonly T[];
  shown: number;
  children: (rows: readonly T[]) => ReactNode;
}) {
  const { visible, cuts, moreLabel, toggleAll } = useMinutesShownRows(
    rows,
    shown,
  );
  return (
    <View style={styles.section}>
      <SectionHeader title={title} count={count} action={action} />
      {rows.length > 0 ? children(visible) : null}
      {cuts ? (
        <View style={styles.more}>
          <LinkButton
            track="minutes: more label"
            label={moreLabel}
            onPress={toggleAll}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2] },
  more: { paddingHorizontal: size.screenInset, paddingTop: space[1] },
});
