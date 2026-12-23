import { StyleSheet, View } from "react-native";
import {
  Redirect,
  Slot,
  useGlobalSearchParams,
  usePathname,
} from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FrappFonts } from "../fonts";
import { HouseProvider } from "../house/house";
import { FrappScreenBoundary } from "../root/frapp-error";
import { color, timing } from "../theme";
import { AskHost } from "../ui/ask-host";
import { FrappUi } from "../ui/provider";
import { Toaster } from "../ui/toast";
import { AwayProvider } from "./away";

/**
 * What the frame does with the open screen:
 *
 * - `shown`: it is the one to be on.
 * - `away`: its words go and the house stays, while the app finds out where an
 *   account that has just signed in goes.
 * - `covered`: nothing shows, on a phone that opened already signed in, so a
 *   member never sees sign-in flash by.
 */
export type StartScreen = "shown" | "away" | "covered";

/**
 * The frame of the screens before the app (`app/(auth)/_layout.tsx`): signing
 * in, joining, starting a chapter, the Terms. The new tree's fonts, provider
 * and toast, but not the shell or its gate, which would send someone with no
 * chapter straight back here.
 *
 * One house stands behind all of them (`HouseProvider`), so a screen takes the
 * place of the last with no transition of its own (`Slot`): what moves is the
 * house. It isn't unmounted to send an account elsewhere either (`to`, drawn
 * in here), or the walk from the street to the room would start over.
 */
export function StartLayout({
  screen = "shown",
  to = null,
  opens = false,
}: {
  screen?: StartScreen;
  /** Where this account belongs instead. */
  to?: string | null;
  /** `to` is the app, from signing in: the door opens onto it first. */
  opens?: boolean;
}) {
  const covered = screen === "covered";
  const [open, setOpen] = useState(false);
  // The app is never kept behind a picture of its door.
  useEffect(() => {
    if (!opens) return;
    const timer = setTimeout(() => setOpen(true), timing.doorOpens);
    return () => clearTimeout(timer);
  }, [opens]);
  const away = useMemo(
    () => ({
      words: screen !== "shown" || opens,
      through: opens ? () => setOpen(true) : null,
    }),
    [screen, opens],
  );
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
            <AwayProvider value={away}>
              <OpenScreen />
            </AwayProvider>
          </HouseProvider>
        </View>
        {covered ? (
          <View
            testID="start-cover"
            style={[StyleSheet.absoluteFill, styles.cover]}
          />
        ) : null}
        <Toaster />
        <AskHost />
        {to && (open || !opens) ? <Redirect href={to} /> : null}
      </FrappUi>
    </FrappFonts>
  );
}

/** The route, in a boundary of its own, as every screen of the app is. */
function OpenScreen() {
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  return (
    <FrappScreenBoundary
      key={pathname}
      route={pathname.slice(1)}
      resetKey={JSON.stringify(params)}
      kind="frapp-screen"
    >
      <Slot />
    </FrappScreenBoundary>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.ground },
  cover: { backgroundColor: color.ground },
});
