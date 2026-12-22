import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import {
  type DimensionValue,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { NavigationContext } from "expo-router/react-navigation";
import { useReduceMotion } from "@/lib/use-reduce-motion";
import type { SignetTokens } from "@repo/theme/signet";
import { tint, typeRole, useFrappTheme } from "@/lib/theme";
import { useRaisedSurfaces } from "@/lib/surfaces";

/**
 * The skeleton / empty / error family, in one place.
 *
 * `spec/ui/design-system/components.md` §10 specs these as one family that is
 * "clearly distinct at a glance", and `spec/ui/mobile/README.md` requires every
 * screen to ship all three — but until now no screen had a shared
 * implementation to reach for, so five of them grew their own byte-identical
 * `stateBlock` / `stateTitle` / `stateBody` / `retryButton` style blocks. That
 * duplication is why the drawn anatomy was never built (no icon tile, no
 * semantic error border) and why the retry button drifted below the 44pt
 * minimum in the newest copies.
 *
 * Which screens use these is found by searching for the exports, not listed
 * here, because the list changes with every migration. Some screens still
 * draw their own copies; moving them over is a mechanical change with its own
 * review surface, tracked in #1050.
 *
 * ## Why `ErrorState` keeps a retry control beside pull-to-refresh
 *
 * Lists refresh on a pull (`ScreenShell`'s `refresh`, #3385), and since C8
 * (#998) `lib/connection/query-connectivity.ts` binds `onlineManager` and
 * `focusManager`, so a connectivity blip recovers on its own. `ErrorState`
 * still takes an explicit `onRetry`: a pull is a gesture nothing on screen
 * announces, and the retry control is the visible, accessible way out of a
 * *server* error, which no connectivity signalling fixes.
 */

type StateBlockProps = {
  title: string;
  body: string;
};

/** The pulse's low point and its half-cycle: 1 → 0.5 → 1 every 1.2s. */
const PULSE_FLOOR = 0.5;
const PULSE_HALF_MS = 600;

/**
 * The pulse a skeleton's blocks share. Everything inside it that draws a
 * {@link SkeletonBlock} reads one opacity, so a skeleton of twenty blocks
 * makes one reduced-motion subscription, one pair of focus and blur
 * listeners and one animation, and its blocks are in step by construction.
 * {@link SkeletonLines} wraps its blocks in one, and {@link SkeletonRegion},
 * which every screen's own skeleton draws in, brings one.
 *
 * The pulse runs on the UI thread. It holds still at full opacity, as the
 * blocks drew before there was a pulse:
 *
 * - under the system's reduced-motion setting, followed live
 *   ({@link useReduceMotion}), so turning it on mid-session stops a pulse
 *   already running;
 * - while its screen is out of view ({@link useScreenInView}). Tab screens stay
 *   mounted after the member leaves them, and a query paused offline keeps
 *   its skeleton up for as long as the device is offline, so without this a
 *   blurred tab's skeleton animated on the UI thread with nobody watching.
 */
export function SkeletonPulse({ children }: { children: ReactNode }) {
  const reduceMotion = useReduceMotion();
  const inView = useScreenInView();
  const still = reduceMotion || !inView;
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (still) {
      opacity.set(1);
      return;
    }
    opacity.set(
      withRepeat(
        withTiming(PULSE_FLOOR, {
          duration: PULSE_HALF_MS,
          easing: Easing.inOut(Easing.ease),
        }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(opacity);
  }, [still, opacity]);

  return (
    <SkeletonPulseContext.Provider value={opacity}>
      {children}
    </SkeletonPulseContext.Provider>
  );
}

/** The opacity of the {@link SkeletonPulse} a block sits in, if any. */
const SkeletonPulseContext = createContext<SharedValue<number> | null>(null);

/**
 * Whether the blocks inside sit straight on their ground, a screen's page or
 * a sheet's own fill (`true`), rather than on a card (`false`, the default).
 * A block can't tell which from where it is drawn, so its caller says:
 * {@link SkeletonRegion}'s `flush`, {@link SkeletonOnCard} for a card frame
 * inside a flush region, or {@link SkeletonLines} in a sheet, where its card
 * drops its fill.
 */
const SkeletonGroundContext = createContext(false);

type SkeletonBlockProps = {
  width: DimensionValue;
  height: number;
  /** Defaults to a text line's radius; a control-sized block passes `radius.control`. */
  radius?: number;
  /** Outer layout only (a margin, `alignSelf`), never the block's own look. */
  style?: StyleProp<ViewStyle>;
};

/**
 * One skeleton block, unframed. {@link SkeletonLines} draws its tile and lines
 * with it, and a list whose loading shape is its own rows places them
 * directly, so the block's look lives here once for both, and so will the
 * shimmer when it lands.
 *
 * It takes its opacity from the {@link SkeletonPulse} around it. A block
 * placed with none brings its own, so it still pulses, at the cost of its own
 * subscriptions.
 */
export function SkeletonBlock(props: SkeletonBlockProps) {
  const pulse = useContext(SkeletonPulseContext);
  if (pulse === null) {
    return (
      <SkeletonPulse>
        <SkeletonBlock {...props} />
      </SkeletonPulse>
    );
  }
  return <PulsedBlock {...props} opacity={pulse} />;
}

function PulsedBlock({
  width,
  height,
  radius,
  style,
  opacity,
}: SkeletonBlockProps & { opacity: SharedValue<number> }) {
  const { tokens } = useFrappTheme();
  const surfaces = useRaisedSurfaces();
  const flush = useContext(SkeletonGroundContext);
  const styles = createStyles(tokens);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Animated.View
      style={[
        style,
        styles.skeletonBlock,
        {
          // A bar is one step above what it sits on: the card's own step
          // above a card, the card step straight on its ground. A sheet's
          // `raised` is its own fill, so a flush bar taking it was invisible
          // (#4690); on a page `raised` is two steps up, louder than the
          // content it stands for (#5109).
          backgroundColor: flush ? surfaces.card : surfaces.raised,
          width,
          height,
        },
        radius === undefined ? null : { borderRadius: radius },
        pulse,
      ]}
    />
  );
}

/**
 * Whether the screen this skeleton is on is the one in view: `false` from its
 * navigator's `blur` until its `focus`. A skeleton with no screen around it (in a
 * sheet, which renders above the navigators, or a component outside them)
 * has no blur to wait for and counts as in view.
 */
function useScreenInView(): boolean {
  const navigation = useContext(NavigationContext);
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!navigation) return () => {};
      const offFocus = navigation.addListener("focus", onChange);
      const offBlur = navigation.addListener("blur", onChange);
      return () => {
        offFocus();
        offBlur();
      };
    },
    [navigation],
  );
  return useSyncExternalStore(subscribe, () => navigation?.isFocused() ?? true);
}

