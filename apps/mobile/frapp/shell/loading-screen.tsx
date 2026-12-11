import { StyleSheet, View } from "react-native";
import { size, space } from "../theme";
import { Header } from "../ui/header";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonLine, SkeletonRow } from "../ui/states";

/** What a screen reader hears while it loads, when the screen has no name. */
export const LOADING_WORDS = { label: "Loading" } as const;

/**
 * The new Frapp on its way (3H, #7693; board P3HPhoneLoading): while the
 * preview switch or the gate's reads have not answered, the screen is the
 * still shape of rows, never a blank ground or a spinner (P4.3). A screen
 * that knows its name passes it, so its header is drawn at once.
 */
export function LoadingScreen({ title }: { title?: string }) {
  return (
    <Screen header={title ? <Header title={title} /> : undefined}>
      <Skeleton label={title ? `Loading ${title}` : LOADING_WORDS.label}>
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
