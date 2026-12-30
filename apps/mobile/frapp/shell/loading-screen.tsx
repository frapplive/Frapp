import type { PictureName } from "@repo/theme/pictures";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { LOADING_WORDS } from "@repo/validation";
import { size, space } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonLine, SkeletonRow } from "@repo/ui/phone/skeleton";

/**
 * A screen on its way (3H, #7693; board P3HPhoneLoading): while the gate's
 * reads have not answered, the screen is the still shape of rows, never a
 * blank ground or a spinner. A screen
 * that knows its name passes it, so its header is drawn at once.
 */
export function LoadingScreen({
  title,
  picture,
  view,
  children,
}: {
  title?: string;
  picture?: PictureName;
  /** The view its page opens on, on its way. */
  view?: ReactNode;
  /** The screen's own loading shape, when it has one. */
  children?: ReactNode;
}) {
  return (
    <Screen
      refreshable
      // With no name yet its place is kept, so the rows start where the
      // screen's own will, and not behind the clock.
      header={<Header title={title} picture={picture} view={view} />}
    >
      {children ?? <RowsBars title={title} />}
    </Screen>
  );
}

/** The still shape of rows, for a screen that draws its own header. */
export function RowsBars({ title }: { title?: string }) {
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
