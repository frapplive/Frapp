import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
import type { Size } from "../zoom-photo/zoom-photo.model";
import { pressHaptic } from "../haptics/haptics.phone";
import { PhotoImage, type PhotoSource } from "../photo-image/photo-image.phone";
import { color, motion, opacity, radius, size, space } from "@repo/theme/phone";
import { useFloatingBarBottom } from "../bar-foot/bar-foot.phone";
import { MainButton } from "../bar-main/bar-main.phone";
import { Round } from "../bar-middle/bar-middle.phone";
import { BAR_EDGE } from "../stands-on/stands-on.phone";
import { EdgeBlur, Glass } from "../glass/glass.phone";
import { phoneLook } from "../look/phone";
import { Layer } from "../layer/layer.phone";
import { Menu, type MenuEntry, type MenuPoint } from "../menu/menu.phone";
import { PlayMark } from "../play-mark/play-mark.phone";
import { TopName } from "../top-name/top-name.phone";
import { BACK_TOP, WayBackPlace } from "../way-back/way-back.phone";
import { ZoomPhoto, type PhotoDismiss } from "../zoom-photo/zoom-photo.phone";
import { photoViewerLook } from "./photo-viewer.look";
import {
  type PhotoAction,
  photoPlace,
  type PhotoViewerProps as Shared,
  type ViewerPhoto,
} from "./photo-viewer.model";

export type { PhotoAction } from "./photo-viewer.model";

const ui = phoneLook(photoViewerLook);

/** One it pages to. */
export type PhonePhoto = ViewerPhoto<PhotoSource>;

export type PhotoViewerProps = Shared<PhotoSource> & {
  /** How many there are, when `photos` is only those read so far. */
  total?: number;
  /** Under the title, after its place: when it was sent. */
  meta?: string | null;
  /**
   * The main one and as many more as fit are buttons in the bar at the foot;
   * all of them are rows of the menu its name and a long press open.
   */
  actions?: readonly PhotoAction[];
  /**
   * Draws a video's player, which the app has and this package doesn't:
   * every viewer that is handed a video hands this too.
   */
  player?: (video: PhonePhoto, playing: VideoPlaying) => ReactNode;
};

/** What a video's player is told by the page it plays in. */
type VideoPlaying = {
  /** It is what the viewer opened on: pressed to play. */
  autoPlay: boolean;
  /** It can't be played: the page says so in its place. */
  onFailed: () => void;
};

/**
 * What a load that failed is remembered by: the photo and the link it tried,
 * so one handed a fresh link tries again. A video's player asks for its own
 * fresh link before it gives up, so a video is remembered by itself.
 */
const tryOf = ({ id, original, video }: PhonePhoto) =>
  video ? id : `${id}\n${original.uri}`;

/** A screen reader's steps, named for what each goes to, as web's sides are. */
const stepActions = (before?: PhonePhoto, after?: PhonePhoto) => [
  {
    name: "previous",
    label: before?.video
      ? MESSAGE_WORDS.previousVideo
      : MESSAGE_WORDS.previousPhoto,
  },
  {
    name: "next",
    label: after?.video ? MESSAGE_WORDS.nextVideo : MESSAGE_WORDS.nextPhoto,
  },
];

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
 * A video (`player`) plays in the same place under the phone's own player
 * controls, between the name and the bar, which stay up: a tap there is the
 * player's, so it can't hide them, and it doesn't zoom. Only the page in
 * view has a player, so a video stops when it is swiped off or the viewer
 * closes; the ones beside it are their first frame under a play mark. One
 * the viewer opened on plays by itself. A drag up or down still closes it.
 *
 * Only the photos around the one shown are drawn: an album can hold
 * thousands. The rest hold their place in the pager.
 *
 * A photo that can't load says so in the words every phone photo viewer
 * uses. How a save went is said in a toast, which draws over the viewer.
 */
export function PhotoViewer({
  photos,
  total = photos.length,
  openId,
  onShow,
  onClose,
  title,
  meta,
  actions = [],
  player,
}: PhotoViewerProps) {
  const index = openId ? photos.findIndex(({ id }) => id === openId) : -1;
  if (index === -1) return null;
  return (
    <Layer onBack={onClose}>
      <Pages
        photos={photos}
        total={total}
        index={index}
        onShow={onShow}
        onClose={onClose}
        title={title}
        meta={meta}
        actions={actions}
        player={player}
      />
    </Layer>
  );
}

