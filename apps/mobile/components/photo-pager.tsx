import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { SignetTokens } from "@repo/theme/signet";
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
 * `spec/behavior/tasks.md` § Photos) both open in it. Chat's viewer
 * (`components/chat/image-viewer.tsx`) is its own: a message's images
 * stepped with chevrons, each one pinch-zoomed, where a sideways swipe pans
 * the zoomed photo rather than paging.
 */

/** Which photo the pager shows, or none while it is closed. */
export interface PhotoPagerState {
  index: number | null;
  /**
   * Opens on photo `index`. Pass the press event, and a screen reader's focus
   * goes back to the control it landed on when the pager closes, as a
   * dismissed `Modal` did.
   */
  open: (index: number, from?: { currentTarget?: unknown }) => void;
  close: () => void;
  show: (index: number) => void;
}

/**
 * The pager's state, for whatever hosts it. While it is up, Android's back
 * closes it rather than leaving the screen, and the iOS edge swipe holds, so
 * a swipe to the next photo can't pop the screen under it, as chat's viewer
 * holds it. Both live here, in the host, because the pager itself draws in
 * the overlay layer, outside the screen's navigator.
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
  useBackToClose(at !== null, close, "layer");
  useHoldSwipeBack(at !== null);
  useReturnFocusOnClose(opener, at !== null);
  return { index: at, open, close, show };
}

/**
 * The pager itself, drawn while `pager.index` is set. Bare and full size on
 * an opaque black ground, with chat's white controls (rulebook § 2: "the
 * image viewer is bare and full size"), no title or filename: what the photos
 * are (`label`, "Proof") is read to a screen reader on each page.
 *
 * Drawn in the app's overlay layer (`InOverlayLayer`), never a `Modal`, as
 * every overlay is (`spec/ui/mobile/patterns.md` § Overlays): it covers the
 * whole window, tab bar, floating "+" and open sheets included, and stays
 * under the update gate. Its ground is opaque, not chat's 92% scrim, so no
 * title, grid or back label reads through around a letterboxed photo.
 *
 * What the layer draws sits under the app-wide providers only, so
 * `renderPhoto` may use data hooks (`@repo/hooks`) but not a screen's own
 * context.
 */
export function PhotoPager<T extends { id: string }>({
  photos,
  pager,
  renderPhoto,
  label,
}: {
  photos: readonly T[];
  pager: PhotoPagerState;
  /** One photo, filling its page, letterboxed (`contain`). */
  renderPhoto: (photo: T) => ReactNode;
  /** What the photos are, read before each page's "photo 2 of 4". */
  label?: string;
}) {
  if (pager.index === null || photos.length === 0) return null;
  return (
    <InOverlayLayer onError={pager.close}>
      <PagerBody
        photos={photos}
        pager={pager}
        start={pager.index}
        renderPhoto={renderPhoto}
        label={label}
      />
    </InOverlayLayer>
  );
}

function PagerBody<T extends { id: string }>({
  photos,
  pager,
  start,
  renderPhoto,
  label,
}: {
  photos: readonly T[];
  pager: PhotoPagerState;
  start: number;
  renderPhoto: (photo: T) => ReactNode;
  label?: string;
}) {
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

  const { close, show } = pager;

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
          <Pressable
            ref={closeRef as never}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            hitSlop={4}
            onPress={close}
            style={({ pressed }) => [
              styles.control,
              pressed ? styles.pressed : null,
            ]}
          >
            <CloseGlyph color={VIEWER_CONTROL_COLOR} size={VIEWER_GLYPH_SIZE} />
          </Pressable>
        </View>
        <FlatList
          data={photos as T[]}
          keyExtractor={(photo: T) => photo.id}
          style={styles.pager}
          onLayout={(event: { nativeEvent: { layout: { height: number } } }) =>
            setPageHeight(event.nativeEvent.layout.height)
          }
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={Math.min(start, total - 1)}
          getItemLayout={(_data: unknown, i: number) => ({
            length: width,
            offset: width * i,
            index: i,
          })}
          onMomentumScrollEnd={(event: {
            nativeEvent: { contentOffset: { x: number } };
          }) =>
            show(Math.round(event.nativeEvent.contentOffset.x / (width || 1)))
          }
          renderItem={({ item, index }: { item: T; index: number }) => (
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={
                label
                  ? `${label}, photo ${index + 1} of ${total}`
                  : `Photo ${index + 1} of ${total}`
              }
              style={{ width, height: pageHeight }}
            >
              {renderPhoto(item)}
            </View>
          )}
        />
      </SafeAreaView>
    </View>
  );
}

/** The pager's ground: black in both themes, as chat's viewer is. */
export const PAGER_GROUND = "#000000";

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    fill: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      // Opaque, unlike chat's `VIEWER_BACKDROP`: what's behind is a grid of
      // photos or a task's record, which a 92% scrim lets read through.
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
    pressed: { opacity: 0.6 },
    pager: { flex: 1 },
  });
}
