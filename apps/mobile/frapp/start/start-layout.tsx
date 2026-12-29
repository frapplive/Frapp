import { StyleSheet, View } from "react-native";
import { Redirect, Slot } from "expo-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ComponentType,
} from "react";
import { doorLight } from "../house/door-light";
import { HouseProvider } from "../house/house";
import { frappStackScreenLayout } from "../root/frapp-error";
import { MoveTiming } from "../shell/move-timer";
import { color, timing } from "@repo/theme/phone";
import { AskHost } from "../ui/ask-host";
import { Bar } from "@repo/ui/phone/bar";
import { BarHost } from "@repo/ui/phone/bar-host";
import { useHoldContent } from "@repo/ui/phone/hold-content";
import { FrappUi } from "../ui/provider";
import { Toaster } from "@repo/ui/phone/toast";
import { AppAhead } from "./app-ahead";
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
 * in, joining, starting a chapter, the Terms. The new tree's provider and
 * toast, but not the shell or its gate, which would send someone with no
 * chapter straight back here.
 *
 * One house stands behind all of them (`HouseProvider`), so a screen takes the
 * place of the last with no transition of its own (`Slot`): what moves is the
 * house. It isn't unmounted to send an account elsewhere either (`to`, drawn
 * in here), or the walk from the street to the room would start over.
 *
 * The routes are always drawn, from the first render: while they aren't, the
 * router has no open route here and calls it `/chapters`, the first file.
 */
export function StartLayout({
  screen = "shown",
  to = null,
  opens = false,
}: {
  screen?: StartScreen;
  /** Where this account belongs instead. */
  to?: string | null;
  /**
   * `to` is the app, from signing in: the door opens onto it first, while what
   * the app opens on is read (`AppAhead`).
   */
  opens?: boolean;
}) {
  const covered = screen === "covered";
  const [open, setOpen] = useState(false);
  const [isAppIn, setAppIn] = useState(false);
  const [isLate, setLate] = useState(false);
  // The app is never kept behind a picture of its door, nor behind its own
  // reads: past the longest the house stays it says for itself what is out.
  useEffect(() => {
    if (!opens) return;
    const door = setTimeout(() => setOpen(true), timing.doorOpens);
    const late = setTimeout(() => setLate(true), timing.houseStays);
    return () => {
      clearTimeout(door);
      clearTimeout(late);
    };
  }, [opens]);
  const heardAppIn = useCallback(() => setAppIn(true), []);
  const goes = to !== null && (!opens || (open && isAppIn) || isLate);
  useLayoutEffect(() => {
    if (!opens) return;
    doorLight.ready();
    return doorLight.notNeeded;
  }, [opens]);
  // Before the redirect, which is an effect: the light is on by the time these
  // screens are taken down.
  useLayoutEffect(() => {
    if (opens && goes) doorLight.on();
  }, [opens, goes]);
  const away = useMemo(
    () => ({
      words: screen !== "shown" || opens,
      through: opens ? () => setOpen(true) : null,
    }),
    [screen, opens],
  );
  return (
    <FrappUi>
      <View
        style={styles.fill}
        // Covering it comes with the redirect that takes these screens down.
        // Without this Android moves the house to a new parent just then, while
        // the old one still holds it for the way out, and the app closes (#7504).
        collapsable={false}
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
        aria-hidden={covered}
      >
        <HouseProvider>
          <AwayProvider value={away}>
            {/* For a page that opens from outside, as a council's code does:
                its own button, with nothing to ask or find here. */}
            <BarHost draw={(bar) => <Bar {...bar} line={null} />}>
              {/* Click to content (#7604), as in the shell. */}
              <MoveTiming>
                <Routes screenLayout={frappStackScreenLayout} />
              </MoveTiming>
            </BarHost>
          </AwayProvider>
        </HouseProvider>
      </View>
      {covered ? <Cover /> : null}
      <Toaster />
      <AskHost />
      {opens ? <AppAhead onIn={heardAppIn} /> : null}
      {goes ? <Redirect href={to} /> : null}
    </FrappUi>
  );
}

/** Over the open screen, whose content isn't there while it is. */
function Cover() {
  useHoldContent();
  return (
    <View
      testID="start-cover"
      style={[StyleSheet.absoluteFill, styles.cover]}
    />
  );
}

/**
 * `Slot` hands `screenLayout` to its navigator, and its types leave it out.
 * Each screen's own boundary goes in there: around `Slot`, a screen that
 * threw would take the open route down with it.
 */
const Routes = Slot as ComponentType<{
  screenLayout: typeof frappStackScreenLayout;
}>;

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.ground },
  cover: { backgroundColor: color.ground },
});
