import { useLayoutEffect, type ReactNode } from "react";
import {
  KeyboardAvoidingView as NativeKeyboardAvoidingView,
  Platform,
  View,
  type ViewProps,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isExpoGo } from "./expo-go";
import { useKeyboardUp } from "./use-keyboard-up";
import { createIsolatedModule } from "./isolated-module";

/**
 * Isolation module for `react-native-keyboard-controller`
 * (`spec/ui/mobile/README.md` § Run paths: Expo Go vs EAS, #937 Expo Go rules).
 *
 * The package registers a native module at import time, and Expo Go does not
 * ship it — an unguarded import crashes Go at launch. Nothing outside this
 * file may import the package (ESLint `no-restricted-imports` enforces it);
 * everything else goes through `KeyboardProviderGuarded` and
 * `KeyboardAvoidingArea`. (`getKeyboardPath`, which let a screen pick its own
 * avoiding behaviour, went with #3346: that per-screen choice is what switched
 * the chat thread's avoidance off on Android.)
 */
type KeyboardControllerModule =
  typeof import("react-native-keyboard-controller");

// Keep this handle unexported. `keyboard.spec.ts`'s source-shape guard
// bans a static import with the semicolon-bounded regex
// /^(import|export)[^;]*["']react-native-keyboard-controller(\/[^"']*)?["']/m,
// and `[^;]` spans newlines —
// so an `export` keyword here would reach the `packageName` string below and
// read as an import that does not exist. The cure a maintainer would reach for
// is loosening that regex, which is the guard that stops a real static import
// from crashing Expo Go at launch behind the suite-wide `vi.mock`.
const keyboardControllerModule = createIsolatedModule<KeyboardControllerModule>(
  {
    packageName: "react-native-keyboard-controller",
    whenUnavailable: "using the fallback keyboard path.",
    load: () =>
      // Lazy require: Metro bundles the factory but does not execute it until
      // this line runs, which the Expo Go guard below prevents in Go.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("react-native-keyboard-controller") as KeyboardControllerModule,
    isUnavailable: isExpoGo,
  },
);

/**
 * Test-only seam: vitest's runtime executes the real CJS `require`, which
 * cannot be intercepted by `vi.mock`, so the spec injects a loader instead.
 *
 * Typed narrower than the factory's own seam on purpose. This is the one
 * isolation module with no platform split, so its real loader either yields the
 * module or throws — it cannot return `null`. Accepting a null-returning loader
 * would let a spec assert the fallback path through a state production cannot
 * reach, and never exercise the `try`/`catch` that must warn on a genuine link
 * failure.
 */
export const setKeyboardControllerLoaderForTests: (
  next: (() => KeyboardControllerModule) | null,
) => void = keyboardControllerModule.setLoaderForTests;

const loadKeyboardController = keyboardControllerModule.load;

/**
 * Renders the real `KeyboardProvider` where the native module exists, and a
 * pass-through everywhere else (Expo Go, web, tests).
 */
export function KeyboardProviderGuarded({ children }: { children: ReactNode }) {
  const keyboardController = loadKeyboardController();

  if (!keyboardController) {
    return <>{children}</>;
  }

  const { KeyboardProvider } = keyboardController;
  return <KeyboardProvider>{children}</KeyboardProvider>;
}

