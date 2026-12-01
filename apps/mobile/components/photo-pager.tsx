import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { SignetTokens } from "@repo/theme/signet";
import { PHOTO_LOAD_FAILED } from "@repo/validation";
import { CloseGlyph } from "@/components/control-glyphs";
import {
  VIEWER_CONTROL_COLOR,
  VIEWER_COUNTER_COLOR,
  VIEWER_GLYPH_SIZE,
} from "@/components/chat/viewer-glyphs";
import { InOverlayLayer } from "@/components/overlay-layer";
import { useHoldSwipeBack } from "@/lib/back-target";
import {
  focusReturnOf,
  useBackToClose,
  useFocusOnOpen,
  useReturnFocusOnClose,
  type FocusReturn,
  type FocusTarget,
} from "@/lib/overlay";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * The phone's full-screen photo pager (#6330): a set of photos one a page,
 * swiped sideways between, as Google Photos and Apple Photos page through an
 * album, with "2 of 14" and a close. An album's photos
 * (`app/(app)/photo-album.tsx`, `spec/behavior/photos.md` § Screens) and a
 * task's photos and proof (`components/tasks/task-photos.tsx`,
 * `spec/behavior/tasks.md` § Photos) and a chat message's images
 * (`components/chat/image-viewer.tsx`, `spec/behavior/chat/README.md`) all
 * open in it. Chat's pages zoom: a page reports its zoom through
 * {@link PhotoPage}, and while it is zoomed the swipe holds, so a drag pans
 * the photo rather than paging, as Apple Photos does.
 */

/** What the pager itself reads of its state: which photo, and the two moves. */
export interface PhotoPagerControl {
  index: number | null;
  close: () => void;
  show: (index: number) => void;
}

/** Which photo the pager shows, or none while it is closed. */
export interface PhotoPagerState extends PhotoPagerControl {
  /**
   * Opens on photo `index`. Pass the press event, and a screen reader's focus
   * goes back to the control it landed on when the pager closes, as a
   * dismissed `Modal` did.
   */
  open: (index: number, from?: { currentTarget?: unknown }) => void;
}

/** What a page hands the photo it draws. */
export interface PhotoPage {
  /**
   * Says whether the photo is zoomed in. While it is, the swipe holds, so a
   * one-finger drag pans the photo instead of turning the page.
   */
  setZoomed: (zoomed: boolean) => void;
}

/**
 * What a pager's host holds while it is up, wherever its index lives (chat's
 * viewer keeps an image id, not an index): Android's back closes it rather
 * than leaving the screen, the iOS edge swipe holds, so a swipe to the next
 * photo can't pop the screen under it, and a screen reader's focus goes back
 * to `opener` on close. They live in the host because the pager itself draws
 * in the overlay layer, outside the screen's navigator.
 */
export function usePhotoPagerHolds(
  isOpen: boolean,
  close: () => void,
  opener: FocusReturn | null,
): void {
  useBackToClose(isOpen, close, "layer");
  useHoldSwipeBack(isOpen);
  useReturnFocusOnClose(opener, isOpen);
}

/**
 * The pager's state, for whatever hosts it, with {@link usePhotoPagerHolds}
 * while it is up.
 *
 * `count` is how many photos there are now. A photo removed while it showed
 * (another officer's edit) leaves the pager on the one now in its place, and
 * removing the last closes it, for good. That lives here, not in the pager's body:
 * with no photos the pager draws nothing, so an effect inside it would never
 * run, and the index left set would hold the screen hidden from a screen
 * reader, Android's back and the iOS swipe.
 */
export function usePhotoPager(count: number): PhotoPagerState {
  const [index, setIndex] = useState<number | null>(null);
  const [opener, setOpener] = useState<FocusReturn | null>(null);
  const open = useCallback((at: number, from?: { currentTarget?: unknown }) => {
    Keyboard.dismiss();
    setOpener(focusReturnOf(from));
    setIndex(at);
  }, []);
  const close = useCallback(() => setIndex(null), []);
  const show = useCallback(
    (at: number) => setIndex((current) => (current === null ? null : at)),
    [],
  );
  // Adjusted in render, React's pattern for state that follows a prop: the
  // last photo gone closes the pager for good (a photo added later doesn't
  // reopen it), and one past the end moves onto the last, kept, so a photo
  // added after doesn't move the count off the page the list is showing.
  if (index !== null && count === 0) setIndex(null);
  else if (index !== null && index > count - 1) setIndex(count - 1);
  const at = index === null || count === 0 ? null : Math.min(index, count - 1);
  usePhotoPagerHolds(at !== null, close, opener);
  return { index: at, open, close, show };
}

