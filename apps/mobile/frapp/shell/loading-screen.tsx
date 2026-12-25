import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { LOADING_WORDS } from "@repo/validation";
import { size, space } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonLine, SkeletonRow } from "../ui/states";

/**
 * The new Frapp on its way (3H, #7693; board P3HPhoneLoading): while the
 * preview switch or the gate's reads have not answered, the screen is the
 * still shape of rows, never a blank ground or a spinner. A screen
 * that knows its name passes it, so its header is drawn at once,
 * and one that was pushed keeps its way back.
 */
export function LoadingScreen({
  title,
  back = false,
  views,
  headerFloats = false,
  children,
}: {
  title?: string;
  back?: boolean;
  /** The header's own row of lists or tabs, on its way. */
  views?: ReactNode;
  /** The screen it becomes floats its header, so its content starts under it. */
  headerFloats?: boolean;
  /** The screen's own loading shape, when it has one. */
  children?: ReactNode;
}) {
  return (
    <Screen
      refreshable
      headerFloats={headerFloats}
      // With no name yet its place is kept, so the rows start where the
      // screen's own will, and not behind the clock.
      header={
        <Header title={title} lead={back ? "back" : "none"} views={views} />
      }
    >
      {children ?? <RowsBars title={title} />}
    </Screen>
  );
}

function RowsBars({ title }: { title?: string }) {
  return (
    <Skeleton label={title ? LOADING_WORDS.page(title) : LOADING_WORDS.label}>
      <View style={styles.body}>
        <View style={styles.inset}>
          <SkeletonLine width="short" />
        </View>
        <Group>
          <SkeletonRow width="long" />
          <SkeletonRow />
          <SkeletonRow width="long" />
        </Group>
        <View style={styles.inset}>
          <SkeletonLine width="short" />
        </View>
        <Group>
          <SkeletonRow />
          <SkeletonRow width="long" />
        </Group>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
});
