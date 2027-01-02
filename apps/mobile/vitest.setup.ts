import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import React from "react";
import { afterEach, beforeEach, vi } from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";

// The phone's own `AbortController`, not Node's (#8708). React Native takes
// these two from the `abort-controller` package (its `setUpXHR.js`), whose
// signal has no `throwIfAborted()` and no `reason`; Node's has both, so a call
// that failed every chat photo on a phone passed every spec. Loaded the way
// React Native loads them, from its own dependency, so an upgrade there
// changes them here.
const phoneRequire = createRequire(
  createRequire(import.meta.url).resolve("react-native/package.json"),
);
const phoneAbort = phoneRequire("abort-controller/dist/abort-controller") as {
  AbortController: typeof AbortController;
  AbortSignal: typeof AbortSignal;
};
globalThis.AbortController = phoneAbort.AbortController;
globalThis.AbortSignal = phoneAbort.AbortSignal;

// A redraw loop fails the test it runs in (#8114). React only logs it when an
// effect keeps setting state ("Maximum update depth exceeded"), so a screen
// that draws itself forever passed every spec: Chat home and its channel list
// did on 2026-12-15 (#8052). Thrown on the spot, which ends the loop inside
// the `act` that started it; failed after the test too when something
// between caught the throw and the test went on to pass. Only React's own
// line counts (a string first argument): an error boundary logging the
// caught throw must not throw again. What this cannot see, and the
// per-screen check beside it (`test/settles.tsx`): frapp-internal/phone/unit-tests.mdx
// § Redraw loops.
//
// Registered before the drafts' cleanup below: hooks run in reverse, so a
// failure here comes last and every cleanup still runs.
const REDRAW_LOOP = /Maximum update depth exceeded/;
const redrawLoops: string[] = [];
const logError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const [first] = args;
  if (typeof first !== "string" || !REDRAW_LOOP.test(first))
    return logError(...args);
  redrawLoops.push(first);
  throw new Error(`A screen keeps redrawing itself: ${first}`);
};
beforeEach(() => {
  redrawLoops.length = 0;
});
afterEach((context) => {
  const first = redrawLoops[0];
  redrawLoops.length = 0;
  const failed = (context.task.result?.errors?.length ?? 0) > 0;
  if (first && !failed)
    throw new Error(`A screen kept redrawing itself: ${first}`);
});

// Form drafts kept past a screen live in module memory (#4593); one test's
// draft must not open in the next.
afterEach(() => {
  dropAllKeptDrafts();
});

// A phone always has frames; Vitest's Node environment has none. The timer is
// looked up at the call, so a spec's fake timers run these too.
globalThis.requestAnimationFrame = (run) =>
  Number(setTimeout(() => run(performance.now()), 0));
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

// Mock global variables for Expo
globalThis.expo = globalThis.expo || {};
// @ts-expect-error mocking
globalThis.ExpoModulesCore_ExpoGlobal = {
  EventEmitter: class {},
};
// @ts-expect-error mocking
globalThis.ExpoModulesCore_NativeModulesProxy = {};

// Hashes with Node's own digest: `expo-crypto` needs its native module on import.
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digest: async (_algorithm: string, data: Uint8Array) =>
    createHash("sha256").update(data).digest(),
  randomUUID: () => globalThis.crypto.randomUUID(),
}));

// The root `expo-file-system` package calls `requireNativeModule("FileSystem")`
// on import, which fails under Vitest. Kept beside the legacy mock below while
// the remaining callers migrate off `expo-file-system/legacy`.
vi.mock("expo-file-system", () => {
  const joinUri = (parts: (string | { uri: string })[]) =>
    parts
      .map((part) => (typeof part === "string" ? part : part.uri))
      .reduce((acc, part) => {
        if (!acc) return part;
        return `${acc.replace(/\/+$/, "")}/${part.replace(/^\/+/, "")}`;
      }, "");

  class Directory {
    uri: string;
    exists = true;
    constructor(...uris: (string | { uri: string })[]) {
      this.uri = joinUri(uris);
    }
  }
  Object.assign(Directory.prototype, {
    create: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(() => []),
  });

  class File {
    uri: string;
    exists = true;
    size = 1024;
    constructor(...uris: (string | { uri: string })[]) {
      this.uri = joinUri(uris);
    }
  }
  Object.assign(File.prototype, {
    text: vi.fn().mockResolvedValue(""),
    base64: vi.fn().mockResolvedValue(""),
    create: vi.fn(),
    write: vi.fn(),
    delete: vi.fn(),
  });

  return {
    File,
    Directory,
    Paths: {
      cache: new Directory("file:///cache/"),
      document: new Directory("file:///document/"),
    },
  };
});

