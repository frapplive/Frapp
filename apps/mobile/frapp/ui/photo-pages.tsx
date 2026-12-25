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
import { MESSAGE_WORDS, PHOTO_LOAD_FAILED } from "@repo/validation";
import type { Size } from "@/lib/chat/image-zoom";
import { pressHaptic } from "@/lib/haptics";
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
import { useFloatingBarBottom } from "./bar-foot";
import { IconButton } from "./button";
import { FloatingHeader } from "./floating-header";
import { Glass } from "./glass";
import { Layer } from "./layer";
import { Menu, type MenuEntry, type MenuPoint } from "./menu";
import type { SymbolName } from "./symbol";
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
 * Each is a button in the glass bar at the foot and a row of the menu the
 * "..." and a long press open.
 */
export type PhotoAction = {
  label: string;
  symbol: SymbolName;
  onPress: () => void;
  /** It is running (a save, a share): the button is busy. */
  busy?: boolean;
  /** Its recorded name (#8313), where its label is built. */
  track?: string;
};

/**
 * Photos full screen on the phone (#8280): the frame chat's (#7570), an
 * album's (#7694) and a task's photos all open in. The photo fills the
 * screen on the ground; over it float the floating header's glass (the
 * close at the top left, what it is from in the middle, the "..." at the
 * right) and a glass bar of `actions` at the foot.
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
 * A photo that can't load says so in the words every phone photo viewer
 * uses. How a save went is said in a toast, which draws over the viewer.
 */
export function PhotoPages({
  pages,
  openId,
  onShow,
  onClose,
  title,
  meta,
  actions = [],
}: {
  pages: readonly PhotoPage[];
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
  index,
  onShow,
  onClose,
  title,
  meta,
  actions,
}: {
  pages: readonly PhotoPage[];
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
  if (zoomedAt !== index) {
    setZoomedAt(index);
    setZoomedId(null);
  }
  const [menuAt, setMenuAt] = useState<MenuPoint | null>(null);
  const drag = useSharedValue(0);
  const total = pages.length;
  const page = pages[index]!;
  const zoomed = zoomedId === page.id;
  // A photo that couldn't load keeps the glass up: its close is the way out.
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
        {pages.map((one, at) => (
          <View key={one.id} style={{ width, height }}>
            <ZoomPhoto
              natural={natural.get(one.id) ?? null}
              active={at === index}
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
      </ScrollView>
      <Animated.View
        testID="photo-viewer-top"
        pointerEvents={chrome ? "box-none" : "none"}
        style={[styles.top, { paddingTop: insets.top + space[2] }, glass]}
      >
        <FloatingHeader
          lead="close"
          thing={MESSAGE_WORDS.thisPhoto}
          onLead={onClose}
          title={title}
          titleLine={line || undefined}
          more={entries}
        />
      </Animated.View>
      {actions.length > 0 ? (
        <Animated.View
          testID="photo-viewer-actions"
          pointerEvents={chrome ? "box-none" : "none"}
          style={[StyleSheet.absoluteFill, glass]}
        >
          <View
            pointerEvents="box-none"
            style={[styles.dock, { bottom: foot }]}
          >
            <View style={styles.bar} accessibilityRole="toolbar">
              <Glass style={styles.glass} />
              {actions.map((action) => (
                <IconButton
                  key={action.label}
                  surface="inGlass"
                  symbol={action.symbol}
                  label={action.label}
                  track={action.track ?? action.label}
                  busy={action.busy}
                  onPress={action.onPress}
                />
              ))}
            </View>
          </View>
        </Animated.View>
      ) : null}
      <Menu at={menuAt} entries={entries} onClose={() => setMenuAt(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: "absolute",
    left: size.screenInset,
    right: size.screenInset,
    alignItems: "center",
  },
  bar: {
    maxWidth: "100%",
    height: size.floatingBar,
    borderRadius: radius.full,
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    paddingHorizontal: space[1.5],
  },
  glass: { ...StyleSheet.absoluteFill, borderRadius: radius.full },
  viewer: { flex: 1 },
  ground: { backgroundColor: color.ground },
  top: { position: "absolute", top: 0, left: 0, right: 0 },
  picture: { flex: 1 },
  failed: {
    ...text("body"),
    color: color.textMuted,
    textAlign: "center",
    marginTop: "auto",
    marginBottom: "auto",
  },
});