/**
 * The keyboard-avoiding wrapper for a screen whose text field sits low enough
 * for the keyboard to cover it (#3346).
 *
 * **Android, store builds.** `KeyboardProviderGuarded` mounts the library's
 * `KeyboardProvider` app-wide, and while it is active the library stops the
 * window from resizing for the keyboard (its `EdgeToEdgeReactViewGroup` only
 * pads for the IME when the provider is *not* active). The screens used to
 * assume "on Android the window already resizes" and switched React Native's
 * `KeyboardAvoidingView` off there, so on the first Play build the keyboard
 * covered the chat composer. The library's own `KeyboardAvoidingView` is the
 * one that tracks the keyboard under its provider, so Android uses it, with
 * `padding`.
 *
 * **iOS without `atScreenBottom`, and the fallback path** (Expo Go, web,
 * tests). Unchanged: React Native's view, `padding` on iOS and no behaviour
 * elsewhere, which is what each screen passed before this wrapper existed.
 *
 * **`iosInsetFromScrollView`.** A screen whose `ScrollView` sets
 * `automaticallyAdjustKeyboardInsets` already gets the keyboard inset, and
 * the focused field scrolled into view, on iOS; a padding view around it would
 * count the keyboard twice. With this set the area is a plain `View` on iOS
 * and still avoids on Android, where that prop does nothing (sign-in).
 *
 * **`atScreenBottom`** (#4010). For a screen whose area runs to the bottom of
 * the window, inside a `SafeAreaView` that pads the bottom inset (the chat
 * thread, a message thread, and the auth screens with a field: sign-in,
 * welcome, join and create-chapter, #4080). On Android store builds the area pads by
 * `keyboardLift`: the keyboard's current height, as the library last reported
 * it, less that inset. In steady state that is the same number the library's
 * view below computes, but the library's view takes the keyboard's height from
 * the *start* of the open animation (`heightWhenOpened`, set in `onStart`) and
 * the view's position from a native measurement on each layout, while this
 * reads the height the library reports at the animation's *end* and after
 * every resize. The suspected #4010 path, derived from the library's source
 * (1.21.9) and two testers' screenshots, not reproduced on a device: the
 * keyboard grows while it is still opening (Gboard's suggestion strip), the
 * library skips the resize mid-animation, and the library's view stays short
 * by the growth.
 *
 * The new look's conversations (#7834) pass it too, with no `SafeAreaView`
 * under them: the composer pads its own bottom edge (`ScreenBottomEdge`), and
 * its pad makes up the inset this lift leaves out.
 *
 * **iOS, `atScreenBottom`, store builds** (#8028). The same frame-by-frame
 * lift. React Native's view moves only on the keyboard's events, and a drag
 * that pulls the keyboard down (the timeline's `interactive` dismissal) sends
 * none until the finger lifts: the keyboard went down and the composer stayed
 * where it was, floating over nothing, until the member let go. The library
 * reports the keyboard's top on every frame of its animation and of the drag
 * (`useFollowedKeyboardHeight`), so the area follows both. Equal to what
 * React Native's view gave a screen in a bottom-padded `SafeAreaView` (its
 * overlap with the keyboard was the keyboard less that inset). Expo Go is
 * unchanged.
 */
export function KeyboardAvoidingArea({
  children,
  iosInsetFromScrollView = false,
  atScreenBottom = false,
  ...viewProps
}: ViewProps & {
  children: ReactNode;
  iosInsetFromScrollView?: boolean;
  atScreenBottom?: boolean;
}) {
  if (Platform.OS === "ios" && iosInsetFromScrollView) {
    return <View {...viewProps}>{children}</View>;
  }

  if (atScreenBottom) {
    const keyboardController = loadKeyboardController();
    if (keyboardController) {
      return (
        <ScreenBottomKeyboardArea
          {...viewProps}
          keyboardController={keyboardController}
        >
          {children}
        </ScreenBottomKeyboardArea>
      );
    }
  }

  const keyboardController =
    Platform.OS === "android" ? loadKeyboardController() : null;

  if (keyboardController) {
    const { KeyboardAvoidingView } = keyboardController;
    return (
      // `automaticOffset` measures the view's position in the window natively,
      // so no hand-kept `keyboardVerticalOffset` is needed. A screen whose area
      // sits at the bottom inset passes `atScreenBottom` instead (#4010).
      <KeyboardAvoidingView {...viewProps} behavior="padding" automaticOffset>
        {children}
      </KeyboardAvoidingView>
    );
  }

  return (
    <NativeKeyboardAvoidingView
      {...viewProps}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {children}
    </NativeKeyboardAvoidingView>
  );
}