vi.mock("expo-file-system/legacy", () => {
  const uploadAsync = vi.fn().mockResolvedValue({ status: 200, body: "" });
  const downloadAsync = vi.fn(
    async (...[, fileUri]: [string, string, unknown?]) => ({
      uri: fileUri,
      status: 200,
      headers: {},
      mimeType: null,
    }),
  );
  return {
    cacheDirectory: "file:///cache/",
    documentDirectory: "file:///document/",
    writeAsStringAsync: vi.fn().mockResolvedValue(undefined),
    // A re-encoded or saved JPEG is read back to write its capture time in
    // (`lib/photo-capture-date.ts`); empty here, so nothing is written.
    readAsStringAsync: vi.fn().mockResolvedValue(""),
    // Chat photo upload PUTs raw bytes from a file URI rather than a DOM File
    // (`lib/chat/attachment-upload.ts`); a spec that exercises it overrides
    // these per test.
    getInfoAsync: vi.fn().mockResolvedValue({ exists: true, size: 1024 }),
    uploadAsync,
    // The same request as a task, which the composer's ring asks for.
    createUploadTask: vi.fn((url: string, uri: string, options: unknown) => ({
      uploadAsync: () => uploadAsync(url, uri, options),
      cancelAsync: vi.fn().mockResolvedValue(undefined),
    })),
    // Saving or sharing a chat image downloads it into the cache first
    // (`lib/chat/share-attachment.ts`).
    makeDirectoryAsync: vi.fn().mockResolvedValue(undefined),
    // Save to Photos names an album photo by the type the server sent, then
    // drops the cached copy (`lib/save-photos.ts`).
    moveAsync: vi.fn().mockResolvedValue(undefined),
    deleteAsync: vi.fn().mockResolvedValue(undefined),
    downloadAsync,
    // The same request as a task, which a caller that may stop it asks for.
    createDownloadResumable: vi.fn(
      (url: string, uri: string, options: unknown) => ({
        downloadAsync: () => downloadAsync(url, uri, options),
        cancelAsync: vi.fn().mockResolvedValue(undefined),
      }),
    ),
    FileSystemUploadType: {
      BINARY_CONTENT: 0,
      MULTIPART: 1,
    },
    FileSystemSessionType: {
      BACKGROUND: 0,
      FOREGROUND: 1,
    },
    EncodingType: {
      UTF8: "utf8",
      Base64: "base64",
    },
  };
});

// The keychain, in memory. `lib/query-client.ts` reaches it through
// `clearProductQueryCache` (the first-paint copy's profile lives there,
// #5768), so every spec that loads the query client would otherwise fail on
// the native module. Empty at the start of every spec file; a spec that cares
// what is in it mocks this module or `lib/session-store` itself.
vi.mock("expo-secure-store", () => {
  const items = new Map<string, string>();
  return {
    getItemAsync: vi.fn(async (key: string) => items.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => {
      items.set(key, value);
    }),
    deleteItemAsync: vi.fn(async (key: string) => {
      items.delete(key);
    }),
    AFTER_FIRST_UNLOCK: 0,
    WHEN_UNLOCKED: 5,
  };
});

// Default-denied on purpose: a spec that wants the happy path says so, and
// nothing accidentally exercises a granted-library path it did not set up.
vi.mock("expo-image-picker", () => ({
  requestMediaLibraryPermissionsAsync: vi
    .fn()
    .mockResolvedValue({ granted: false, canAskAgain: true }),
  launchImageLibraryAsync: vi.fn().mockResolvedValue({ canceled: true }),
  // The camera (#6464), denied and cancelled the same way.
  getCameraPermissionsAsync: vi
    .fn()
    .mockResolvedValue({ granted: false, canAskAgain: true }),
  requestCameraPermissionsAsync: vi
    .fn()
    .mockResolvedValue({ granted: false, canAskAgain: true }),
  launchCameraAsync: vi.fn().mockResolvedValue({ canceled: true }),
  // Android's stranded pick: none unless a spec sets one.
  getPendingResultAsync: vi.fn().mockResolvedValue(null),
}));

// s21's Files pick (#3401). `expo` itself pulls in Metro's runtime, which
// vitest can't load, and `lib/more/document-upload.ts` reads only
// `requireOptionalNativeModule` from it, to ask whether the binary has the
// file picker. Present by default; a spec for a binary without it says so.
vi.mock("expo", () => ({
  requireOptionalNativeModule: vi.fn(() => ({})),
}));

