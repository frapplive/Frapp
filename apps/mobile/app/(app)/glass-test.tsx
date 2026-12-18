import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassTest } from "@/frapp/dev/glass-test";
import { TestScreenGate } from "@/frapp/dev/test-screen-gate";
import { color } from "@/frapp/theme";

/**
 * The glass test (#3545): measures on a real phone whether the new Frapp's
 * glass bars can blur what scrolls under them, deleted once it has its
 * answer. For a build for development or the ring proof's tester; any other
 * member is sent home (#8191). It draws its own bars, so it keeps clear of
 * the status bar and the home indicator here; every other new screen is a
 * `Screen`.
 */
export default function NewFrappGlassTest() {
  const insets = useSafeAreaInsets();
  return (
    <TestScreenGate>
      <View
        style={[
          styles.screen,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <GlassTest />
      </View>
    </TestScreenGate>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
});
