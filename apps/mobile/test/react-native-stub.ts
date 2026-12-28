import React from "react";
import { vi } from "vitest";

/**
 * The suite's `react-native`, which `vitest.setup.ts` mocks the module with.
 *
 * It lives in its own module so a spec can extend it rather than restate it:
 * `vi.mock("react-native", …)` in a spec replaces the setup's mock outright,
 * and its `importOriginal` is react-native-web, not this. A spec that needs a
 * different stand-in (see {@link RenderingFlatList}) spreads this object and
 * overrides the one entry.
 */
export const reactNativeStub = {
  Platform: {
    OS: "ios",
    select: vi.fn((opts) => opts.ios),
  },
  AppState: {
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
    removeEventListener: vi.fn(),
    currentState: "active",
  },
  // The app asks in its own dialog (`lib/ask.ts`), which falls back to this
  // one where no host is mounted, as in a spec without one. Such a spec reads
  // the buttons off this mock.
  Alert: {
    alert: vi.fn(),
  },
  // The same iPhone 17 window as `useWindowDimensions` below.
  Dimensions: {
    get: vi.fn(() => ({ width: 402, height: 874, scale: 3, fontScale: 1 })),
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
  // Outcomes a sighted member reads off the screen are announced to VoiceOver
  // through this, because `accessibilityLiveRegion` is Android-only. A spec
  // asserting on it clears it itself (`clearMocks` is off, see the config).
  AccessibilityInfo: {
    announceForAccessibility: vi.fn(),
    // The queued form: a field's error, which can arrive with others.
    announceForAccessibilityWithOptions: vi.fn(),
    // An overlay moves a screen reader's focus onto itself as it appears
    // (spec/ui/mobile/patterns.md § Overlays).
    sendAccessibilityEvent: vi.fn(),
    // The glass menu hands focus back to a row named by its tag on close.
    setAccessibilityFocus: vi.fn(),
    // Motion follows the Reduce Motion setting live
    // (`lib/use-reduce-motion.ts`). Off by default; a spec flips it, or
    // runs the listener the hook registered.
    isReduceMotionEnabled: vi.fn().mockResolvedValue(false),
    // Glass falls back to solid under Reduce Transparency
    // (`components/glass-surface.tsx`). Off by default.
    isReduceTransparencyEnabled: vi.fn().mockResolvedValue(false),
    // A toast that offers an action waits for a screen reader's user
    // (`toast` in `@repo/ui`). Off by default.
    isScreenReaderEnabled: vi.fn().mockResolvedValue(false),
    // Android's "Time to take action" setting. Answers what it was given,
    // as iOS does and as Android does with the setting untouched.
    getRecommendedTimeoutMillis: vi.fn((asked: number) =>
      Promise.resolve(asked),
    ),
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
  // Enough of the styling/layout surface for Signet token factories and
  // component tests; string stand-ins render fine under react-test-renderer.
  StyleSheet: {
    create: <T>(styles: T) => styles,
    // Merges nested arrays left to right and skips falsy entries, as React
    // Native's does, so code that reads a flattened style sees real values.
    flatten: function flatten(style: unknown): Record<string, unknown> {
      if (Array.isArray(style)) {
        return style.reduce<Record<string, unknown>>(
          (acc, entry) => ({ ...acc, ...flatten(entry) }),
          {},
        );
      }
      return style && typeof style === "object"
        ? (style as Record<string, unknown>)
        : {};
    },
    hairlineWidth: 1,
  },
  useColorScheme: () => "dark",
  // An iPhone 17's window, which the bar's panel measures (`bar-panel.tsx`).
  useWindowDimensions: () => ({
    width: 402,
    height: 874,
    scale: 3,
    fontScale: 1,
  }),
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  // Added with the chat attachment renderer (#1229), which previews image
  // attachments inline.
  Image: "Image",
  ScrollView: "ScrollView",
  // Pull-to-refresh (#3385) on ScreenShell's ScrollView and Directory's list.
  RefreshControl: "RefreshControl",
  TextInput: "TextInput",
  // Added with s16's rendered spec (#3022): its notification rows are switches.
  Switch: "Switch",
  // The chat thread windows its messages with a FlatList. As a string stand-in
  // it renders its props but never invokes `renderItem`, so a test that needs
  // to assert on a row should call the row component directly. A spec that
  // needs the rows inside the screen's own tree swaps in `RenderingFlatList`
  // below.
  FlatList: "FlatList",
  // The emoji picker's grid (#6978); `RenderingSectionList` below draws it.
  SectionList: "SectionList",
  ActivityIndicator: "ActivityIndicator",
  // Nothing in the app opens one (patterns.md § Overlays; lint refuses the
  // import). Kept so the overlay specs can check that nothing renders one
  // (the glass menu's, #5517; the photo pager's, #6330).
  Modal: "Modal",
  KeyboardAvoidingView: "KeyboardAvoidingView",
  // Settings search lights the row it lands on with a fading wash
  // (`components/settings/setting-anchor.tsx`). Enough of `Animated` to draw
  // it: the wash's view, a value, and animations that never run.
  Animated: {
    View: "Animated.View",
    Value: class {
      constructor(public value: number) {}
      setValue(next: number) {
        this.value = next;
      }
    },
    timing: vi.fn(() => ({ start: vi.fn() })),
    delay: vi.fn(() => ({ start: vi.fn() })),
    sequence: vi.fn(() => ({ start: vi.fn() })),
    // A recording's live dot breathes in a loop (#7947).
    loop: vi.fn(() => ({ start: vi.fn(), stop: vi.fn() })),
  },
  Share: {
    share: vi.fn().mockResolvedValue({ action: "sharedAction" }),
    sharedAction: "sharedAction",
    dismissedAction: "dismissedAction",
  },
  // The update gate (#2526) holds Android's back button while it blocks and
  // dismisses any open keyboard when it appears.
  BackHandler: {
    addEventListener: vi.fn(() => ({ remove: vi.fn() })),
  },
  Keyboard: {
    dismiss: vi.fn(),
    // Ask's opening steps its crest down while the keyboard is up (#4904).
    addListener: vi.fn(() => ({ remove: vi.fn() })),
    isVisible: vi.fn(() => false),
    // Where it stands while it is up; a conversation's checks read it.
    metrics: vi.fn((): { screenY: number } | undefined => undefined),
  },
};

/**
 * A `FlatList` that draws its rows, for a spec that has to see them where the
 * screen puts them: inside a context provider the screen wraps the list in,
 * say. It renders `ListHeaderComponent`, every item (no windowing), then
 * `ListFooterComponent`,
 * inside a host `FlatList` node that carries the list's props, so a spec can
 * still read `inverted`, `onEndReached` and the rest off it. A list that
 * brings its own scroll view (`renderScrollComponent`) has them inside it.
 *
 * Opt-in, per spec:
 *
 * ```ts
 * vi.mock("react-native", async () => {
 *   const { reactNativeStub, RenderingFlatList } = await import("@/test/react-native-stub");
 *   return { ...reactNativeStub, FlatList: RenderingFlatList };
 * });
 * ```
 *
 * The suite-wide default stays the string stand-in, which never calls
 * `renderItem`, so a spec that only needs a row renders that row directly.
 */
export function RenderingFlatList<T>(props: {
  data?: readonly T[] | null;
  renderItem?: (info: { item: T; index: number }) => React.ReactNode;
  keyExtractor?: (item: T, index: number) => string;
  ListHeaderComponent?: React.ComponentType | React.ReactElement | null;
  ListFooterComponent?: React.ComponentType | React.ReactElement | null;
  renderScrollComponent?: (props: object) => React.ReactElement;
}) {
  const {
    data,
    renderItem,
    keyExtractor,
    ListHeaderComponent: Header,
    ListFooterComponent: Footer,
    renderScrollComponent,
  } = props;
  const rows = (data ?? []).map((item, index) =>
    React.createElement(
      React.Fragment,
      { key: keyExtractor ? keyExtractor(item, index) : String(index) },
      renderItem ? renderItem({ item, index }) : null,
    ),
  );
  const drawn = (
    part: React.ComponentType | React.ReactElement | null | undefined,
  ) =>
    !part
      ? null
      : React.isValidElement(part)
        ? part
        : React.createElement(part as React.ComponentType);
  const parts = [drawn(Header), ...rows, drawn(Footer)];
  return React.createElement(
    "FlatList",
    props,
    ...(renderScrollComponent
      ? [React.cloneElement(renderScrollComponent({}), {}, ...parts)]
      : parts),
  );
}

/**
 * A `SectionList` that draws every section's name and items, unwindowed,
 * inside a host `SectionList` node carrying the list's props: the
 * `RenderingFlatList` of a sectioned list. Opt-in per spec, as that one is.
 */
export function RenderingSectionList<
  T,
  S extends { data: readonly T[] },
>(props: {
  sections: readonly S[];
  renderItem?: (info: {
    item: T;
    index: number;
    section: S;
  }) => React.ReactNode;
  renderSectionHeader?: (info: { section: S }) => React.ReactNode;
  keyExtractor?: (item: T, index: number) => string;
}) {
  const { sections, renderItem, renderSectionHeader, keyExtractor } = props;
  const drawn = sections.flatMap((section, at) => [
    React.createElement(
      React.Fragment,
      { key: `section-${at}` },
      renderSectionHeader ? renderSectionHeader({ section }) : null,
    ),
    ...section.data.map((item, index) =>
      React.createElement(
        React.Fragment,
        { key: keyExtractor ? keyExtractor(item, index) : `${at}-${index}` },
        renderItem ? renderItem({ item, index, section }) : null,
      ),
    ),
  ]);
  return React.createElement("SectionList", props, ...drawn);
}