// Cancelled by default, as the image picker's library is denied: a spec that
// wants a pick resolves one.
vi.mock("expo-document-picker", () => ({
  getDocumentAsync: vi.fn().mockResolvedValue({ canceled: true, assets: null }),
}));

// The clipboard is native; specs assert on the call (expo-clipboard).
// No system Paste button (`UIPasteControl`) here, so Paste is Frapp's own
// button, which reads `getStringAsync` on the tap (#5626).
vi.mock("expo-clipboard", () => ({
  setStringAsync: vi.fn().mockResolvedValue(true),
  setImageAsync: vi.fn().mockResolvedValue(undefined),
  getStringAsync: vi.fn().mockResolvedValue(""),
  isPasteButtonAvailable: false,
  ClipboardPasteButton: () => null,
}));

// Chapter setup marks the chapter going live with a tap (#3351), and a
// reaction ticks, and a channel row's long press taps (`packages/ui/src/haptics`).
vi.mock("expo-haptics", () => ({
  notificationAsync: vi.fn().mockResolvedValue(undefined),
  selectionAsync: vi.fn().mockResolvedValue(undefined),
  impactAsync: vi.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: {
    Success: "success",
    Warning: "warning",
    Error: "error",
  },
}));

// expo-image is native. A host element named "ExpoImage" stands in, so a
// spec reads the props a photo was drawn with (source, cacheKey, placeholder).
vi.mock("expo-image", () => ({ Image: "ExpoImage" }));

vi.mock("expo-image-manipulator", () => ({
  ImageManipulator: {
    manipulate: vi.fn(() => {
      const context = {
        resize: vi.fn(() => context),
        renderAsync: vi.fn().mockResolvedValue({
          saveAsync: vi.fn().mockResolvedValue({ uri: "file:///out.jpg" }),
          release: vi.fn(),
        }),
        release: vi.fn(),
      };
      return context;
    }),
  },
  SaveFormat: { JPEG: "jpeg", PNG: "png", WEBP: "webp" },
}));

vi.mock("expo-sharing", () => ({
  isAvailableAsync: vi.fn().mockResolvedValue(true),
  shareAsync: vi.fn().mockResolvedValue(undefined),
}));

// `test/react-native-stub.ts` holds the stand-ins, so a spec can extend them
// (its `RenderingFlatList` draws rows) rather than restate the whole module.
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("./test/react-native-stub");
  return reactNativeStub;
});

