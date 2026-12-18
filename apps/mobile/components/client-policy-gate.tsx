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
import { APP_MOVED_WORDS } from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { useClientPolicy } from "@/lib/client-policy";
import { launchGate } from "@/lib/launch/launch-gate";
import { OnboardingPrimaryButton } from "@/components/onboarding/onboarding-primary-button";
import { OverlayLayer } from "@/components/overlay-layer";
import { typeRole, useFrappTheme } from "@/lib/theme";

/** `spec/ui/design-system/writing.md` § Update required (mobile, global). */
export const UPDATE_REQUIRED_COPY = {
  title: "This version of Frapp is out of date",
  body: "It's no longer supported. Update to the latest version to keep using Frapp.",
  cta: "Update Frapp",
  noLink: "Open your app store and update Frapp from there.",
  linkFailed:
    "Couldn't open the update link. Open your app store and update Frapp from there.",
} as const;

/** The words the gate shows: the update prompt, or the moved notice (#7334). */
type GateCopy = {
  title: string;
  body: string;
  cta: string;
  noLink: string;
  linkFailed: string;
};

const MOVED_GATE_COPY: GateCopy = {
  title: APP_MOVED_WORDS.title,
  body: APP_MOVED_WORDS.line,
  cta: APP_MOVED_WORDS.getApp,
  noLink: APP_MOVED_WORDS.noLink,
  linkFailed: APP_MOVED_WORDS.linkFailed,
};

/**
 * The minimum-version gate (#2526): when the API says this build is below the
 * deployment's minimum, a full-screen update prompt covers the whole app and
 * nothing behind it can be reached.
 *
 * It wraps the app rather than being a route, for two reasons. A route can be
 * left by a deep link or a push tap, and this must not be leavable. And it has
 * to sit above `BottomSheetModalProvider`, whose portal would otherwise draw an
 * open sheet over it; `app/_layout.tsx` mounts it just outside that provider.
 * While it blocks, the app underneath stays mounted (so push and auth keep
 * their state) but takes no touches and is hidden from screen readers.
 *
 * The app's overlay layer (`overlay-layer.tsx`) is mounted here, inside what
 * the prompt covers, so no overlay drawn there can paint over the prompt or
 * take a touch it blocks (patterns.md § Overlays).
 *
 * On a staging whose chapter moved to production the same screen says so
 * instead, and its button opens the store app (`moved`, #7334).
 */
export function ClientPolicyGate({ children }: { children: ReactNode }) {
  const { updateRequired, updateUrl, moved } = useClientPolicy();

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
        <OverlayLayer>{children}</OverlayLayer>
      </View>
      {updateRequired ? (
        <UpdateRequiredScreen
          updateUrl={updateUrl}
          copy={moved ? MOVED_GATE_COPY : UPDATE_REQUIRED_COPY}
        />
      ) : null}
    </View>
  );
}

function UpdateRequiredScreen({
  updateUrl,
  copy,
}: {
  updateUrl: string | null;
  copy: GateCopy;
}) {
  const { tokens } = useFrappTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(tokens);
  const [linkFailed, setLinkFailed] = useState(false);

  useEffect(() => {
    // The prompt is what the member must see, so a launch logo still up
    // waiting on the screen behind it gives way at once (#5449).
    launchGate.lift("now");
    // A keyboard open underneath would otherwise stay up over the prompt.
    Keyboard.dismiss();
    AccessibilityInfo.announceForAccessibility(copy.title);
    // Android's back button would pop the navigator hidden underneath.
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => true,
    );
    return () => subscription.remove();
  }, [copy.title]);

  async function openUpdate(url: string) {
    setLinkFailed(false);
    try {
      // The OS, not an in-app browser: a store link opens the store app.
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
              void openUpdate(updateUrl);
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
