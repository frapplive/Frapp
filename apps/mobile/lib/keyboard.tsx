import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Keyboard,
  KeyboardAvoidingView as NativeKeyboardAvoidingView,
  Platform,
  View,
  type ViewProps,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnUI } from "react-native-worklets";
import { isExpoGo } from "./expo-go";
import { useKeyboardUp } from "./use-keyboard-up";
import { createIsolatedModule } from "./isolated-module";
import { noteKeyboardStood, seatHeight, usePanelSeat } from "./keyboard-panel";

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
  return (
    <KeyboardProvider>
      <KeyboardSeat keyboardController={keyboardController}>
        {children}
      </KeyboardSeat>
    </KeyboardProvider>
  );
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
 * and still avoids on Android, where that prop does nothing.
 *
 * **`atScreenBottom`** (#4010). For a screen whose area runs to the bottom of
 * the window, inside a `SafeAreaView` that pads the bottom inset (the chat
 * thread and a message thread). On Android store builds the area pads by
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
 * (`KeyboardSeat`), so the area follows both. Equal to what
 * React Native's view gave a screen in a bottom-padded `SafeAreaView` (its
 * overlap with the keyboard was the keyboard less that inset). Expo Go is
 * unchanged.
 *
 * **A panel in the keyboard's place** (#9544). An `atScreenBottom` area rises by
 * the larger of the keyboard and the panel its screen has out
 * (`./keyboard-panel.tsx`), on both paths.
 */