// expo-router ships untranspiled source, so importing any screen or any
// component that navigates fails to parse under vitest. Mocked suite-wide for
// the same reason the native modules below are: a spec should be able to import
// a screen without pulling the router's real module graph in. `useRouter` hands
// back stable `vi.fn()`s so a spec can assert on navigation via
// `vi.mocked(useRouter)().push`.
//
// That `router` is one shared object for the whole file, and `clearMocks` is off
// globally (see vitest.config.ts for why), so **a spec asserting on navigation
// must clear it itself** — `beforeEach(() => vi.clearAllMocks())` — or calls
// accumulate across tests and `toHaveBeenCalledWith` passes from an earlier one.
// The same applies to any `useLocalSearchParams` return value a spec stubs in.
vi.mock("expo-router", () => {
  const router = {
    push: vi.fn(),
    replace: vi.fn(),
    navigate: vi.fn(),
    dismissTo: vi.fn(),
    back: vi.fn(),
    // s18's Scan code hands a code it read to the screen as its own params.
    setParams: vi.fn(),
    // Nothing behind the screen unless a spec says otherwise
    // (`mockReturnValue(true)`, as the chapter picker's does).
    canGoBack: vi.fn(() => false),
  };
  // Every mounted focus effect, re-runnable as one "the member came back"
  // event. A tab screen is never unmounted (a pushed one unmounts on back, which
  // a spec models as a remount), so state that must not outlive a
  // visit (a subscription refusal, #2297) is cleared on refocus, and a spec
  // can only prove that by refocusing: `act(() => __refocus())`. `__blur` is
  // the half before it, for a screen that must go quiet while another screen
  // is pushed over it: `act(() => __blur())`, then `__refocus` brings it back.
  const refocusers = new Set<() => void>();
  const blurrers = new Set<() => void>();
  // What `useIsFocused` reads: true from the first render, as the real hook is
  // on a focused screen, false after `__blur` and true again after
  // `__refocus`. One flag for the whole file, so a spec that blurs refocuses
  // before its test ends.
  let focused = true;
  const focusListeners = new Set<() => void>();
  const setFocused = (next: boolean) => {
    focused = next;
    for (const listener of [...focusListeners]) listener();
  };
  const subscribeFocus = (listener: () => void) => {
    focusListeners.add(listener);
    return () => {
      focusListeners.delete(listener);
    };
  };
  // The navigation container the launch logo reads to learn a screen is in
  // front (`components/launch-cover.tsx`). Not ready, with no state, until a
  // spec hands it one through `__setNavState`.
  let navState: object | undefined;
  const navListeners = new Set<() => void>();
  const navContainer = {
    isReady: () => navState !== undefined,
    getRootState: () => navState,
    addListener: (_event: string, listener: () => void) => {
      navListeners.add(listener);
      return () => {
        navListeners.delete(listener);
      };
    },
  };
  return {
    useNavigationContainerRef: () => navContainer,
    __setNavState: (next: object | undefined) => {
      navState = next;
      for (const listener of [...navListeners]) listener();
    },
    useRouter: () => router,
    // A screen's own navigation (`useNavigation`); its `setParams` is the
    // router's mock, so a spec reads either.
    useNavigation: () => router,
    // The imperative router (`lib/chat/open-link.ts`), the same object.
    router,
    useIsFocused: () =>
      React.useSyncExternalStore(subscribeFocus, () => focused),
    // Runs the effect on mount and on every callback-identity change, which
    // is the focused-screen behavior. `__refocus` below is the rest of it: the
    // real hook runs the cleanup on blur and the effect again on focus.
    useFocusEffect: (callback: () => undefined | (() => void)) => {
      React.useEffect(() => {
        let cleanup = callback();
        const refocus = () => {
          cleanup?.();
          cleanup = callback();
        };
        const blur = () => {
          cleanup?.();
          cleanup = undefined;
        };
        refocusers.add(refocus);
        blurrers.add(blur);
        return () => {
          refocusers.delete(refocus);
          blurrers.delete(blur);
          cleanup?.();
        };
      }, [callback]);
    },
    __refocus: () => {
      setFocused(true);
      for (const refocus of [...refocusers]) refocus();
    },
    __blur: () => {
      setFocused(false);
      for (const blur of [...blurrers]) blur();
    },
    useLocalSearchParams: vi.fn(() => ({})),
    useGlobalSearchParams: vi.fn(() => ({})),
    usePathname: vi.fn(() => "/"),
    useSegments: vi.fn(() => []),
    Link: "Link",
    Redirect: "Redirect",
    // The navigators' theme (`lib/navigation-theme.ts`): React Navigation's
    // dark default as data, and a provider that only renders its children.
    DarkTheme: {
      dark: true,
      colors: {
        primary: "rgb(10, 132, 255)",
        background: "rgb(1, 1, 1)",
        card: "rgb(18, 18, 18)",
        text: "rgb(229, 229, 231)",
        border: "rgb(39, 39, 41)",
        notification: "rgb(255, 69, 58)",
      },
      fonts: {},
    },
    ThemeProvider: ({ children }: { children?: React.ReactNode }) => children,
    // A host string cannot carry `.Screen`, and the tab and app layouts
    // register their routes with `<Tabs.Screen … />` and `<Stack.Screen … />`
    // (`lib/tab-layout.spec.tsx` renders both). Each renders as a host node
    // named for what it stands in for, so a spec can find them and read
    // `screenOptions` and `options`.
    Tabs: Object.assign(
      (props: Record<string, unknown>) => React.createElement("Tabs", props),
      {
        Screen: (props: Record<string, unknown>) =>
          React.createElement("Tabs.Screen", props),
      },
    ),
    Stack: Object.assign(
      (props: Record<string, unknown>) => React.createElement("Stack", props),
      {
        Screen: (props: Record<string, unknown>) =>
          React.createElement("Stack.Screen", props),
      },
    ),
  };
});

// Chat adapter dependencies (#937 C1). Both are mocked suite-wide because the
// adapters are imported transitively by the chat screens, and loading either
// real module pulls native code into the node env.
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
    getAllKeys: vi.fn().mockResolvedValue([]),
    multiGet: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("expo-linking", () => ({
  useURL: vi.fn(() => null),
  // The launch URL, read synchronously (`/join` peeks it on its first render).
  getLinkingURL: vi.fn(() => null),
  createURL: vi.fn((path: string) => `frapp://${path}`),
  parse: vi.fn(),
  // The update gate (#2526) hands the store link to the OS rather than an
  // in-app browser, so the App Store or Play app opens on the listing.
  openURL: vi.fn().mockResolvedValue(true),
}));

