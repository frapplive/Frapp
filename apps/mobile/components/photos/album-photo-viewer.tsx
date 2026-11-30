import { useCallback, useRef, useState } from "react";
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
import type { AlbumPhoto } from "@repo/hooks";
import type { SignetTokens } from "@repo/theme/signet";
import { CloseGlyph } from "@/components/control-glyphs";
import {
  VIEWER_CONTROL_COLOR,
  VIEWER_COUNTER_COLOR,
  VIEWER_GLYPH_SIZE,
} from "@/components/chat/viewer-glyphs";
import { InOverlayLayer } from "@/components/overlay-layer";
import { AlbumImage } from "@/components/photos/album-image";
import { useHoldSwipeBack } from "@/lib/back-target";
import {
  useBackToClose,
  useFocusOnOpen,
  type FocusTarget,
} from "@/lib/overlay";
import { typeRole, useFrappTheme } from "@/lib/theme";

/** Which photo the viewer shows, or none while it is closed. */
export interface AlbumViewerState {
  index: number | null;
  open: (index: number) => void;
  close: () => void;
  show: (index: number) => void;
}

/**
 * The album viewer's state, for the screen that hosts it. While it is up,
 * Android's back closes it rather than leaving the album, and the iOS edge
 * swipe holds, so a swipe to the next photo can't pop the screen under it,
 * as chat's viewer holds it (`components/chat/image-viewer.tsx`).
 *
 * `count` is the album's photos now. A photo removed while it showed
 * (another officer's edit) leaves the viewer on the one now in its place, and
 * removing the last closes it. That lives here, not in the viewer's body:
 * with no photos the viewer draws nothing, so an effect inside it would never
 * run, and the index left set would hold the screen hidden from a screen
 * reader, Android's back and the iOS swipe.
 */
export function useAlbumViewer(count: number): AlbumViewerState {
  const [index, setIndex] = useState<number | null>(null);
  const open = useCallback((at: number) => {
    Keyboard.dismiss();
    setIndex(at);
  }, []);
  const close = useCallback(() => setIndex(null), []);
  const show = useCallback(
    (at: number) => setIndex((current) => (current === null ? null : at)),
    [],
  );
  // Adjusted in render, React's pattern for state that follows a prop: the
  // last photo gone closes the viewer for good (a photo added later doesn't
  // reopen it), and one past the end shows the last.
  if (index !== null && count === 0) setIndex(null);
  const at = index === null || count === 0 ? null : Math.min(index, count - 1);
  useBackToClose(at !== null, close, "layer");
  useHoldSwipeBack(at !== null);
  return { index: at, open, close, show };
}

/**
 * An album's photos full screen (#6263, `spec/behavior/photos.md` § Screens:
 * "a photo opens full screen and swipes to the next"): one photo a page,
 * swiped sideways between, as Google Photos and Apple Photos page through an
 * album, with "2 of 14" and a close. Bare and full size, on chat's black
 * backdrop with chat's white controls (rulebook § 2: "the image viewer is
 * bare and full size"), no title or filename.
 *
 * Drawn in the app's overlay layer (`InOverlayLayer`), not a `Modal`, as
 * every overlay is (`spec/ui/mobile/patterns.md` § Overlays): it has to cover
 * the whole window, and from the album screen's own tree the floating "+"
 * (lifted by `zIndex`) and the pinned back row drew over it. Its ground is
 * opaque black, not chat's 92% scrim, so no title, grid or back label reads
 * through around a letterboxed photo. It draws the original over the smaller
 * copy the grid already holds, so it opens on the photo, not a blank.
 */
export function AlbumPhotoViewer({
  photos,
  viewer,
}: {
  photos: readonly AlbumPhoto[];
  viewer: AlbumViewerState;
}) {
  if (viewer.index === null || photos.length === 0) return null;
  return (
    <InOverlayLayer onError={viewer.close}>
      <ViewerBody photos={photos} viewer={viewer} start={viewer.index} />
    </InOverlayLayer>
  );
}

function ViewerBody({
  photos,
  viewer,
  start,
}: {
  photos: readonly AlbumPhoto[];
  viewer: AlbumViewerState;
  start: number;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const { width } = useWindowDimensions();
  // The pager's own height, measured: a horizontal list's page can't size
  // itself off its content (`TaskPhotoViewer`, `task-photos.tsx`).
  const [pageHeight, setPageHeight] = useState(0);
  const total = photos.length;
  const at = Math.min(viewer.index ?? start, total - 1);
  // Opening hides the photo that had a screen reader's focus, which clears
  // that focus rather than moving it, so put it on the close.
  const closeRef = useRef<FocusTarget>(null);
  useFocusOnOpen(closeRef, true);

  const { close, show } = viewer;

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
          data={photos as AlbumPhoto[]}
          keyExtractor={(photo: AlbumPhoto) => photo.id}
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
          renderItem={({
            item,
            index,
          }: {
            item: AlbumPhoto;
            index: number;
          }) => (
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Photo ${index + 1} of ${total}`}
              style={{ width, height: pageHeight }}
            >
              <AlbumImage
                image={item}
                cacheKey={item.id}
                contentFit="contain"
                full
                style={styles.photo}
              />
            </View>
          )}
        />
      </SafeAreaView>
    </View>
  );
}

/** The viewer's ground: black in both themes, as chat's viewer is. */
const VIEWER_GROUND = "#000000";

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    fill: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      // Opaque, unlike chat's `VIEWER_BACKDROP`: the album behind is a grid
      // of photos and a title, which a 92% scrim lets read through.
      backgroundColor: VIEWER_GROUND,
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
    // The photo's own ground is the backdrop: no card step behind a letterbox.
    photo: { width: "100%", height: "100%", backgroundColor: "transparent" },
  });
}