/**
 * How far a screen-bottom area rises for the keyboard (#4010): the keyboard's
 * height as the library reports it, less the bottom inset the screen's
 * `SafeAreaView` already pads, never below zero.
 *
 * Derived from the libraries' source, not measured on a device. The two
 * numbers agree because `KeyboardProviderGuarded` mounts the provider with no
 * props, so the library treats the navigation bar as translucent exactly when
 * the app is edge to edge (`src/animated.tsx`). Edge to edge, the reported
 * height includes the navigation bar (`KeyboardAnimationCallback.kt`
 * `getCurrentKeyboardHeight`) and so does the safe-area inset. Otherwise the
 * library leaves the bar out of the height and margins the content above it
 * (`EdgeToEdgeReactViewGroup.kt`), so the inset is 0. Passing
 * `navigationBarTranslucent` or `preserveEdgeToEdge` to the provider would
 * break that agreement. The library reports a resize of an open keyboard
 * (emoji panel, another keyboard) through `onApplyWindowInsets`.
 */
export function keyboardLift(keyboardHeight: number, bottomInset: number) {
  "worklet";
  return Math.max(0, keyboardHeight - bottomInset);
}

/**
 * The keyboard's height on screen, frame by frame: through its open and close
 * animations, an interactive drag (iOS's `keyboardDismissMode="interactive"`)
 * and a resize alike. 0 while it is down.
 *
 * The library's own `useReanimatedKeyboardAnimation` is not enough on iOS:
 * there it jumps to the end value as an animation starts and leaves the
 * movement to the system's animation of a transform, which a padding (a
 * layout change) doesn't get. These are the events the library's own
 * avoiding view follows (`onMove` is every frame on both platforms, from a
 * display link on iOS), and its starting value is the context's, so an area
 * that mounts with the keyboard already up starts there.
 */
function useFollowedKeyboardHeight(
  keyboardController: KeyboardControllerModule,
): SharedValue<number> {
  const { height: opened } =
    keyboardController.useReanimatedKeyboardAnimation();
  const height = useSharedValue(0);
  // Seeded once, outside render: reading a shared value while rendering
  // warns and can block on the UI thread. The library's own avoiding view
  // seeds the same way.
  useLayoutEffect(() => {
    height.set(Math.max(0, -opened.get()));
  }, [height, opened]);
  keyboardController.useKeyboardHandler(
    {
      onMove: (event) => {
        "worklet";
        height.set(event.height);
      },
      onInteractive: (event) => {
        "worklet";
        height.set(event.height);
      },
      onEnd: (event) => {
        "worklet";
        height.set(event.height);
      },
    },
    [],
  );
  return height;
}

/**
 * `KeyboardAvoidingArea`'s `atScreenBottom` view on a store build. The
 * module comes in as a prop because the package may only be reached through
 * the loader above; this component renders only when the loader returned it,
 * and the loader caches its answer, so the hooks below run on every render.
 */
function ScreenBottomKeyboardArea({
  children,
  style,
  keyboardController,
  ...viewProps
}: ViewProps & {
  children: ReactNode;
  keyboardController: KeyboardControllerModule;
}) {
  const keyboard = useFollowedKeyboardHeight(keyboardController);
  const { bottom } = useSafeAreaInsets();
  const lift = useAnimatedStyle(() => ({
    paddingBottom: keyboardLift(keyboard.get(), bottom),
  }));
  return (
    <Animated.View {...viewProps} style={[style, lift]}>
      {children}
    </Animated.View>
  );
}