// `lib/client-version.ts` reads the native build on every API client, so any
// spec that mounts the client reaches this. Null is what a build with no
// native version reports, which sends no X-Client-Version header; a spec that
// wants a version mocks its own (`lib/client-version.spec.ts`).
vi.mock("expo-application", () => ({
  applicationId: null,
  nativeApplicationVersion: null,
  nativeBuildVersion: null,
}));

// `lib/notifications/push-device-name.ts` labels a push-token row with these
// (#4563); a spec that pins the label mocks its own.
vi.mock("expo-device", () => ({
  osVersion: null,
  modelName: null,
}));

vi.mock("expo-network", () => ({
  getNetworkStateAsync: vi
    .fn()
    .mockResolvedValue({ isConnected: true, isInternetReachable: true }),
  addNetworkStateListener: vi.fn(() => ({ remove: vi.fn() })),
}));

// New-in-S1 native modules: mocked suite-wide so importing any file that
// touches the provider stack never loads native code in the node/jsdom env.
vi.mock("react-native-gesture-handler", () => {
  // The chat image viewer's pinch, pan and double-tap (#2874). A gesture
  // needs a device, so a builder here records its kind and the callbacks it
  // was given, and `GestureDetector` is a host node carrying the composed
  // gesture, so a spec can find a callback and run it with a made-up event.
  const builder = (kind: string) => {
    const gesture: Record<string, unknown> & {
      handlers: Record<string, (...args: unknown[]) => void>;
    } = { kind, handlers: {} };
    for (const method of [
      "onBegin",
      "onStart",
      "onChange",
      "onUpdate",
      "onEnd",
      "onFinalize",
      "onTouchesDown",
      "onTouchesMove",
    ]) {
      gesture[method] = (handler: (...args: unknown[]) => void) => {
        gesture.handlers[method] = handler;
        return gesture;
      };
    }
    for (const method of [
      "averageTouches",
      "numberOfTaps",
      "runOnJS",
      "minDistance",
      "maxPointers",
      "activeOffsetX",
      "activeOffsetY",
      "failOffsetX",
      "failOffsetY",
      "enabled",
      "manualActivation",
    ]) {
      // The argument is kept under `config`, so a spec can pin a gesture's
      // activation (a pan that starts only one way).
      gesture[method] = (value: unknown) => {
        gesture.config = {
          ...(gesture.config as Record<string, unknown> | undefined),
          [method]: value,
        };
        return gesture;
      };
    }
    return gesture;
  };
  return {
    GestureHandlerRootView: "GestureHandlerRootView",
    GestureDetector: (props: Record<string, unknown>) =>
      React.createElement("GestureDetector", props),
    Gesture: {
      Pinch: () => builder("pinch"),
      Pan: () => builder("pan"),
      Tap: () => builder("tap"),
      LongPress: () => builder("longPress"),
      Race: (...gestures: unknown[]) => ({ kind: "race", gestures }),
      Exclusive: (...gestures: unknown[]) => ({ kind: "exclusive", gestures }),
      Simultaneous: (...gestures: unknown[]) => ({
        kind: "simultaneous",
        gestures,
      }),
    },
  };
});