export function KeyboardAvoidingArea({
  children,
  iosInsetFromScrollView = false,
  atScreenBottom = false,
  ...viewProps
}: ViewProps & {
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
    return (
      <FallbackScreenBottomArea {...viewProps}>
        {children}
      </FallbackScreenBottomArea>
    );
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
 * The keyboard's height on screen, frame by frame, for everything that sits
 * on it (the conversation's lift, the composer's and Ask's foot): one value
 * for the whole app, so two of them can never disagree. 0 while it is down.
 *
 * - It follows the keyboard through its open and close animations and a
 *   resize (`onMove`, every frame on both platforms, from a display link on
 *   iOS), and where each one ends (`onEnd`). The library's own
 *   `useReanimatedKeyboardAnimation` is not enough on iOS: there it jumps to
 *   the end value as an animation starts and leaves the movement to the
 *   system's animation of a transform, which a padding doesn't get.
 * - It follows a drag that pulls the keyboard down (`onInteractive`) only
 *   while the member drags the messages and until the keyboard has come to
 *   rest after it (`useKeyboardDrag`), the one gesture that moves it. The
 *   library can report a move nobody made as interactive: on iOS 26 it reads
 *   the keyboard's place off a hidden view it hangs on whichever screen is
 *   on top, and hanging that view somewhere else (the photo picker closing)
 *   can read as a place under the screen, with the keyboard at rest and
 *   nothing after it to put the box back. That is the likely cause of the
 *   box and the messages sitting behind an open keyboard after photos were
 *   sent (Paul's iPhone, 2026-12-21, #8533): read from the library's source,
 *   not seen happening.
 * - So on an iPhone UIKit's own word on where the keyboard came to rest
 *   (React Native's `keyboardDidShow` and `keyboardDidHide`) is heard too,
 *   and the box doesn't depend on the library's events alone.
 *
 * Its starting value is the library's, so a screen that mounts with the
 * keyboard already up starts there.
 */
type Seat = {
  height: SharedValue<number>;
  /** How far open it is, 0 to 1, for what gives it room as it comes. */
  open: SharedValue<number>;
  dragging: SharedValue<boolean>;
  /** Puts the height back to where the keyboard rests, unless it is moving. */
  settle: () => void;
};

const SeatContext = createContext<Seat | null>(null);

/** Under a point apart is one height, as the library and UIKit each say it. */
function samePlace(a: number, b: number) {
  "worklet";
  return Math.abs(a - b) <= 1;
}

/** After a drag is let go, how long the keyboard has to come to rest. */
const DRAG_RESTS_MS = 500;

function KeyboardSeat({
  keyboardController,
  children,
}: {
  keyboardController: KeyboardControllerModule;
  children: ReactNode;
}) {
  const { height: opened } =
    keyboardController.useReanimatedKeyboardAnimation();
  const height = useSharedValue(0);
  const dragging = useSharedValue(false);
  // Where the keyboard rests, or is on its way to: a move says so as it
  // starts. Between its start and its end the frames say where it is.
  const rest = useSharedValue(0);
  const moving = useSharedValue(false);
  // How tall it is when it is up, kept while it goes down.
  const full = useSharedValue(0);
  const open = useDerivedValue(() =>
    full.get() > 0 ? Math.min(1, height.get() / full.get()) : 0,
  );
  // Seeded once, outside render: reading a shared value while rendering
  // warns and can block on the UI thread. The library's own avoiding view
  // seeds the same way.
  useLayoutEffect(() => {
    const up = Math.max(0, -opened.get());
    height.set(up);
    rest.set(up);
    full.set(up);
  }, [height, rest, full, opened]);
  keyboardController.useKeyboardHandler(
    {
      onStart: (event) => {
        "worklet";
        moving.set(true);
        rest.set(event.height);
        if (event.height > 0) full.set(event.height);
      },
      onMove: (event) => {
        "worklet";
        height.set(event.height);
      },
      onInteractive: (event) => {
        "worklet";
        if (dragging.get()) height.set(event.height);
      },
      onEnd: (event) => {
        "worklet";
        moving.set(false);
        rest.set(event.height);
        if (event.height > 0) full.set(event.height);
        height.set(event.height);
      },
    },
    [],
  );
  // How tall it stood, for a panel that opens in its place.
  const { KeyboardEvents } = keyboardController;
  useEffect(() => {
    const stood = KeyboardEvents.addListener("keyboardDidShow", (event) =>
      noteKeyboardStood(event.height),
    );
    return () => stood.remove();
  }, [KeyboardEvents]);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const restsAt = (at: number) => {
      "worklet";
      // Late, about a move before the one now under way.
      if (moving.get() && !samePlace(rest.get(), at)) return;
      moving.set(false);
      rest.set(at);
      if (at > 0) full.set(at);
      if (!samePlace(height.get(), at)) height.set(at);
    };
    const subscriptions = [
      Keyboard.addListener("keyboardDidShow", (event) =>
        scheduleOnUI(restsAt, event.endCoordinates.height),
      ),
      Keyboard.addListener("keyboardDidHide", () => scheduleOnUI(restsAt, 0)),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [height, rest, full, moving]);
  const settle = useCallback(() => {
    scheduleOnUI(() => {
      "worklet";
      if (!moving.get()) height.set(rest.get());
    });
  }, [height, rest, moving]);
  const seat = useMemo(
    () => ({ height, open, dragging, settle }),
    [height, open, dragging, settle],
  );
  return <SeatContext.Provider value={seat}>{children}</SeatContext.Provider>;
}

/**
 * The app's keyboard seat, or a seat of its own for a view drawn outside
 * `KeyboardProviderGuarded` (a test), so the views below always have one.
 */
function WithSeat({
  keyboardController,
  children,
}: {
  keyboardController: KeyboardControllerModule;
  children: (seat: Seat) => ReactNode;
}) {
  const seat = useContext(SeatContext);
  if (seat) return <>{children(seat)}</>;
  return (
    <KeyboardSeat keyboardController={keyboardController}>
      <SeatContext.Consumer>
        {(own) => (own ? children(own) : null)}
      </SeatContext.Consumer>
    </KeyboardSeat>
  );
}

/**
 * For a list whose drag can pull the keyboard down (the timeline's
 * `keyboardDismissMode="interactive"`): marks the drag, so the keyboard's
 * interactive moves are followed only then and until it comes to rest.
 * Without the native module, it marks nothing.
 */
export function useKeyboardDrag() {
  const seat = useContext(SeatContext);
  const resting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onScrollBeginDrag = useCallback(() => {
    if (resting.current) clearTimeout(resting.current);
    resting.current = null;
    seat?.dragging.set(true);
  }, [seat]);
  const onScrollEndDrag = useCallback(() => {
    if (!seat) return;
    // Let go part of the way, the keyboard goes back up or on down by
    // itself, and the box goes with it. Going back up can end with no word
    // that it did, so where it rests is checked once it has.
    const rest = () => {
      resting.current = null;
      seat.dragging.set(false);
      seat.settle();
    };
    if (resting.current) clearTimeout(resting.current);
    resting.current = setTimeout(rest, DRAG_RESTS_MS);
  }, [seat]);
  useEffect(
    () => () => {
      // The seat outlives the list, which can close mid-drag or before the
      // keyboard rested.
      if (resting.current) clearTimeout(resting.current);
      seat?.dragging.set(false);
    },
    [seat],
  );
  return { onScrollBeginDrag, onScrollEndDrag };
}

/** How long the fallback path takes to make room, as iOS's keyboard takes. */
const FALLBACK_OPENS_MS = 250;

/**
 * The keyboard for a screen that gives it room itself, instead of sitting in a
 * `KeyboardAvoidingArea`: the screens before the app, where the words step
 * away as it comes (`frapp/start/stage.tsx`).
 *
 * `rest` is said once, as the keyboard starts to move: the height it is on
 * its way to, 0 for down. `height` and `open` (0 to 1) are where it is now,
 * frame by frame. Where the window itself gets shorter for the keyboard
 * (Android on the fallback path), both heights stay 0 and `up` and `open`
 * still say it is there.
 */
export function useKeyboardRoom(): {
  up: boolean;
  rest: number;
  height: SharedValue<number>;
  open: SharedValue<number>;
} {
  const seat = useContext(SeatContext);
  const [rest, setRest] = useState(() =>
    Keyboard.isVisible?.() ? (Keyboard.metrics?.()?.height ?? 0) : 0,
  );
  const native = seat ? loadKeyboardController() : null;
  useEffect(() => {
    const at = (event: { height: number }) => setRest(event.height);
    const down = () => setRest(0);
    if (native) {
      // The library says it as the keyboard starts to move on both platforms;
      // React Native's own events come only after it on Android.
      const { KeyboardEvents } = native;
      const heard = [
        KeyboardEvents.addListener("keyboardWillShow", at),
        KeyboardEvents.addListener("keyboardDidShow", at),
        KeyboardEvents.addListener("keyboardWillHide", down),
        KeyboardEvents.addListener("keyboardDidHide", down),
      ];
      return () => heard.forEach((listener) => listener.remove());
    }
    const heard = [
      Keyboard.addListener("keyboardWillShow", (e) => at(e.endCoordinates)),
      Keyboard.addListener("keyboardDidShow", (e) => at(e.endCoordinates)),
      Keyboard.addListener("keyboardWillHide", down),
      Keyboard.addListener("keyboardDidHide", down),
    ];
    return () => heard.forEach((listener) => listener.remove());
  }, [native]);

  const resizes = !native && Platform.OS !== "ios";
  const ownHeight = useSharedValue(0);
  const ownOpen = useSharedValue(0);
  useEffect(() => {
    if (native) return;
    const gradually = { duration: FALLBACK_OPENS_MS };
    ownHeight.set(withTiming(resizes ? 0 : rest, gradually));
    ownOpen.set(withTiming(rest > 0 ? 1 : 0, gradually));
  }, [native, resizes, rest, ownHeight, ownOpen]);

  return {
    up: rest > 0,
    rest: resizes ? 0 : rest,
    height: seat?.height ?? ownHeight,
    open: seat?.open ?? ownOpen,
  };
}

/**
 * `KeyboardAvoidingArea`'s `atScreenBottom` view on a store build. The
 * module comes in as a prop because the package may only be reached through
 * the loader above; this component renders only when the loader returned it,
 * and the loader caches its answer, so the hooks below run on every render.
 */
function ScreenBottomKeyboardArea({
  keyboardController,
  ...props
}: ViewProps & {
  children: ReactNode;
  keyboardController: KeyboardControllerModule;
}) {
  return (
    <WithSeat keyboardController={keyboardController}>
      {(seat) => <LiftedArea {...props} keyboard={seat.height} />}
    </WithSeat>
  );
}

function LiftedArea({
  children,
  style,
  keyboard,
  ...viewProps
}: ViewProps & { children: ReactNode; keyboard: SharedValue<number> }) {
  const { bottom } = useSafeAreaInsets();
  const { shown, rest } = usePanelSeat();
  const lift = useAnimatedStyle(() => ({
    paddingBottom: keyboardLift(
      seatHeight(keyboard.get(), shown.get(), rest.get()),
      bottom,
    ),
  }));
  return (
    <Animated.View {...viewProps} style={[style, lift]}>
      {children}
    </Animated.View>
  );
}

const FILL = { flex: 1 } as const;

/**
 * The `atScreenBottom` area on the fallback path. React Native's view rises
 * for the keyboard as before, and the content leaves the panel whatever room
 * that view hasn't already made.
 */
function FallbackScreenBottomArea({
  children,
  ...viewProps
}: ViewProps & { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const { shown, rest } = usePanelSeat();
  const { rest: keyboard } = useKeyboardRoom();
  const room = useAnimatedStyle(() => ({
    paddingBottom: Math.max(
      0,
      keyboardLift(seatHeight(0, shown.get(), rest.get()), bottom) - keyboard,
    ),
  }));
  return (
    <NativeKeyboardAvoidingView
      {...viewProps}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Animated.View style={[FILL, room]} testID="keyboard-area-content">
        {children}
      </Animated.View>
    </NativeKeyboardAvoidingView>
  );
}

/**
 * The space under a field that sits at the foot of an `atScreenBottom` area
 * with no `SafeAreaView` under it (the chat composer, #7626; Ask's field), on
 * a store build, where the area rises by `keyboardLift`: so the field rests
 * `gap` over the keyboard while it is up and clear of the home bar while it is
 * down, and moves smoothly between the two, a drag included (#8028).
 *
 * The field's foot, from the screen's bottom, is the larger of where it rests
 * (clear of the home bar, and never closer to the edge than `rests`) and the
 * keyboard plus `gap`, with no step anywhere. The area under it has already
 * risen by `keyboardLift`, so this is what is left.
 */
export function followedBottomPad(
  keyboardHeight: number,
  bottomInset: number,
  gap: number,
  rests: number = gap,
): number {
  "worklet";
  return (
    Math.max(bottomInset, rests, Math.max(0, keyboardHeight) + gap) -
    keyboardLift(keyboardHeight, bottomInset)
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
  rests = gap,
  os,
}: {
  keyboardUp: boolean;
  bottomInset: number;
  gap: number;
  rests?: number;
  os: typeof Platform.OS;
}): number {
  if (!keyboardUp) return Math.max(bottomInset, rests);
  return os === "ios" ? gap : bottomInset + gap;
}

/**
 * The foot of an `atScreenBottom` area that has no `SafeAreaView` under it:
 * a view that pads its own bottom edge as the keyboard comes and goes
 * (`followedBottomPad` on a store build, frame by frame; `screenBottomPad` on
 * the fallback path). `gap` is over the keyboard; `rests`, the least over the
 * screen's edge without it, where that differs. The phone's box to write in
 * stands on it (`../frapp/ui/drop-foot.tsx`).
 */
export function ScreenBottomEdge({
  gap,
  rests = gap,
  style,
  children,
  ...viewProps
}: ViewProps & { gap: number; rests?: number; children: ReactNode }) {
  const keyboardController = loadKeyboardController();
  if (keyboardController) {
    return (
      <FollowedBottomEdge
        {...viewProps}
        gap={gap}
        rests={rests}
        style={style}
        keyboardController={keyboardController}
      >
        {children}
      </FollowedBottomEdge>
    );
  }
  return (
    <FallbackBottomEdge {...viewProps} gap={gap} rests={rests} style={style}>
      {children}
    </FallbackBottomEdge>
  );
}

function FollowedBottomEdge({
  keyboardController,
  ...props
}: ViewProps & {
  gap: number;
  rests: number;
  keyboardController: KeyboardControllerModule;
  children: ReactNode;
}) {
  return (
    <WithSeat keyboardController={keyboardController}>
      {(seat) => <SeatedEdge {...props} seat={seat} />}
    </WithSeat>
  );
}

function SeatedEdge({
  gap,
  rests,
  style,
  seat,
  children,
  ...viewProps
}: ViewProps & {
  gap: number;
  rests: number;
  seat: Seat;
  children: ReactNode;
}) {
  const keyboard = seat.height;
  const { bottom } = useSafeAreaInsets();
  const panel = usePanelSeat();
  const pad = useAnimatedStyle(() => ({
    paddingBottom: followedBottomPad(
      seatHeight(keyboard.get(), panel.shown.get(), panel.rest.get()),
      bottom,
      gap,
      rests,
    ),
  }));
  return (
    <Animated.View {...viewProps} style={[style, pad]}>
      {children}
    </Animated.View>
  );
}

function FallbackBottomEdge({
  gap,
  rests,
  style,
  children,
  ...viewProps
}: ViewProps & { gap: number; rests: number; children: ReactNode }) {
  const keyboardUp = useKeyboardUp();
  const { bottom } = useSafeAreaInsets();
  const panel = usePanelSeat();
  const forKeyboard = screenBottomPad({
    keyboardUp,
    bottomInset: bottom,
    gap,
    rests,
    os: Platform.OS,
  });
  // With the keyboard down, a panel in its place is stood on as a store
  // build stands on either.
  const pad = useAnimatedStyle(() => ({
    paddingBottom: keyboardUp
      ? forKeyboard
      : followedBottomPad(
          seatHeight(0, panel.shown.get(), panel.rest.get()),
          bottom,
          gap,
          rests,
        ),
  }));
  return (
    <Animated.View {...viewProps} style={[style, pad]}>
      {children}
    </Animated.View>
  );
}

/**
 * The keyboard's own word on where it is, for a panel that takes its place
 * or gives it back (`./keyboard-panel.tsx`): `coming` as it starts up, where
 * the platform says so, `up` with its height once it rests there, `down`
 * once it has gone.
 */
export function useKeyboardHeard(
  heard: (what: "coming" | "up" | "down", height: number) => void,
): void {
  const native = useContext(SeatContext) ? loadKeyboardController() : null;
  const said = useRef(heard);
  useEffect(() => {
    said.current = heard;
  }, [heard]);
  useEffect(() => {
    const up = (height: number) => {
      noteKeyboardStood(height);
      said.current("up", height);
    };
    const coming = (height: number) => said.current("coming", height);
    const down = () => said.current("down", 0);
    const heardBy = native
      ? [
          native.KeyboardEvents.addListener("keyboardWillShow", (e) =>
            coming(e.height),
          ),
          native.KeyboardEvents.addListener("keyboardDidShow", (e) =>
            up(e.height),
          ),
          native.KeyboardEvents.addListener("keyboardDidHide", down),
        ]
      : [
          Keyboard.addListener("keyboardWillShow", (e) =>
            coming(e.endCoordinates.height),
          ),
          Keyboard.addListener("keyboardDidShow", (e) =>
            up(e.endCoordinates.height),
          ),
          Keyboard.addListener("keyboardDidHide", down),
        ];
    return () => heardBy.forEach((listener) => listener.remove());
  }, [native]);
}
