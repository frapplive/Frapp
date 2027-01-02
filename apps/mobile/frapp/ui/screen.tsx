import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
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
import { useKeptMemory } from "@repo/hooks/kept-view";
import { MainActionPlace } from "@repo/hooks/main-action";
import type { ScreenScroll } from "@/lib/screen-scroll";
import { useAnimatedRef, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { color, scrollbar, size, space } from "@repo/theme/phone";
import { BlurTarget, GlassBackdrop, useBlurTarget } from "@repo/ui/phone/glass";
import {
  useFloatingBarBottom,
  useFloatingBarRoom,
} from "@repo/ui/phone/bar-foot";
import {
  BarTeller,
  useBarScroll,
  useBarTab,
  useWayBack,
} from "@repo/ui/phone/bar-host";
import { type BarAsks, leavesItself } from "@repo/ui/phone/bar-asks";
import { DragScrollProvider } from "@repo/ui/phone/drag-scroll";
import { ScrollLockProvider } from "@repo/ui/phone/scroll-lock";
import { useClearOfBar } from "./clear-of-bar";
import { HeaderAway } from "@repo/ui/phone/header-marks";
import { PullToRefresh } from "./pull-to-refresh";
import { TopShade } from "./top-shade";
import { stir } from "./touch-timing";
import { usePosterSize } from "./poster";
import { BACK_LINE, BackRow, WayBackPlace } from "@repo/ui/phone/way-back";
import { Wash } from "@repo/ui/phone/wash";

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

/**
 * What every `Screen` under it draws over its content, scrolling with it: a
 * settings page's "Read only" row, whichever screen the page opened as.
 */
const ScreenNoticeContext = createContext<ReactNode>(null);
export const ScreenNotice = ScreenNoticeContext.Provider;

/** How far a page is read before the header's row is wholly under the clock. */
const HEADER_AWAY = space[1] + size.touch;

/** The room left above a view scrolled to, so what is over it still shows. */
const SCROLLED_ROOM = space[16];

/**
 * Scrolls `list` as near `target` as its rows allow, and answers where that
 * is: past its end an iPhone would show nothing.
 */
function scrollNear(
  list: ScrollView | null,
  { viewport, content }: ScreenScroll,
  target: number,
): number {
  if (viewport === 0) return 0;
  const y = Math.min(target, Math.max(0, content - viewport));
  list?.scrollTo({ y, animated: false });
  return y;
}

/**
 * Scrolls `list` to `target` in sight of the member, no further than its
 * rows go. It measures both sizes now: a row is laid out before the list has
 * said how long its content became.
 */
function scrollInside(list: ScrollView, content: View, target: number) {
  list.getNativeScrollRef()?.measure((_x, _y, _width, viewport) =>
    content.measure((_cx, _cy, _cwidth, length) =>
      list.scrollTo({
        y: Math.max(0, Math.min(target, length - viewport)),
        animated: true,
      }),
    ),
  );
}

/**
 * Keeps where a list was scrolled under `name`, and puts it back there when
 * the list is opened again (#8669), as web's `useKeptScroll` does. The rows
 * may still be loading, so it holds the place as they arrive, until they
 * reach it, the member scrolls, or something else moves the list. Another
 * name on the same screen (Actives, then Alumni) opens at its own place.
 * `fresh` is a screen a link opened on what is at its top: it opens there.
 *
 * `at` is where the content is now. `moved` is told each change of it, with
 * what it was; `letGo` is the start of the member's own drag.
 */
function useKeptPlace(
  scroller: RefObject<ScrollView | null>,
  at: RefObject<ScreenScroll>,
  name: string | undefined,
  fresh: boolean,
): { moved: (was: ScreenScroll) => void; letGo: () => void } {
  const { read, write } = useKeptMemory();
  const key = name === undefined ? null : `scroll:${name}`;
  /** Where it is still to be put, or `null` once it is there. */
  const target = useRef<number | null>(null);
  /** Where it was last put on the way there. */
  const placed = useRef(0);
  const shown = useRef<string | null>(null);
  useLayoutEffect(() => {
    const switched = shown.current !== null && shown.current !== key;
    const opened = shown.current === null;
    shown.current = key;
    if (key === null) return;
    if (fresh && opened) write(key, 0);
    target.current = read<number>(key) ?? (switched ? 0 : null);
    if (target.current === null) return;
    // The size known here is still the last list's, so this isn't the end of
    // it: the new rows say their own size next.
    placed.current = scrollNear(scroller.current, at.current, target.current);
  }, [key, fresh, read, write, scroller, at]);

  return {
    moved: (was) => {
      if (key === null) return;
      const { y, viewport, content } = at.current;
      if (target.current !== null) {
        if (content !== was.content || viewport !== was.viewport) {
          placed.current = scrollNear(
            scroller.current,
            at.current,
            target.current,
          );
          if (viewport > 0 && placed.current === target.current)
            target.current = null;
          return;
        }
        if (Math.abs(y - placed.current) <= 1) return;
        target.current = null;
      }
      // Pulled past its top, it is at its top.
      write(key, Math.max(0, y));
    },
    letGo: () => {
      target.current = null;
    },
  };
}

type ScreenProps = {
  /** The screen's `Header`: the first thing in its content. */
  header?: ReactNode;
  /**
   * What the phone's one bar holds for it (`BarAsks`): its main button, its
   * search, Cancel. An opened page has its way back, at its top left,
   * without asking. `null` is a page that leaves the bar out, as a story
   * does: what there is to press is in its `foot`.
   */
  bar?: BarAsks | null;
  /**
   * What the page is answered with, at a thumb and in sight however far its
   * content is read: a vote's Yes and No. It is over the bar, or in its place.
   */
  foot?: ReactNode;
  /**
   * The content starts at the screen's very top, under the clock: an album's
   * cover (`Poster`).
   */
  bleed?: boolean;
  /**
   * The content's scroll view and every move of it, for something that
   * tracks rows scrolled out of view (chat home's unread pills, #7872).
   */
  scrollRef?: RefObject<ScrollView | null>;
  onScroll?: (scroll: ScreenScroll) => void;
  /**
   * Names the list the screen holds (`directory:actives`, a folder), so
   * opening it again finds it scrolled where it was, as web's `PaneBody`
   * does. A place's pushed list has one; a tab's stays mounted, and a form or
   * a record leaves it out.
   */
  keep?: string;
  /** Opens at its top all the same: a link to what is there opened it. */
  fresh?: boolean;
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

/** A page with nothing to do but read and go back. */
const NOTHING: BarAsks = {};

/**
 * One phone screen in the new Frapp: the ground, Frapp's wash at the top,
 * the page scrolling from its name down, away under the clock (`TopShade`),
 * Back at the top left of one opened from another (`WayBackPlace`), and room
 * at the foot for the phone's one bar, at two rows on a tab's own screen and one on
 * a page opened from there.
 *
 * It is also where Android's glass gets something to blur: with
 * `ANDROID_GLASS_BLURS` on, the content is the blur's target, and the bar's
 * glass reads it from context. Glass inside the
 * content can't blur what it sits in, so it is tinted (`BlurTarget`).
 */
export function Screen({
  header,
  bar: asks = NOTHING,
  foot,
  bleed = false,
  scrollRef,
  onScroll,
  keep,
  fresh = false,
  overlay,
  refreshable = false,
  children,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const bar = asks ?? NOTHING;
  const poster = usePosterSize();
  const notice = useContext(ScreenNoticeContext);
  // One to come back from has the opened page's bar, on a tab too.
  const isPlace = useBarTab() !== null && !leavesItself(bar);
  const back = useWayBack(bar);
  const underBar = useFloatingBarRoom(isPlace);
  const noBar = useFloatingBarBottom();
  const barRoom = asks ? underBar : noBar;
  const scrolled = useBarScroll();
  const barScroll = isPlace ? scrolled : null;
  const target = useBlurTarget();
  const [locked, setLocked] = useState(false);
  const scroller = useRef<ScrollView | null>(null);
  // Where the content is: kept whole, so a layout or a size change reports
  // as a scroll does, and a list that never scrolled still says its size.
  const at = useRef<ScreenScroll>({ y: 0, viewport: 0, content: 0 });
  const kept = useKeptPlace(scroller, at, keep, fresh);
  const down = useSharedValue(0);
  const [away, setAway] = useState(false);
  const tell = (change: Partial<ScreenScroll>) => {
    const was = at.current;
    at.current = { ...was, ...change };
    onScroll?.(at.current);
    down.set(at.current.y);
    setAway(at.current.y > HEADER_AWAY);
    kept.moved(was);
    // A list that only grew hasn't been read down, and one bouncing off its
    // end isn't being read back up.
    if (barScroll && at.current.content === was.content) {
      const { viewport, content } = at.current;
      const last = Math.max(0, content - viewport);
      const seen = (y: number) => Math.min(Math.max(0, y), last);
      barScroll(seen(at.current.y), seen(at.current.y) - seen(was.y));
    }
  };
  const report = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    stir();
    tell({
      y: contentOffset.y,
      viewport: layoutMeasurement.height,
      content: contentSize.height,
    });
  };
  // The content inside the scroll view: a view is measured against it, so
  // its offset is where it sits in the content, whatever is scrolled.
  const inner = useRef<View>(null as unknown as View);
  const clock = insets.top + (back ? BACK_LINE : 0);
  const clearOfBar = useClearOfBar(
    scroller,
    inner,
    at,
    !isPlace,
    clock + space[2],
  );
  const view = useAnimatedRef<ScrollView>();
  // What is at the foot has its own room, under the scroll view.
  const covered = foot ? 0 : barRoom;
  const dragScroll = useMemo(
    () => ({ view, y: down, top: clock, bottom: covered }),
    [view, down, clock, covered],
  );
  const scrollToView = useCallback(
    (node: View | null) => {
      const list = scroller.current;
      if (!node || !list || !inner.current) return;
      node.measureLayout(inner.current, (_x, y) =>
        scrollInside(list, inner.current, y - insets.top - SCROLLED_ROOM),
      );
    },
    [insets.top],
  );
  const content = (
    <ScrollView
      ref={(node) => {
        scroller.current = node;
        view(node);
        if (scrollRef) scrollRef.current = node;
      }}
      innerViewRef={inner}
      onScroll={report}
      onLayout={(event) => tell({ viewport: event.nativeEvent.layout.height })}
      onContentSizeChange={(_width, height) => {
        clearOfBar?.grew(height - at.current.content);
        tell({ content: height });
      }}
      onFocus={clearOfBar?.moved}
      onScrollBeginDrag={keep === undefined ? undefined : kept.letGo}
      scrollEventThrottle={16}
      style={styles.fill}
      contentContainerStyle={{
        paddingTop: bleed ? 0 : insets.top,
        paddingBottom: foot ? space[4] : barRoom,
      }}
      scrollEnabled={!locked}
      refreshControl={
        refreshable ? (
          <PullToRefresh
            // The page starts behind the clock, and the spinner under it.
            // An iPhone's is in the gap the pull opens, which over a photo
            // that bleeds is already clear of it.
            progressViewOffset={
              bleed && Platform.OS === "ios" ? undefined : insets.top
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
      scrollIndicatorInsets={{ top: insets.top }}
      // A field under the keyboard scrolls into view: the scroll
      // view insets itself on an iPhone, and the area around it lifts on
      // Android.
      automaticallyAdjustKeyboardInsets
    >
      <ScrollLockProvider value={setLocked}>
        <DragScrollProvider value={dragScroll}>
          <ScrollToView.Provider value={scrollToView}>
            <HeaderAway value={away}>
              {header ?? (bleed ? null : <BackRow />)}
            </HeaderAway>
            {bleed ? null : <View style={styles.underHeader} />}
            {notice ? <View style={styles.notice}>{notice}</View> : null}
            {children}
          </ScrollToView.Provider>
        </DragScrollProvider>
      </ScrollLockProvider>
    </ScrollView>
  );
  const lifted = (
    <KeyboardAvoidingArea style={styles.fill} iosInsetFromScrollView>
      {content}
    </KeyboardAvoidingArea>
  );
  const page: ComponentProps<typeof WayBackPlace>["children"] = (top) => (
    <>
      <Wash />
      <BlurTarget
        blurs={target.blurs}
        onTarget={target.onTarget}
        style={styles.fill}
      >
        {lifted}
        {foot ? <View style={{ paddingBottom: barRoom }}>{foot}</View> : null}
        <TopShade
          y={down}
          back={back !== null}
          name={top?.name}
          gone={bleed ? poster.height - insets.top : top?.away}
        />
        {overlay ? (
          <View
            pointerEvents="box-none"
            style={[styles.overlay, { top: insets.top }]}
          >
            {overlay}
          </View>
        ) : null}
      </BlurTarget>
      {asks ? <BarTeller bar={asks} /> : null}
    </>
  );
  return (
    <MainActionPlace>
      <GlassBackdrop value={target.backdrop}>
        <View style={styles.screen}>
          <WayBackPlace back={back}>{page}</WayBackPlace>
        </View>
      </GlassBackdrop>
    </MainActionPlace>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  underHeader: { height: space[2] },
  notice: { paddingBottom: space[4] },
  overlay: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