// The new tree's overlays, the image viewer and the skeleton blocks' pulse
// animate through Reanimated. A shared value is
// a plain box read and written through `get`/`set`, the React Compiler-safe
// accessors both use. An animated style re-runs its updater on every read, the
// way the UI thread does, so a spec that runs a gesture callback can read the
// result. An animation resolves to its target at once, so a pulse reads as its
// low point; `useReducedMotion` is a mock a spec can flip.
vi.mock("react-native-reanimated", () => {
  // Entering animations are builders: each modifier returns a new builder
  // that keeps what it was given, so a spec can read which animation a view
  // was handed (`entering.animation`, "ZoomIn" or "FadeIn") and its
  // reduced-motion setting (`entering.reduceMotionMode`). One builder for
  // every entering animation the app uses, so a modifier a screen starts
  // calling is added once.
  const entering = (config: object): object => ({
    ...config,
    duration: (ms: number) => entering({ ...config, durationMs: ms }),
    delay: (ms: number) => entering({ ...config, delayMs: ms }),
    reduceMotion: (mode: string) =>
      entering({ ...config, reduceMotionMode: mode }),
    // Which curve it moves on is the kit's; a spec reads only that it has one.
    easing: () => entering({ ...config, eased: true }),
  });
  // Reads the updater afresh each time, as the UI thread would.
  const live = <T extends object>(updater: () => T) =>
    new Proxy({} as T, {
      get: (_target, key) => updater()[key as keyof T],
      ownKeys: () => Reflect.ownKeys(updater()),
      getOwnPropertyDescriptor: (_target, key) => ({
        configurable: true,
        enumerable: true,
        value: updater()[key as keyof T],
      }),
    });
  return {
    default: {
      Image: "Animated.Image",
      View: "Animated.View",
      createAnimatedComponent: <C>(component: C) => component,
    },
    useSharedValue: <T>(initial: T) =>
      React.useRef(
        (() => {
          let value = initial;
          return {
            get: () => value,
            set: (next: T) => {
              value = next;
            },
            modify: (change: (now: T) => T) => {
              value = change(value);
            },
          };
        })(),
      ).current,
    // No screen to measure a view on or to scroll, and no frames.
    useAnimatedRef: () => React.useRef(vi.fn()).current,
    measure: () => null,
    scrollTo: vi.fn(),
    useFrameCallback: () => React.useRef({ setActive: vi.fn() }).current,
    // Worked out afresh at each read, like the styles below.
    useDerivedValue: <T>(updater: () => T) => ({ get: updater }),
    useAnimatedStyle: live,
    useAnimatedProps: live,
    // With one thread there are no frames: it looks again at each render.
    useAnimatedReaction: <T>(
      prepare: () => T,
      react: (now: T, before: T | null) => void,
    ) => {
      const before = React.useRef<T | null>(null);
      React.useLayoutEffect(() => {
        const now = prepare();
        react(now, before.current);
        before.current = now;
      });
    },
    // A spec can read what an animation was asked for (the bar's fold).
    withTiming: vi.fn(<T>(value: T) => value),
    withRepeat: vi.fn(<T>(value: T) => value),
    withDelay: vi.fn(<T>(_delay: number, value: T) => value),
    // A sequence lands on its last step, as the steps above land at once.
    withSequence: vi.fn(<T>(...steps: T[]) => steps[steps.length - 1]),
    cancelAnimation: vi.fn(),
    useReducedMotion: vi.fn(() => false),
    Easing: {
      linear: (t: number) => t,
      ease: (t: number) => t,
      sin: (t: number) => t,
      cubic: (t: number) => t,
      inOut: (easing: (t: number) => number) => easing,
      out: (easing: (t: number) => number) => easing,
      bezier: () => (t: number) => t,
    },
    // Linear between the stops, held at the ends, as the bar's fold
    // (#4904) reads it: enough for a spec to read the drawn geometry.
    interpolate: (value: number, input: number[], output: number[]) => {
      if (value <= input[0]) return output[0];
      for (let i = 1; i < input.length; i++) {
        if (value <= input[i]) {
          const t = (value - input[i - 1]) / (input[i] - input[i - 1]);
          return output[i - 1] + t * (output[i] - output[i - 1]);
        }
      }
      return output[output.length - 1];
    },
    // Setup's live mark zooms in; join's views and setup's steps fade in.
    ZoomIn: entering({ animation: "ZoomIn" }),
    FadeIn: entering({ animation: "FadeIn" }),
    // A layer fades out as it closes.
    FadeOut: entering({ animation: "FadeOut" }),
    FadeInUp: entering({ animation: "FadeInUp" }),
    // The first screen's picture: each part fades up into its place.
    FadeInDown: entering({ animation: "FadeInDown" }),
    FadeOutUp: entering({ animation: "FadeOutUp" }),
    // The calendar on the wall turns its page from the side it comes from.
    FadeInLeft: entering({ animation: "FadeInLeft" }),
    FadeInRight: entering({ animation: "FadeInRight" }),
    // The composer's box moving between one row and two (#7627).
    LinearTransition: entering({ animation: "LinearTransition" }),
    ReduceMotion: { System: "system", Always: "always", Never: "never" },
  };
});

// There is one thread here: a call to the other one runs at once.
vi.mock("react-native-worklets", () => {
  const now = <A extends unknown[]>(fn: (...args: A) => void, ...args: A) => {
    fn(...args);
  };
  return { scheduleOnRN: now, scheduleOnUI: now };
});

vi.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: "SafeAreaProvider",
  SafeAreaView: "SafeAreaView",
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

