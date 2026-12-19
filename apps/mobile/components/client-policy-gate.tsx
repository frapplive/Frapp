import { type ReactNode, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Linking from "expo-linking";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  APP_MOVED_DEVICES,
  APP_MOVED_WORDS,
  type AppMovedDevice,
} from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { useClientPolicy } from "@/lib/client-policy";
import { launchGate } from "@/lib/launch/launch-gate";
import { OnboardingPrimaryButton } from "@/components/onboarding/onboarding-primary-button";
import { DisclosureGlyph } from "@/components/control-glyphs";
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
 * On a staging whose chapter moved to production the cover says so instead
 * (`moved`, #7334), and lists how to get the real app on each device, this
 * phone's unfolded, in the words the staging web shows
 * (`apps/web/frapp/root/app-moved.tsx`).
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
        moved ? (
          <MovedScreen />
        ) : (
          <UpdateRequiredScreen updateUrl={updateUrl} />
        )
      ) : null}
    </View>
  );
}

/**
 * What either cover does on taking over the screen: it is what the member
 * must see, so a launch logo still up gives way at once (#5449), a keyboard
 * open underneath goes down, the title is spoken, and Android's back button
 * can't pop the navigator hidden underneath.
 */
function useCoverTakesOver(title: string) {
  useEffect(() => {
    launchGate.lift("now");
    Keyboard.dismiss();
    AccessibilityInfo.announceForAccessibility(title);
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => true,
    );
    return () => subscription.remove();
  }, [title]);
}

/**
 * Opens a link with the OS, not an in-app browser, so a store link opens
 * the store app. `failed` turns true when the OS refuses it.
 */
function useOpenLink(failedWords: string) {
  const [failed, setFailed] = useState(false);
  async function open(url: string) {
    setFailed(false);
    try {
      await Linking.openURL(url);
    } catch {
      setFailed(true);
      // The line below speaks through its live region on Android. VoiceOver
      // has no live regions and focus stays on the button, so say it on iOS.
      if (Platform.OS === "ios") {
        AccessibilityInfo.announceForAccessibility(failedWords);
      }
    }
  }
  return { failed, open };
}

function UpdateRequiredScreen({ updateUrl }: { updateUrl: string | null }) {
  const copy = UPDATE_REQUIRED_COPY;
  const { tokens } = useFrappTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(tokens);
  const link = useOpenLink(copy.linkFailed);
  useCoverTakesOver(copy.title);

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
              void link.open(updateUrl);
            }}
          />
        </View>
      ) : (
        <Text style={styles.body}>{copy.noLink}</Text>
      )}

      {link.failed ? (
        <Text accessibilityLiveRegion="polite" style={styles.errorText}>
          {copy.linkFailed}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The moved notice: the title and line, then every device as a fold, this
 * phone's open and marked, each step a link does carrying it as a small
 * button. It scrolls, since the open steps can outgrow a small phone.
 */
function MovedScreen() {
  const { tokens } = useFrappTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(tokens);
  const link = useOpenLink(APP_MOVED_WORDS.linkFailed);
  useCoverTakesOver(APP_MOVED_WORDS.title);

  return (
    <View accessibilityViewIsModal style={styles.cover}>
      <ScrollView
        contentContainerStyle={[
          styles.movedContent,
          {
            paddingTop: insets.top + tokens.spacing.xl,
            paddingBottom: insets.bottom + tokens.spacing.xl,
          },
        ]}
      >
        <Text accessibilityRole="header" style={styles.title}>
          {APP_MOVED_WORDS.title}
        </Text>
        <Text style={styles.body}>{APP_MOVED_WORDS.line}</Text>
        {link.failed ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorText}>
            {APP_MOVED_WORDS.linkFailed}
          </Text>
        ) : null}
        <View style={styles.devices}>
          {APP_MOVED_DEVICES.map((device, index) => (
            <MovedDeviceRow
              key={device.key}
              device={device}
              here={device.key === Platform.OS}
              first={index === 0}
              onOpenLink={(url) => {
                void link.open(url);
              }}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function MovedDeviceRow({
  device,
  here,
  first,
  onOpenLink,
}: {
  device: AppMovedDevice;
  here: boolean;
  first: boolean;
  onOpenLink: (url: string) => void;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const [open, setOpen] = useState(here);
  return (
    <View style={first ? null : styles.deviceDivider}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          here ? `${device.name}, ${APP_MOVED_WORDS.thisDevice}` : device.name
        }
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={styles.deviceFold}
      >
        <Text style={styles.deviceName}>{device.name}</Text>
        {here ? (
          <Text style={styles.thisDevice}>{APP_MOVED_WORDS.thisDevice}</Text>
        ) : null}
        <DisclosureGlyph
          color={tokens.color.text.mutedForeground}
          size={18}
          direction={open ? "down" : "right"}
        />
      </Pressable>
      {open ? (
        <View style={styles.deviceSteps}>
          {device.hint ? <Text style={styles.hint}>{device.hint}</Text> : null}
          {device.steps.map((step, index) => (
            <View key={step.text} style={styles.step}>
              <Text style={styles.stepNumber}>{`${index + 1}.`}</Text>
              <View style={styles.stepBody}>
                <Text style={styles.stepText}>{step.text}</Text>
                {step.action ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => onOpenLink(step.action!.href)}
                    style={({ pressed }) => [
                      styles.stepAction,
                      pressed ? styles.stepActionPressed : null,
                    ]}
                  >
                    <Text style={styles.stepActionLabel}>
                      {step.action.label}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
        </View>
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
    cover: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: tokens.color.surface.background,
    },
    movedContent: {
      flexGrow: 1,
      justifyContent: "center",
      gap: tokens.spacing.md,
      paddingHorizontal: tokens.spacing.xl,
    },
    devices: {
      marginTop: tokens.spacing.sm,
      borderRadius: tokens.radius.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: tokens.color.border.hairline,
      backgroundColor: tokens.color.surface.surface1,
      overflow: "hidden",
    },
    deviceDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: tokens.color.border.hairline,
    },
    deviceFold: {
      minHeight: tokens.touch.minimum,
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      paddingHorizontal: tokens.spacing.md,
    },
    deviceName: {
      ...typeRole({
        ...tokens.typography.role.body,
        weight: tokens.typography.weight.semibold,
      }),
      flex: 1,
      color: tokens.color.text.foreground,
    },
    thisDevice: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    deviceSteps: {
      gap: tokens.spacing.md,
      paddingHorizontal: tokens.spacing.md,
      paddingBottom: tokens.spacing.md,
    },
    hint: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    step: {
      flexDirection: "row",
      gap: tokens.spacing.sm,
    },
    stepNumber: {
      ...typeRole(tokens.typography.role.body),
      minWidth: tokens.spacing.lg,
      color: tokens.color.text.mutedForeground,
    },
    stepBody: {
      flex: 1,
      alignItems: "flex-start",
      gap: tokens.spacing.sm,
    },
    stepText: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.foreground,
    },
    stepAction: {
      minHeight: tokens.touch.minimum,
      justifyContent: "center",
      paddingHorizontal: tokens.spacing.md,
      borderRadius: tokens.radius.control,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: tokens.color.border.input,
    },
    stepActionPressed: {
      backgroundColor: tokens.color.surface.card,
    },
    stepActionLabel: {
      ...typeRole({
        ...tokens.typography.role.label,
        weight: tokens.typography.weight.bold,
      }),
      color: tokens.color.text.foreground,
    },
  });
}