interface PhotoPagerProps<T> {
  photos: readonly T[];
  pager: PhotoPagerControl;
  /** One photo, filling its page, letterboxed (`contain`). */
  renderPhoto: (photo: T, page: PhotoPage) => ReactNode;
  /** What the photos are, read before each page's "photo 2 of 4". */
  label?: string;
  /** Read after each page's name: what a gesture on the photo does. */
  hint?: string;
  /** Controls for the photo showing, before the close (chat's share). */
  actions?: (photo: T) => ReactNode;
  /** A line under the photos about the one showing (a share that failed). */
  note?: (photo: T) => ReactNode;
}

/**
 * The pager itself, drawn while `pager.index` is set. Bare and full size on
 * an opaque black ground, with white controls (rulebook § 2: "the image
 * viewer is bare and full size"), no title or filename: what the photos are
 * (`label`, "Proof") is read to a screen reader on each page.
 *
 * Drawn in the app's overlay layer (`InOverlayLayer`), never a `Modal`, as
 * every overlay is (`spec/ui/mobile/patterns.md` § Overlays): it covers the
 * whole window, tab bar, floating "+" and open sheets included, and stays
 * under the update gate. Its ground is opaque, not a scrim, so no title,
 * grid, thread or back label reads through around a letterboxed photo.
 *
 * What the layer draws sits under the app-wide providers only, so
 * `renderPhoto`, `actions` and `note` may use data hooks (`@repo/hooks`)
 * but not a screen's own context.
 */
export function PhotoPager<T extends { id: string }>(
  props: PhotoPagerProps<T>,
) {
  const { photos, pager } = props;
  if (pager.index === null || photos.length === 0) return null;
  return (
    <InOverlayLayer onError={pager.close}>
      <PagerBody {...props} start={pager.index} />
    </InOverlayLayer>
  );
}

function PagerBody<T extends { id: string }>({
  photos,
  pager,
  start,
  renderPhoto,
  label,
  hint,
  actions,
  note,
}: PhotoPagerProps<T> & { start: number }) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const { width } = useWindowDimensions();
  // The pager's own height, measured: a page's photo can't size itself off a
  // horizontal list's content, which has no height until something gives it
  // one (`height: "100%"` there drew every photo 0 tall).
  const [pageHeight, setPageHeight] = useState(0);
  const total = photos.length;
  const at = Math.min(pager.index ?? start, total - 1);
  // Opening hides the photo that had a screen reader's focus, which clears
  // that focus rather than moving it, so put it on the close.
  const closeRef = useRef<FocusTarget>(null);
  useFocusOnOpen(closeRef, true);
  // A zoomed page holds the swipe: the one that would leave it is held until
  // it fits again. Held by the photo's id, so another page coming or going
  // can't release it, and a zoomed photo removed under it lets it go.
  const [zoomedId, setZoomedId] = useState<string | null>(null);
  const idsKey = photos.map((photo) => photo.id).join("\n");
  const pages = useMemo(() => {
    const byId = new Map<string, PhotoPage>();
    for (const id of idsKey.split("\n")) {
      byId.set(id, {
        setZoomed: (zoomed) =>
          setZoomedId((current) =>
            zoomed ? id : current === id ? null : current,
          ),
      });
    }
    return byId;
  }, [idsKey]);
  const held =
    zoomedId !== null && photos.some((photo) => photo.id === zoomedId);
  const showing = photos[at]!;

  const { close, show } = pager;

  // The list scrolls itself only on a swipe. When the page to show moves
  // otherwise (chat keeps an image's id, and a refetch that drops or
  // reorders an earlier image moves its index), bring the list to it, so
  // the count, the actions and the note are about the photo on screen.
  const list = useRef<FlatList<T>>(null);
  const listAt = useRef(at);
  useEffect(() => {
    if (listAt.current === at) return;
    listAt.current = at;
    list.current?.scrollToIndex({ index: at, animated: false });
  }, [at]);

  return (
    <View accessibilityViewIsModal style={styles.fill}>
      <SafeAreaView
        style={styles.safe}
        edges={["top", "left", "right", "bottom"]}
      >
        <View style={styles.head}>
          <Text accessibilityLiveRegion="polite" style={styles.counter}>
            {total > 1 ? `${at + 1} of ${total}` : ""}
          </Text>
          <View style={styles.controls}>
            {actions?.(showing)}
            <PhotoPagerButton
              ref={closeRef}
              label="Close photo"
              onPress={close}
            >
              <CloseGlyph
                color={VIEWER_CONTROL_COLOR}
                size={VIEWER_GLYPH_SIZE}
              />
            </PhotoPagerButton>
          </View>
        </View>
        <FlatList
          ref={list}
          data={photos as T[]}
          keyExtractor={(photo: T) => photo.id}
          style={styles.pager}
          onLayout={(event: { nativeEvent: { layout: { height: number } } }) =>
            setPageHeight(event.nativeEvent.layout.height)
          }
          horizontal
          pagingEnabled
          scrollEnabled={!held}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={Math.min(start, total - 1)}
          getItemLayout={(_data: unknown, i: number) => ({
            length: width,
            offset: width * i,
            index: i,
          })}
          onMomentumScrollEnd={(event: {
            nativeEvent: { contentOffset: { x: number } };
          }) => {
            const landed = Math.round(
              event.nativeEvent.contentOffset.x / (width || 1),
            );
            listAt.current = landed;
            show(landed);
          }}
          renderItem={({ item, index }: { item: T; index: number }) => (
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={
                label
                  ? `${label}, photo ${index + 1} of ${total}`
                  : `Photo ${index + 1} of ${total}`
              }
              accessibilityHint={hint}
              style={{ width, height: pageHeight }}
            >
              {renderPhoto(item, pages.get(item.id)!)}
            </View>
          )}
        />
        {note?.(showing)}
      </SafeAreaView>
    </View>
  );
}

