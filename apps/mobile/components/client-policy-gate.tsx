import { type ReactNode, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Linking from "expo-linking";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SignetTokens } from "@repo/theme/signet";
import { BehindPage } from "@repo/ui/phone/in-front";
import { useClientPolicy } from "@/lib/client-policy";
import { launchGate } from "@/lib/launch/launch-gate";
import { OnboardingPrimaryButton } from "@/components/onboarding/onboarding-primary-button";
import { typeRole, useFrappTheme } from "@/lib/theme";

/** The update prompt's words. */
export const UPDATE_REQUIRED_COPY = {
  title: "This version of Frapp is out of date",
  body: "It's no longer supported. Update to the latest version to keep using Frapp.",
  cta: "Update Frapp",
  noLink: "Open your app store and update Frapp from there.",
  linkFailed:
    "Couldn't open the update link. Open your app store and update Frapp from there.",
} as const;

/**
 * The minimum-version gate (#2526): when the API says this build is below the
 * deployment's minimum, a full-screen update prompt covers the whole app and
 * nothing behind it can be reached.
 *
 * It wraps the app rather than being a route, for two reasons. A route can be
 * left by a deep link or a push tap, and this must not be leavable. And
 * everything that floats (the new tree's layer, `@repo/ui/phone/layer`) is
 * drawn inside what it wraps, so no open sheet or menu can paint over it.
 * While it blocks, the app underneath stays mounted (so push and auth keep
 * their state) but takes no touches and is hidden from screen readers. No page
 * of it is in front either (`BehindPage`), so the chat's photo library, which
 * Android draws above everything in the window, goes too.
 */
export function ClientPolicyGate({ children }: { children: ReactNode }) {
  const { updateRequired, updateUrl } = useClientPolicy();

  return (
    <View style={gateStyles.fill}>
      {/* One native view either way; toggling these props on a flattened
          wrapper would re-parent the whole app (patterns.md § Overlays). */}
      <View
        style={gateStyles.fill}
        collapsable={false}
        pointerEvents={updateRequired ? "none" : "auto"}
        accessibilityElementsHidden={updateRequired}
        importantForAccessibility={
          updateRequired ? "no-hide-descendants" : "auto"
        }
      >
        <BehindPage value={updateRequired}>{children}</BehindPage>
      </View>
      {updateRequired ? <UpdateRequiredScreen updateUrl={updateUrl} /> : null}
    </View>
  );
}

/**
 * The cover. What the member must see, so on taking over the screen a launch
 * logo still up gives way at once (#5449), a keyboard open underneath goes
 * down, the title is spoken, and Android's back button can't pop the navigator
 * hidden underneath.
 */
function UpdateRequiredScreen({ updateUrl }: { updateUrl: string | null }) {
  const copy = UPDATE_REQUIRED_COPY;
  const { tokens } = useFrappTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(tokens);
  const [linkFailed, setLinkFailed] = useState(false);

  useEffect(() => {
    launchGate.lift("now");
    Keyboard.dismiss();
    AccessibilityInfo.announceForAccessibility(copy.title);
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => true,
    );
    return () => subscription.remove();
  }, [copy.title]);

  // With the OS, not an in-app browser, so a store link opens the store app.
  async function openLink(url: string) {
    setLinkFailed(false);
    try {
      await Linking.openURL(url);
    } catch {
      setLinkFailed(true);
      // The line below speaks through its live region on Android. VoiceOver
      // has no live regions and focus stays on the button, so say it on iOS.
      if (Platform.OS === "ios") {
        AccessibilityInfo.announceForAccessibility(copy.linkFailed);
      }
    }
  }

  return (
    <View
      accessibilityViewIsModal
      style={[
        styles.screen,
        {
          paddingTop: insets.top + tokens.spacing.xl,
          paddingBottom: insets.bottom + tokens.spacing.xl,
        },
      ]}
    >
      <Text accessibilityRole="header" style={styles.title}>
        {copy.title}
      </Text>
      <Text style={styles.body}>{copy.body}</Text>

      {updateUrl ? (
        // The onboarding primary itself, so the gate's one button can't drift
        // from it in paint or press. It is house gold on its own terms: the
        // gate covers the whole app, chapter or none.
        <View style={styles.primarySlot}>
          <OnboardingPrimaryButton
            label={copy.cta}
            onPress={() => {
              void openLink(updateUrl);
            }}
          />
        </View>
      ) : (
        <Text style={styles.body}>{copy.noLink}</Text>
      )}

      {linkFailed ? (
        <Text accessibilityLiveRegion="polite" style={styles.errorText}>
          {copy.linkFailed}
        </Text>
      ) : null}
    </View>
  );
}

const gateStyles = StyleSheet.create({
  fill: { flex: 1 },
});

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    screen: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      justifyContent: "center",
      gap: tokens.spacing.md,
      paddingHorizontal: tokens.spacing.xl,
      backgroundColor: tokens.color.surface.background,
    },
    title: {
      ...typeRole(tokens.typography.role.headline),
      color: tokens.color.text.foreground,
    },
    body: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.mutedForeground,
    },
    primarySlot: {
      marginTop: tokens.spacing.sm,
    },
    errorText: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructive,
    },
  });
}