// A native module: a string stand-in for the iOS picker, and the Android
// dialog's imperative opener as a spy a spec can drive.
vi.mock("@react-native-community/datetimepicker", () => ({
  default: "DateTimePicker",
  DateTimePickerAndroid: { open: vi.fn(), dismiss: vi.fn() },
}));

vi.mock("expo-web-browser", () => ({
  openBrowserAsync: vi.fn().mockResolvedValue({ type: "dismiss" }),
}));

// expo-router's own copy of React Navigation, which app code reaches only as
// `expo-router/react-navigation`: Metro refuses an app import of
// `@react-navigation/*` since SDK 56. Its real module graph doesn't parse here,
// for the reason the `expo-router` mock above gives. Only the screen's
// navigation and route contexts are stood in. Unprovided they read
// `undefined`, as they do in a sheet on a device, and a spec that needs a
// screen provides them.
vi.mock("expo-router/react-navigation", () => ({
  NavigationContainerRefContext: React.createContext(undefined),
  NavigationContext: React.createContext(undefined),
  NavigationRouteContext: React.createContext(undefined),
  // Asks before leaving unsaved posted minutes (#4412); a no-op off a stack.
  usePreventRemove: () => undefined,
}));

vi.mock("expo-font", () => ({
  useFonts: vi.fn(() => [true, null]),
  loadAsync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@expo-google-fonts/figtree", () => ({
  useFonts: vi.fn(() => [true, null]),
  Figtree_400Regular: "Figtree_400Regular",
  Figtree_400Regular_Italic: "Figtree_400Regular_Italic",
  Figtree_600SemiBold: "Figtree_600SemiBold",
  Figtree_700Bold: "Figtree_700Bold",
  Figtree_700Bold_Italic: "Figtree_700Bold_Italic",
}));

// The new tree imports one face per file, so only the faces it uses reach
// its bundle (`frapp/font-faces.ts`); each file `require`s a TTF Node can't load.
vi.mock("@expo-google-fonts/figtree/300Light", () => ({
  Figtree_300Light: "Figtree_300Light",
}));
vi.mock("@expo-google-fonts/figtree/400Regular", () => ({
  Figtree_400Regular: "Figtree_400Regular",
}));
vi.mock("@expo-google-fonts/figtree/500Medium", () => ({
  Figtree_500Medium: "Figtree_500Medium",
}));
vi.mock("@expo-google-fonts/figtree/600SemiBold", () => ({
  Figtree_600SemiBold: "Figtree_600SemiBold",
}));
vi.mock("@expo-google-fonts/figtree/700Bold", () => ({
  Figtree_700Bold: "Figtree_700Bold",
}));
vi.mock("@expo-google-fonts/figtree/400Regular_Italic", () => ({
  Figtree_400Regular_Italic: "Figtree_400Regular_Italic",
}));
vi.mock("@expo-google-fonts/figtree/700Bold_Italic", () => ({
  Figtree_700Bold_Italic: "Figtree_700Bold_Italic",
}));

vi.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: vi.fn().mockResolvedValue(true),
  hideAsync: vi.fn().mockResolvedValue(true),
}));

vi.mock("react-native-keyboard-controller", () => ({
  KeyboardProvider: "KeyboardProvider",
}));

// `lib/keyboard.tsx` reads the execution environment through `lib/expo-go.ts`,
// so every screen inside `KeyboardAvoidingArea` (#3346) loads `expo-constants`,
// whose real module needs a native bridge. The suite runs as Expo Go, the path
// that never loads the keyboard library, so anything gated on `isExpoGo` takes
// its Expo Go path by default. A spec that tests a store-build path mocks
// `expo-constants` itself with another `executionEnvironment`.
vi.mock("expo-constants", () => ({
  default: { executionEnvironment: "storeClient" },
  ExecutionEnvironment: {
    Bare: "bare",
    Standalone: "standalone",
    StoreClient: "storeClient",
  },
}));