/**
 * One of the pager's corner controls: an icon at the touch minimum, white on
 * its black ground. The close is one; a host's `actions` (chat's share) use
 * it too, so the corner's buttons share a size, slop and press.
 */
export function PhotoPagerButton({
  label,
  onPress,
  busy = false,
  ref,
  children,
}: {
  label: string;
  onPress: () => void;
  /** Working: disabled, and said so to a screen reader. */
  busy?: boolean;
  ref?: Ref<FocusTarget>;
  children: ReactNode;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  return (
    <Pressable
      ref={ref as never}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={busy ? { busy: true, disabled: true } : undefined}
      disabled={busy || undefined}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.control, pressed ? styles.pressed : null]}
    >
      {children}
    </Pressable>
  );
}

/**
 * A page's photo while it loads, or once it can't: a spinner, then
 * "Couldn't load this photo.", on the pager's ground, so a page is never just
 * black. Every pager's photo draws it, so they share the words.
 */
export function PhotoPagerStatus({
  failed,
  style,
}: {
  failed: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  return (
    <View style={[styles.status, style]}>
      {failed ? (
        <Text accessibilityLiveRegion="polite" style={styles.statusText}>
          {PHOTO_LOAD_FAILED}
        </Text>
      ) : (
        <ActivityIndicator color={VIEWER_COUNTER_COLOR} />
      )}
    </View>
  );
}

/** The pager's ground: black in both themes. */
export const PAGER_GROUND = "#000000";

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    fill: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      // Opaque: what's behind is a grid of photos, a task's record or a
      // thread, which a scrim lets read through.
      backgroundColor: PAGER_GROUND,
    },
    safe: { flex: 1 },
    head: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingLeft: tokens.spacing.lg,
      paddingRight: tokens.spacing.sm,
      paddingVertical: tokens.spacing.xs,
    },
    counter: {
      ...typeRole(tokens.typography.role.caption),
      color: VIEWER_COUNTER_COLOR,
      fontVariant: ["tabular-nums"],
    },
    control: {
      width: tokens.touch.minimum,
      height: tokens.touch.minimum,
      alignItems: "center",
      justifyContent: "center",
    },
    controls: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.xs,
    },
    pressed: { opacity: 0.6 },
    pager: { flex: 1 },
    status: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    statusText: {
      ...typeRole(tokens.typography.role.caption),
      color: VIEWER_COUNTER_COLOR,
    },
  });
}