/**
 * Error — the one surface allowed a semantic border (§10). Never takes the
 * chapter accent: a chapter's colour saying "something failed" is exactly the
 * confusion the semantic palette exists to prevent.
 */
export function ErrorState({
  title,
  body,
  onRetry,
  retryLabel = "Try again",
  retryingText = "Retrying…",
  isRetrying = false,
}: StateBlockProps & {
  onRetry?: () => void;
  retryLabel?: string;
  /** The button's words while `isRetrying`, for an action that isn't a retry. */
  retryingText?: string;
  isRetrying?: boolean;
}) {
  const { tokens } = useFrappTheme();
  const surfaces = useRaisedSurfaces();
  const styles = createStyles(tokens);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: surfaces.stateCard },
        styles.errorCard,
      ]}
    >
      {/* Decoration, hidden from screen readers like the empty tile: the
          title already says what went wrong. */}
      <View
        style={styles.errorTile}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text style={styles.errorGlyph}>!</Text>
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {onRetry ? (
        <StateActionButton
          label={retryLabel}
          text={isRetrying ? retryingText : retryLabel}
          disabled={isRetrying}
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}

/**
 * The one button a state offers: the error card's retry and an empty
 * screen's first action (`place-empty-state.tsx`). §10 gives the family one
 * anatomy, so the geometry lives here once: sized to its label (rulebook § 7),
 * the 44pt minimum, a neutral input-step edge.
 */
export function StateActionButton({
  label,
  text = label,
  hint,
  disabled = false,
  onPress,
}: {
  /** What a screen reader says. */
  label: string;
  /** What is drawn, when it differs from the label ("Retrying…"). */
  text?: string;
  hint?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={tokens.spacing.sm}
      onPress={onPress}
      style={({ pressed }) => [
        styles.stateButton,
        styles.retry,
        pressed ? styles.pressed : null,
      ]}
    >
      <Text style={styles.retryText}>{text}</Text>
    </Pressable>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    // The fill is the card step for where the state is drawn
    // (`useRaisedSurfaces`): §10 specs a state that replaces a screen as a
    // card, and on the phone a card is one step above the page (#4682). In a
    // sheet the state drops its fill and keeps the hairline (§10 "Nested
    // inside a card", #4690): `card` one step under the sheet reads as a hole.
    card: {
      borderRadius: tokens.radius.cardLarge,
      borderWidth: 1,
      borderColor: tokens.color.border.hairline,
      padding: tokens.spacing.lg,
      gap: tokens.spacing.sm,
      alignItems: "center",
    },
    // A skeleton that turns into a `ListSection` takes its tone
    // (`SkeletonLines`'s `tone="list"`).
    listCard: {
      borderRadius: tokens.radius.card,
    },
    errorCard: {
      // The sanctioned semantic border, and the only one in the family.
      borderColor: tint(tokens.color.semantic.destructive, 0.28),
    },
    errorTile: {
      width: tokens.touch.minimum,
      height: tokens.touch.minimum,
      borderRadius: tokens.radius.card,
      alignItems: "center",
      justifyContent: "center",
      // `tint`'s default alpha is 0.13, which is the danger fill §10 specifies.
      backgroundColor: tint(tokens.color.semantic.destructive),
    },
    errorGlyph: {
      ...typeRole(tokens.typography.role.title),
      color: tokens.color.semantic.destructive,
    },
    title: {
      ...typeRole(tokens.typography.role.title),
      color: tokens.color.text.foreground,
      textAlign: "center",
    },
    body: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.mutedForeground,
      textAlign: "center",
      // §10 caps the body at ~220px so it never runs the full card width.
      maxWidth: 220,
    },
    // The empty card's CTA and the error card's retry: §10 gives the two cards
    // the same anatomy, so they share this geometry and differ only in colour
    // (`retry` here). §10
    // sets the button 14px below the body; the card's 8pt gap plus `xs` makes
    // 12, the nearest the spacing scale reaches.
    stateButton: {
      marginTop: tokens.spacing.xs,
      minHeight: tokens.touch.minimum,
      justifyContent: "center",
      borderRadius: tokens.radius.control,
      borderWidth: 1,
      paddingHorizontal: tokens.spacing.lg,
    },
    retry: {
      borderColor: tokens.color.border.input,
    },
    retryText: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
    pressed: {
      opacity: 0.7,
    },
    skeletonStack: {
      alignSelf: "stretch",
      alignItems: "flex-start",
      gap: tokens.spacing.sm,
    },
    skeletonBlock: {
      // TODO-DESIGN: §10 specifies radius 6 for skeleton text lines. `chip` (8)
      // is the nearest token; a raw 6 would be a hard-coded value, which
      // foundations.md bans.
      // Its fill is the step above a card where it is drawn
      // (`useRaisedSurfaces`), so a loading screen is as quiet as a loaded
      // one. Bars drawn straight on a page or a sheet's own fill take the
      // card step instead (`SkeletonGroundContext`, #4690, #5109).
      borderRadius: tokens.radius.chip,
    },
  });
}
