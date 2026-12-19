import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import type { ScreenScroll } from "@/lib/screen-scroll";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { color, scrollbar, size, space } from "../theme";
import { BlurTarget, GlassBackdrop, useBlurTarget } from "./glass";
import { useFloatingBarRoom } from "./glass-tab-bar";
import { PullToRefresh } from "./pull-to-refresh";
import { Wash } from "./wash";

/**
 * Holds the screen still while something on it is dragged (a `Sortable`
 * row by its grip), so the finger moves the row, not the page. A screen
 * outside `Screen` (a sheet, a spec) gets a lock that does nothing.
 */
const ScrollLock = createContext<(locked: boolean) => void>(() => {});

/** Stop, and give back, the screen's scrolling: see `ScrollLock`. */
export function useScrollLock(): (locked: boolean) => void {
  return useContext(ScrollLock);
}

/**
 * Scrolls the screen so a view on it sits a little under the screen's top
 * edge: a row a link named (Calendar's held posting, #7713), as web's
 * `scrollWithin` does. A view outside `Screen` is left where it is.
 */
const ScrollToView = createContext<(node: View | null) => void>(() => {});

/** Scroll the screen to one of its views: see `ScrollToView`. */
export function useScrollToView(): (node: View | null) => void {
  return useContext(ScrollToView);
}

/** The room left above a view scrolled to, so what is over it still shows. */
const SCROLLED_ROOM = space[16];

type ScreenProps = {
  /** The screen's `Header`. */
  header?: ReactNode;
  /** The screen's `ActionBar`, floating at its foot. */
  bar?: ReactNode;
  /**
   * The header's buttons float over the content, which scrolls under them:
   * a record's page, whose title is its first line of content (R3Phones).
   * Otherwise the content starts under the header.
   */
  headerFloats?: boolean;
  /**
   * With `headerFloats`, the content starts at the screen's very top, under
   * the status bar and the header's buttons: a photo that fills the top of
   * your Profile (Paul, 2026-12-14). The content keeps what it draws there
   * clear of the buttons itself.
   */
  bleed?: boolean;
  /**
   * The content's scroll view and every move of it, for something that
   * tracks rows scrolled out of view (chat home's unread pills, #7872).
   */
  scrollRef?: RefObject<ScrollView | null>;
  onScroll?: (scroll: ScreenScroll) => void;
  /** Drawn over the content, outside its scroll view: it never moves a row. */
  overlay?: ReactNode;
  /**
   * A pull at the top fetches every read showing again (#8305): a screen of
   * things to read and browse turns it on, a form or an editor doesn't. Set
   * it for the screen's whole life: a scroll view draws a different tree
   * with a refresh control than without one, so turning it on or off
   * remounts the content.
   */
  refreshable?: boolean;
  children: ReactNode;
};

/**
 * One phone screen in the new Frapp: the ground, Frapp's wash at the top,
 * the header inside the safe area, the content scrolling, and room at the
 * foot for whichever bar floats there (the tab bar or the screen's own
 * action bar).
 *
 * It is also where Android's glass gets something to blur: with
 * `ANDROID_GLASS_BLURS` on, the content is the blur's target, and the
 * header's and the bar's glass read it from context. Glass inside the
 * content can't blur what it sits in, so it is tinted (`BlurTarget`).
 */
export function Screen({
  header,
  bar,
  headerFloats = false,
  bleed = false,
  scrollRef,
  onScroll,
  overlay,
  refreshable = false,
  children,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const room = useFloatingBarRoom();
  const target = useBlurTarget();
  const [locked, setLocked] = useState(false);
  const scroller = useRef<ScrollView | null>(null);
  // Where the content is: kept whole, so a layout or a size change reports
  // as a scroll does, and a list that never scrolled still says its size.
  const at = useRef<ScreenScroll>({ y: 0, viewport: 0, content: 0 });
  const tell = (change: Partial<ScreenScroll>) => {
    at.current = { ...at.current, ...change };
    onScroll?.(at.current);
  };
  const report = onScroll
    ? (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { contentOffset, layoutMeasurement, contentSize } =
          event.nativeEvent;
        tell({
          y: contentOffset.y,
          viewport: layoutMeasurement.height,
          content: contentSize.height,
        });
      }
    : undefined;
  // The content inside the scroll view: a view is measured against it, so
  // its offset is where it sits in the content, whatever is scrolled.
  const inner = useRef<View>(null as unknown as View);
  const scrollToView = useCallback((node: View | null) => {
    const list = scroller.current;
    if (!node || !list || !inner.current) return;
    node.measureLayout(inner.current, (_x, y) =>
      list.scrollTo({ y: Math.max(0, y - SCROLLED_ROOM), animated: true }),
    );
  }, []);
  const content = (
    <ScrollView
      ref={(node) => {
        scroller.current = node;
        if (scrollRef) scrollRef.current = node;
      }}
      innerViewRef={inner}
      onScroll={report}
      onLayout={
        onScroll
          ? (event) => tell({ viewport: event.nativeEvent.layout.height })
          : undefined
      }
      onContentSizeChange={
        onScroll ? (_width, height) => tell({ content: height }) : undefined
      }
      scrollEventThrottle={onScroll ? 16 : undefined}
      style={styles.fill}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: room },
        headerFloats &&
          (bleed
            ? styles.bleed
            : { paddingTop: insets.top + size.paneHeaderCompact }),
      ]}
      scrollEnabled={!locked}
      refreshControl={
        refreshable ? (
          <PullToRefresh
            // Android draws its disc over the content from the scroll
            // view's top, which a floating header covers. An iPhone draws
            // its spinner in the gap the pull opens above the content, and
            // an offset would push it down behind a photo that bleeds.
            progressViewOffset={
              headerFloats && Platform.OS === "android"
                ? insets.top + size.paneHeaderCompact
                : undefined
            }
          />
        ) : undefined
      }
      keyboardShouldPersistTaps="handled"
      // A drag on the page puts the keyboard away, as Messages and Notes do
      // (Paul, 2026-12-11).
      keyboardDismissMode="on-drag"
      // The iPhone draws a black indicator for a light page (#6721).
      indicatorStyle={scrollbar.indicatorOnPhone}
      // A field under the keyboard scrolls into view (P7.2): the scroll
      // view insets itself on an iPhone, and the area around it lifts on
      // Android.
      automaticallyAdjustKeyboardInsets
    >
      <ScrollLock.Provider value={setLocked}>
        <ScrollToView.Provider value={scrollToView}>
          {children}
        </ScrollToView.Provider>
      </ScrollLock.Provider>
    </ScrollView>
  );
  const lifted = (
    <KeyboardAvoidingArea style={styles.fill} iosInsetFromScrollView>
      {content}
    </KeyboardAvoidingArea>
  );
  const head = header ? (
    <View
      style={[
        { paddingTop: insets.top },
        headerFloats && styles.floatingHeader,
      ]}
      pointerEvents="box-none"
    >
      {header}
    </View>
  ) : null;
  return (
    <GlassBackdrop value={target.backdrop}>
      <View style={styles.screen}>
        <Wash />
        {headerFloats ? null : head}
        <BlurTarget
          blurs={target.blurs}
          onTarget={target.onTarget}
          style={styles.fill}
        >
          {lifted}
          {overlay}
        </BlurTarget>
        {headerFloats ? head : null}
        {bar}
      </View>
    </GlassBackdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  content: { paddingTop: space[2] },
  bleed: { paddingTop: 0 },
  floatingHeader: { position: "absolute", top: 0, left: 0, right: 0 },
});
