import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, space } from "@repo/theme/phone";
import { Wash } from "@repo/ui/phone/wash";
import { type WayBack, WayBackPlace } from "@repo/ui/phone/way-back";

/** An open file's name takes two lines at most, and the file has the rest. */
export const FILE_NAME_LINES = 2;

/**
 * An open file's screen, from Resources or from chat: the ground and the
 * wash, the header inside the safe area, then the file filling the rest. Not
 * `Screen`, whose content is one scroll view: the file scrolls and zooms
 * itself.
 */
export function FileFrame({
  back,
  header,
  children,
}: {
  back: WayBack | null;
  header: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <WayBackPlace back={back}>
        {() => (
          <>
            <Wash />
            <View style={[styles.header, { paddingTop: insets.top }]}>
              {header}
            </View>
            {children}
          </>
        )}
      </WayBackPlace>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  header: { paddingBottom: space[1.5] },
});
