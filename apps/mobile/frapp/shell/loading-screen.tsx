import { StyleSheet, View } from "react-native";
import { LOADING_WORDS } from "@repo/validation";
import { size, space } from "../theme";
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
}: {
  title?: string;
  back?: boolean;
}) {
  return (
    <Screen
      refreshable
      header={
        title || back ? (
          <Header title={title} lead={back ? "back" : "none"} />
        ) : undefined
      }
    >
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
});
