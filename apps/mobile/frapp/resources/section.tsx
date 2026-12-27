import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { space } from "@repo/theme/phone";
import { SectionHeader } from "@repo/ui/phone/section-header";

/** A heading in Resources, its count, and what is under it. */
export function Section({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <SectionHeader
        title={title}
        count={count?.toLocaleString("en-US")}
        action={action}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ section: { gap: space[1.5] } });