/**
 * The space under a field that sits at the foot of an `atScreenBottom` area
 * with no `SafeAreaView` under it (the chat composer, #7626; Ask's field), on
 * a store build, where the area rises by `keyboardLift`: so the field rests
 * `gap` over the keyboard while it is up and clear of the home bar while it is
 * down, and moves smoothly between the two, a drag included (#8028).
 *
 * Down, the larger of the bottom inset and `gap`: a phone with a home bar
 * keeps clear of it, one without still keeps `gap` off the edge. Up past the
 * inset, the inset plus `gap`: the area rose by the keyboard less the inset,
 * so the field sits `gap` over the keyboard. While the keyboard is lower than
 * the inset (the last of a close, or a drag that has nearly taken it down)
 * the field rides `gap` over it until it reaches its resting place, so the
 * field's foot, from the screen's bottom, is the larger of its resting pad
 * and the keyboard plus `gap`, with no step anywhere.
 */
export function followedBottomPad(
  keyboardHeight: number,
  bottomInset: number,
  gap: number,
): number {
  "worklet";
  return Math.max(
    Math.max(bottomInset, gap),
    Math.min(Math.max(0, keyboardHeight), bottomInset) + gap,
  );
}

/**
 * `followedBottomPad`'s rule on the fallback path (Expo Go, web, tests),
 * where only the keyboard's events are known, not its height frame by frame.
 * Up, it depends on how far the area rose: iOS's React Native view rises by
 * the keyboard's whole height, which already covers the home bar, so only
 * `gap` is left (keeping the inset there is what put 42 points between the
 * composer and the keyboard); Android's window resizes over the inset, so
 * there the inset stays under it and `gap` goes on top.
 */
export function screenBottomPad({
  keyboardUp,
  bottomInset,
  gap,
  os,
}: {
  keyboardUp: boolean;
  bottomInset: number;
  gap: number;
  os: typeof Platform.OS;
}): number {
  if (!keyboardUp) return Math.max(bottomInset, gap);
  return os === "ios" ? gap : bottomInset + gap;
}

/**
 * The foot of an `atScreenBottom` area that has no `SafeAreaView` under it:
 * a view that pads its own bottom edge as the keyboard comes and goes
 * (`followedBottomPad` on a store build, frame by frame; `screenBottomPad` on
 * the fallback path). The composer draws inside it, and so does Ask's field.
 */
export function ScreenBottomEdge({
  gap,
  style,
  children,
  ...viewProps
}: ViewProps & { gap: number; children: ReactNode }) {
  const keyboardController = loadKeyboardController();
  if (keyboardController) {
    return (
      <FollowedBottomEdge
        {...viewProps}
        gap={gap}
        style={style}
        keyboardController={keyboardController}
      >
        {children}
      </FollowedBottomEdge>
    );
  }
  return (
    <FallbackBottomEdge {...viewProps} gap={gap} style={style}>
      {children}
    </FallbackBottomEdge>
  );
}

function FollowedBottomEdge({
  gap,
  style,
  keyboardController,
  children,
  ...viewProps
}: ViewProps & {
  gap: number;
  keyboardController: KeyboardControllerModule;
  children: ReactNode;
}) {
  const keyboard = useFollowedKeyboardHeight(keyboardController);
  const { bottom } = useSafeAreaInsets();
  const pad = useAnimatedStyle(() => ({
    paddingBottom: followedBottomPad(keyboard.get(), bottom, gap),
  }));
  return (
    <Animated.View {...viewProps} style={[style, pad]}>
      {children}
    </Animated.View>
  );
}

function FallbackBottomEdge({
  gap,
  style,
  children,
  ...viewProps
}: ViewProps & { gap: number; children: ReactNode }) {
  const keyboardUp = useKeyboardUp();
  const { bottom } = useSafeAreaInsets();
  const paddingBottom = screenBottomPad({
    keyboardUp,
    bottomInset: bottom,
    gap,
    os: Platform.OS,
  });
  return (
    <View {...viewProps} style={[style, { paddingBottom }]}>
      {children}
    </View>
  );
}