function Pages({
  photos,
  total,
  index,
  onShow,
  onClose,
  title,
  meta,
  actions,
  player,
}: Omit<PhotoViewerProps, "openId"> & {
  total: number;
  index: number;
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
  // The one it opened on, until it steps away: a video there was pressed to
  // play, and one paged to waits for its own play.
  const [openedOn, setOpenedOn] = useState<string | null>(photos[index]!.id);
  if (zoomedAt !== index) {
    setZoomedAt(index);
    setZoomedId(null);
    setPassing(index);
    setOpenedOn(null);
  }
  const from = Math.max(0, Math.min(index, passing) - READY);
  const to = Math.min(photos.length, Math.max(index, passing) + READY + 1);
  const [barWidth, setBarWidth] = useState(0);
  const [menuAt, setMenuAt] = useState<MenuPoint | null>(null);
  const drag = useSharedValue(0);
  const top = insets.top + BACK_TOP;
  const page = photos[index]!;
  const zoomed = zoomedId === page.id;
  // A photo that couldn't load keeps the glass up: Back is the way out.
  const isFailed = (one: PhonePhoto) =>
    Boolean(one.broken) || failed.has(tryOf(one));
  const plays = (one: PhonePhoto) => Boolean(one.video && player);
  // A video's taps are its player's, so nothing there could bring it back.
  const chrome = chromeAsked || isFailed(page) || plays(page);
  // The player's own controls, clear of the name and the bar.
  const between = {
    paddingTop: top + size.touch,
    paddingBottom: foot + size.barRow + BAR_EDGE,
  };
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
    const next = photos[index + delta];
    if (next) onShow(next.id);
  }

  function onSettled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const place = Math.round(event.nativeEvent.contentOffset.x / width);
    const landed = photos[place];
    if (landed && place !== index) onShow(landed.id);
  }

  const does = actions.map((action) => ({
    ...action,
    track: action.track ?? action.label,
    onPress: () => {
      if (action.leaves) onClose();
      action.onPress();
    },
  }));
  const entries: MenuEntry[] = does.map((action) => ({
    label: action.label,
    track: action.track,
    icon: action.symbol,
    onSelect: action.onPress,
  }));
  const main = does.find((action) => action.main);
  const rounds = does.filter((action) => !action.main).slice(0, ROUNDS);
  // Its name opens a menu only for what the bar has no room for.
  const inBar = rounds.length + (main ? 1 : 0) === does.length;
  const besideMain =
    barWidth -
    2 * BAR_EDGE -
    rounds.length * (size.barControl + BAR_EDGE) -
    BAR_EDGE;
  // The place leads: a narrow phone cuts the line from its end, and the end
  // of a date is what a member can do without (#8638).
  const line = [photoPlace(index, total), meta].filter(Boolean).join(" · ");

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
        // A playing video's controls are a screen reader's to reach.
        accessible={!plays(page) || isFailed(page)}
        accessibilityRole="image"
        accessibilityLabel={
          total > 1
            ? `${page.label}, ${MESSAGE_WORDS[page.video ? "showVideo" : "showPhoto"](index + 1, total)}`
            : page.label
        }
        accessibilityActions={
          total > 1
            ? stepActions(photos[index - 1], photos[index + 1])
            : undefined
        }
        onAccessibilityAction={(event: AccessibilityActionEvent) => {
          if (event.nativeEvent.actionName === "previous") step(-1);
          if (event.nativeEvent.actionName === "next") step(1);
        }}
      >
        <View style={{ width: from * width }} />
        {photos.slice(from, to).map((one) => (
          <View key={one.id} style={{ width, height }}>
            <ZoomPhoto
              natural={natural.get(one.id) ?? null}
              active={one.id === page.id}
              zooms={!plays(one)}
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
              {isFailed(one) ? (
                <View style={styles.middle}>
                  <Text {...ui("failed")}>
                    {one.video ? MESSAGE_WORDS.videoFailed : PHOTO_LOAD_FAILED}
                  </Text>
                </View>
              ) : plays(one) ? (
                <View style={[styles.picture, between]}>
                  {one.id === page.id ? (
                    player?.(one, {
                      autoPlay: one.id === openedOn,
                      onFailed: () =>
                        setFailed((before) => new Set(before).add(tryOf(one))),
                    })
                  ) : (
                    <View style={styles.picture}>
                      {one.preview ? (
                        <PhotoImage
                          source={one.preview}
                          contentFit="contain"
                          recyclingKey={one.id}
                          style={styles.picture}
                        />
                      ) : null}
                      <PlayMark />
                    </View>
                  )}
                </View>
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
                    setFailed((before) => new Set(before).add(tryOf(one)))
                  }
                />
              )}
            </ZoomPhoto>
          </View>
        ))}
        <View style={{ width: (photos.length - to) * width }} />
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
              track={action.track}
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
  middle: { flex: 1, justifyContent: "center" },
});