// `expo-notifications` is reached only through `lib/notifications/push.ts`,
// whose loader seam (`setPushLoaderForTests`) is how specs inject a fake. This
// suite-wide mock exists for the *other* direction: a screen that imports the
// runtime hook must not drag the real package into the node env. Keeping it
// here mirrors `react-native-keyboard-controller` above — and note
// `lib/notifications/push.spec.ts` pins the source shape precisely because a
// mock like this one would otherwise hide a static import that crashes Expo Go.
vi.mock("expo-notifications", () => ({
  setNotificationChannelAsync: vi.fn().mockResolvedValue(null),
  getPermissionsAsync: vi.fn().mockResolvedValue({
    granted: false,
    canAskAgain: true,
    status: "undetermined",
  }),
  requestPermissionsAsync: vi.fn().mockResolvedValue({
    granted: true,
    canAskAgain: false,
    status: "granted",
  }),
  getExpoPushTokenAsync: vi.fn().mockResolvedValue({ type: "expo", data: "" }),
  getLastNotificationResponse: vi.fn(() => null),
  clearLastNotificationResponse: vi.fn(),
  addNotificationResponseReceivedListener: vi.fn(() => ({ remove: vi.fn() })),
  addPushTokenListener: vi.fn(() => ({ remove: vi.fn() })),
  scheduleNotificationAsync: vi.fn().mockResolvedValue("local-1"),
  cancelScheduledNotificationAsync: vi.fn().mockResolvedValue(undefined),
  dismissNotificationAsync: vi.fn().mockResolvedValue(undefined),
  getPresentedNotificationsAsync: vi.fn().mockResolvedValue([]),
  setNotificationHandler: vi.fn(),
  setBadgeCountAsync: vi.fn().mockResolvedValue(true),
}));

// `react-native-svg` ships untranspiled source, so importing any component that
// draws a glyph — the bar (#937 S2) or the task checkbox (C3) — fails to
// parse under vitest with `SyntaxError: Unexpected token 'typeof'`. Mocked
// suite-wide for the same reason `expo-router` is: a spec should be able to
// import a component without pulling a native module graph in.
//
// The stand-ins keep their props, so a spec can still assert on a glyph's
// resolved `stroke`/`fill` — which is the whole point of the token reads in
// `components/tab-glyphs.tsx` and `components/tasks/task-glyphs.tsx`.
// Observability SDKs: native bindings do not exist under vitest. Specs that
// need a live PostHog surface bind `createMemoryPostHogAdapter` instead.
vi.mock("posthog-react-native", () => {
  class PostHog {
    /** How many clients were built, so a spec can prove none was. */
    static constructed = 0;
    constructor() {
      PostHog.constructed += 1;
    }
    identify() {}
    reset() {}
    group() {}
    register() {}
    resetGroupPropertiesForFlags() {}
    optOut() {}
    optIn() {}
    stopSessionRecording() {}
    capture() {}
    async screen() {}
    getSessionId() {
      return "";
    }
    getDistinctId() {
      return "";
    }
    isFeatureEnabled() {
      return false;
    }
    reloadFeatureFlags() {}
  }
  return { default: PostHog, PostHog };
});

vi.mock("@sentry/react-native", () => ({
  init: vi.fn(),
  wrap: (component: unknown) => component,
  setUser: vi.fn(),
  // Both QueryClients report failures through it (`lib/sentry/query-errors.ts`).
  captureException: vi.fn(),
  // The rating prompt's week after a crash (`frapp/shell/rating-host.tsx`).
  crashedLastRun: vi.fn(async () => false),
  // Chat home's refused-channels warning (`lib/chat/channels-error.ts`).
  captureMessage: vi.fn(),
  mobileReplayIntegration: vi.fn(),
  // Navigation timing (`app/_layout.tsx`, `lib/sentry/screen-ready.tsx`). A
  // spy that renders nothing, so a spec can read the `ready` it was last given.
  expoRouterIntegration: vi.fn(),
  TimeToFullDisplay: vi.fn(() => null),
  // Click to content (#7604): one span per move.
  startInactiveSpan: vi.fn(() => ({ end: vi.fn() })),
}));

// The glass layer's native pieces (`glass` in `@repo/ui`). String
// stand-ins, so a spec can find them by type; the suite's stub runs as iOS,
// where Liquid Glass is reported unavailable unless a spec says otherwise.
vi.mock("expo-blur", () => ({
  BlurView: "BlurView",
  BlurTargetView: "BlurTargetView",
}));
vi.mock("expo-glass-effect", () => ({
  GlassView: "GlassView",
  GlassContainer: "GlassContainer",
  isLiquidGlassAvailable: vi.fn(() => false),
}));

vi.mock("react-native-svg", () => ({
  default: "Svg",
  Svg: "Svg",
  Path: "Path",
  Rect: "Rect",
  Circle: "Circle",
  Ellipse: "Ellipse",
  Line: "Line",
  Polyline: "Polyline",
  Polygon: "Polygon",
  G: "G",
  Defs: "Defs",
  LinearGradient: "LinearGradient",
  RadialGradient: "RadialGradient",
  Pattern: "Pattern",
  Text: "SvgText",
  Stop: "Stop",
}));
