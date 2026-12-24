import { StyleSheet, View } from "react-native";
import { Stack } from "expo-router";
import { FrappFonts } from "../../fonts";
import { frappStackScreenLayout } from "../../root/frapp-error";
import { HouseProvider } from "../../house/house";
import { color } from "../../theme";
import { AskHost } from "../../ui/ask-host";
import { FrappUi } from "../../ui/provider";
import { Toaster } from "../../ui/toast";

/**
 * The frame of the screens before the app (`app/(auth)/_layout.tsx`):
 * sign-in, the Terms prompt, joining (Cutover 4.2, #6560), founding and
 * the chapter list (4.4), and Welcome back (4.6). The new
 * tree's fonts, provider and toast, but not the shell or its gate, which would
 * send a joiner with no chapter straight back here. Under `(auth)`, so a
 * signed-out invite visit reaches it.
 *
 * `covered` hides the open screen without unmounting it, so it keeps its
 * route and what was typed, and a signed-in member never sees sign-in flash.
 */
export function JoinLayout({ covered = false }: { covered?: boolean }) {
  return (
    <FrappFonts>
      <FrappUi>
        <View
          style={styles.fill}
          accessibilityElementsHidden={covered}
          importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
          aria-hidden={covered}
        >
          <HouseProvider>
            <Stack
              screenOptions={{ headerShown: false, animation: "fade" }}
              screenLayout={frappStackScreenLayout}
            />
          </HouseProvider>
        </View>
        {covered ? (
          <View
            testID="join-cover"
            style={[StyleSheet.absoluteFill, styles.cover]}
          />
        ) : null}
        <Toaster />
        <AskHost />
      </FrappUi>
    </FrappFonts>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  cover: { backgroundColor: color.ground },
});
