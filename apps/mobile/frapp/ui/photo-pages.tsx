import { useCallback, useEffect, useRef, useState } from "react";
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { gesture } from "@repo/theme/tokens";
import { closeLabel, MESSAGE_WORDS, PHOTO_LOAD_FAILED } from "@repo/validation";
import type { Size } from "@/lib/chat/image-zoom";
import { pressHaptic } from "@repo/ui/phone/haptics";
import { PhotoImage, type PhotoSource } from "@/lib/photo-image";
import {
  color,
  motion,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { useFloatingBarBottom } from "@repo/ui/phone/bar-foot";
import { MainButton } from "@repo/ui/phone/bar-main";
import { Round } from "@repo/ui/phone/bar-middle";
import { BAR_EDGE } from "@repo/ui/phone/stands-on";
import { EdgeBlur, Glass } from "@repo/ui/phone/glass";
import { Layer } from "@repo/ui/phone/layer";
import { Menu, type MenuEntry, type MenuPoint } from "@repo/ui/phone/menu";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { TopName } from "./top-name";
import { BACK_TOP, WayBackPlace } from "@repo/ui/phone/way-back";
import { ZoomPhoto, type PhotoDismiss } from "./zoom-photo";

const STEP_ACTIONS = [
  { name: "previous", label: MESSAGE_WORDS.previousPhoto },
  { name: "next", label: MESSAGE_WORDS.nextPhoto },
];

/**
 * What a failed load is remembered by: the page and the link it tried, so a
 * page handed a fresh link (a task photo's, once it is shown) tries again.
 */
const failureKey = (page: PhotoPage) => `${page.id}\n${page.original.uri}`;

/** One photo the viewer pages to: the original, the preview under it, its name. */
export type PhotoPage = {
  id: string;
  original: PhotoSource;
  /** Drawn while the original loads: the copy the grid already holds. */
  preview: PhotoSource | null;
  /** What a screen reader hears for it: a file's name, "Photo 3". */
  label: string;
};

/**
 * Something to do with the photo shown: Share, Save, Reply, Go to message.
 * The main one and as many more as fit are buttons in the bar at the foot;
 * all of them are rows of the menu its name and a long press open.
 */
export type PhotoAction = {
  label: string;
  symbol: SymbolName;
  onPress: () => void;
  /** It is running (a save, a share): the button is busy. */
  busy?: boolean;
  /** Its recorded name (#8313), where its label is built. */
  track?: string;
  /** What most people open a photo to do: the bar's own button. */
  main?: boolean;
};

/**
 * How far under the name its blur is gone, and how much of it thins
 * (`EdgeBlur`): a photo can be white all the way up, so it thins under the
 * line below the name rather than across both.
 */
const BLUR_BELOW = space[12];
const BLUR_THINS = space[14];

/** How many quiet actions stand in the bar beside the main one. */
const ROUNDS = 2;

/** Photos kept ready to swipe to, each side of the one shown. */
const READY = 2;

/**
 * Photos full screen on the phone (#8280): the frame chat's (#7570), an
 * album's (#7694) and a task's photos all open in. The photo fills the
 * screen on the ground; over it stand what it is from, small at the top with
 * Back before it, and the bar at the foot, which holds `actions`.
 *
 * - A swipe pages; a screen reader steps with the photo's previous and next
 *   actions.
 * - Pinch, double-tap and a zoomed drag zoom (`ZoomPhoto`); zoomed, the
 *   pager holds still until the photo fits again.
 * - Dragging a fitted photo up or down past `gesture.dismiss` closes it,
 *   with a tick at the point, as iOS Photos and WhatsApp close theirs; the
 *   dark thins as it goes, showing where it came from. The close, Android's
 *   back and a screen reader's escape close it too.
 * - A tap hides the glass and leaves the photo; another brings it back.
 * - Opened while the member types, it puts the keyboard away: the keyboard
 *   draws over every layer, and would cover the bar at the foot.
 * - A long press opens the actions as a menu, with a firm tap you can feel.
 *
 * Only the photos around the one shown are drawn: an album can hold
 * thousands. The rest hold their place in the pager.
 *
 * A photo that can't load says so in the words every phone photo viewer
 * uses. How a save went is said in a toast, which draws over the viewer.
 */
export function PhotoPages({
  pages,
  total = pages.length,
  openId,
  onShow,
  onClose,
  title,
  meta,
  actions = [],
}: {
  pages: readonly PhotoPage[];
  /** How many there are, when `pages` is only those read so far. */
  total?: number;
  /** The photo shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
  /** What it is from: who sent it, the album's name, the task's. */
  title: string;
  /** Under it, before "2 of 3": when it was sent. */
  meta?: string | null;
  actions?: readonly PhotoAction[];
}) {
  const index = openId ? pages.findIndex((page) => page.id === openId) : -1;
  if (index === -1) return null;
  return (
    <Layer onBack={onClose}>
      <Pages
        pages={pages}
        total={total}
        index={index}
        onShow={onShow}
        onClose={onClose}
        title={title}
        meta={meta}
        actions={actions}
      />
    </Layer>
  );
}

function Pages({
  pages,
  total,
  index,
  onShow,
  onClose,
  title,
  meta,
  actions,
}: {
  pages: readonly PhotoPage[];
  total: number;
  index: number;
  onShow: (id: string) => void;
  onClose: () => void;
  title: string;
  meta?: string | null;
  actions: readonly PhotoAction[];
}) {
  const insets = useSafeAreaInsets();
  const foot = useFloatingBarBottom();
  const { width, height } = useWindowDimensions();
  const pager = useRef<ScrollView>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const [natural, setNatural] = useState<ReadonlyMap<string, Size>>(
    () => new Map(),
  );
  const [chromeAsked, setChrome] = useState(true);
  // Which page is zoomed: the pager holds still while the shown one is. A
  // page the pager leaves is fitted, however it left (a swipe, a screen
  // reader's step), so a new page starts with none.
  const [zoomedId, setZoomedId] = useState<string | null>(null);
  const [zoomedAt, setZoomedAt] = useState(index);
  // The page the pager is passing: a few quick swipes run on before it
  // settles, and the photos keep up with it.
  const [passing, setPassing] = useState(index);
  if (zoomedAt !== index) {
    setZoomedAt(index);
    setZoomedId(null);
    setPassing(index);
  }
  const from = Math.max(0, Math.min(index, passing) - READY);
  const to = Math.min(pages.length, Math.max(index, passing) + READY + 1);
  const [barWidth, setBarWidth] = useState(0);
  const [menuAt, setMenuAt] = useState<MenuPoint | null>(null);
  const drag = useSharedValue(0);
  const top = insets.top + BACK_TOP;
  const page = pages[index]!;
  const zoomed = zoomedId === page.id;
  // A photo that couldn't load keeps the glass up: Back is the way out.
  const chrome = chromeAsked || failed.has(failureKey(page));
  useEffect(() => {
    Keyboard.dismiss();
  }, []);
  // A step from a screen reader's action scrolls the pager there; a swipe
  // already sits there, and scrolling to where it is moves nothing.
  useEffect(() => {
    pager.current?.scrollTo({ x: index * width, animated: false });
  }, [index, width]);

  const dismiss: PhotoDismiss = { drag, onClose };
  const toggleChrome = useCallback(() => setChrome((shown) => !shown), []);
  const openMenu = useCallback((pageX: number, pageY: number) => {
    pressHaptic();
    setMenuAt({ x: pageX, y: pageY });
  }, []);

  function step(delta: -1 | 1) {
    const next = pages[index + delta];
    if (next) onShow(next.id);
  }

  function onSettled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const place = Math.round(event.nativeEvent.contentOffset.x / width);
    const landed = pages[place];
    if (landed && place !== index) onShow(landed.id);
  }

  const entries: MenuEntry[] = actions.map((action) => ({
    label: action.label,
    track: action.track ?? action.label,
    icon: action.symbol,
    onSelect: action.onPress,
  }));
  const main = actions.find((action) => action.main) ?? null;
  const rounds = actions.filter((action) => !action.main).slice(0, ROUNDS);
  // Its name opens a menu only for what the bar has no room for.
  const inBar = rounds.length + (main ? 1 : 0) === actions.length;
  const besideMain =
    barWidth -
    2 * BAR_EDGE -
    rounds.length * (size.barControl + BAR_EDGE) -
    BAR_EDGE;
  // The place leads: a narrow phone cuts the line from its end, and the end
  // of a date is what a member can do without (#8638).
  const line = [
    total > 1 ? MESSAGE_WORDS.photoPlace(index + 1, total) : null,
    meta,
  ]
    .filter(Boolean)
    .join(" · ");

  // The dark thins as the photo is dragged off, and the glass goes with it.
  const ground = useAnimatedStyle(() => ({
    opacity: interpolate(
      Math.abs(drag.get()),
      [0, gesture.dismiss],
      [opacity.shown, opacity.away],
      "clamp",
    ),
  }));
  const glass = useAnimatedStyle(() => ({
    opacity: chrome
      ? interpolate(
          Math.abs(drag.get()),
          [0, gesture.dismiss],
          [opacity.shown, opacity.hidden],
          "clamp",
        )
      : withTiming(opacity.hidden, { duration: motion.standard.duration }),
  }));

  return (
    <View
      testID="photo-viewer"
      style={styles.viewer}
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
    >
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.ground, ground]}
      />
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        // Zoomed, a drag looks around the photo; it pages once it fits.
        scrollEnabled={!zoomed}
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: index * width, y: 0 }}
        onScroll={({ nativeEvent }) =>
          setPassing(Math.round(nativeEvent.contentOffset.x / width))
        }
        scrollEventThrottle={32}
        onMomentumScrollEnd={onSettled}
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          total > 1
            ? `${page.label}, ${MESSAGE_WORDS.showPhoto(index + 1, total)}`
            : page.label
        }
        accessibilityActions={total > 1 ? STEP_ACTIONS : undefined}
        onAccessibilityAction={(event: AccessibilityActionEvent) => {
          if (event.nativeEvent.actionName === "previous") step(-1);
          if (event.nativeEvent.actionName === "next") step(1);
        }}
      >
        <View style={{ width: from * width }} />
        {pages.slice(from, to).map((one) => (
          <View key={one.id} style={{ width, height }}>
            <ZoomPhoto
              natural={natural.get(one.id) ?? null}
              active={one.id === page.id}
              dismiss={dismiss}
              onTap={toggleChrome}
              onLongPress={entries.length > 0 ? openMenu : undefined}
              onZoomedChange={(now) =>
                setZoomedId((before) =>
                  now ? one.id : before === one.id ? null : before,
                )
              }
            >
              {/* Inside the photo's gestures, so a drag still closes it. */}
              {failed.has(failureKey(one)) ? (
                <Text style={styles.failed}>{PHOTO_LOAD_FAILED}</Text>
              ) : (
                <PhotoImage
                  source={one.original}
                  placeholderSource={one.preview}
                  placeholderContentFit="contain"
                  contentFit="contain"
                  recyclingKey={one.id}
                  style={styles.picture}
                  onNaturalSize={(w, h) =>
                    setNatural((before) =>
                      new Map(before).set(one.id, { width: w, height: h }),
                    )
                  }
                  onFailed={() =>
                    setFailed((before) => new Set(before).add(failureKey(one)))
                  }
                />
              )}
            </ZoomPhoto>
          </View>
        ))}
        <View style={{ width: (pages.length - to) * width }} />
      </ScrollView>
      <Animated.View
        testID="photo-viewer-top"
        pointerEvents={chrome ? "box-none" : "none"}
        style={[styles.top, { paddingTop: top }, glass]}
      >
        {/* A photo as tall as the screen runs under the name. */}
        <EdgeBlur height={top + size.touch + BLUR_BELOW} thins={BLUR_THINS} />
        <WayBackPlace
          back={{
            spoken: closeLabel(MESSAGE_WORDS.thisPhoto),
            onPress: onClose,
          }}
        >
          {() => (
            <View pointerEvents="box-none" style={styles.overBlur}>
              <TopName
                name={title}
                of={MESSAGE_WORDS.thisPhoto}
                line={line ? { words: line } : null}
                entries={inBar ? [] : entries}
              />
            </View>
          )}
        </WayBackPlace>
      </Animated.View>
      <Animated.View
        testID="photo-viewer-actions"
        pointerEvents={chrome ? "box-none" : "none"}
        style={[StyleSheet.absoluteFill, glass]}
      >
        <View
          style={[styles.bar, { bottom: foot }]}
          accessibilityRole="toolbar"
          onLayout={(event) => setBarWidth(event.nativeEvent.layout.width)}
        >
          <Glass style={styles.glass} />
          {rounds.map((action) => (
            <Round
              key={action.label}
              symbol={action.symbol}
              label={action.label}
              track={action.track ?? action.label}
              busy={action.busy}
              onPress={action.onPress}
            />
          ))}
          <View style={styles.apart} />
          <MainButton
            main={main ? { ...main, pending: main.busy } : null}
            fold={false}
            most={0}
            room={barWidth > 0 ? besideMain : undefined}
          />
        </View>
      </Animated.View>
      <Menu at={menuAt} entries={entries} onClose={() => setMenuAt(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: size.screenInset,
    right: size.screenInset,
    height: size.barRow,
    flexDirection: "row",
    alignItems: "center",
    gap: BAR_EDGE,
    padding: BAR_EDGE,
  },
  glass: { ...StyleSheet.absoluteFill, borderRadius: radius.drop },
  apart: { flex: 1 },
  viewer: { flex: 1 },
  ground: { backgroundColor: color.ground },
  top: { position: "absolute", top: 0, left: 0, right: 0 },
  // `EdgeBlur` draws at zIndex 1.
  overBlur: { zIndex: 1 },
  picture: { flex: 1 },
  failed: {
    ...text("body"),
    color: color.textMuted,
    textAlign: "center",
    marginTop: "auto",
    marginBottom: "auto",
  },
});
