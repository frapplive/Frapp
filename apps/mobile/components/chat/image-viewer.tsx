import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Keyboard,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { Image } from "expo-image";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { isViewableImage } from "@repo/chat-core/attachments";
import { useMessageAttachments } from "@repo/hooks";
import { SignetTokens } from "@repo/theme/signet";
import { typeRole, useFrappTheme } from "@/lib/theme";
import {
  UNZOOMED,
  fittedSize,
  settle,
  toggleZoom,
  zoomAbout,
  type Size,
  type ZoomState,
} from "@/lib/chat/image-zoom";
import { shareAttachment } from "@/lib/chat/share-attachment";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import { ShareGlyph } from "@/components/control-glyphs";
import { SavePhotoButton, SavePhotoNote } from "@/components/photo-save";
import { useSavePhotos } from "@/lib/use-save-photos";
import {
  PhotoPager,
  PhotoPagerButton,
  PhotoPagerStatus,
  usePhotoPagerHolds,
  type PhotoPage,
  type PhotoPagerControl,
} from "@/components/photo-pager";
import { VIEWER_CONTROL_COLOR, VIEWER_GLYPH_SIZE } from "./viewer-glyphs";

/**
 * The chat thread's image viewer (#2874): tapping an image in a message opens
 * the message's images in the shared photo pager (`components/photo-pager.tsx`,
 * the one albums and tasks open in), swiped sideways between, each with pinch,
 * pan and double-tap to zoom, and Save (to the camera roll, `lib/save-photos.ts`)
 * and Share beside the close. Web's
 * counterpart is `apps/web/components/chat/image-viewer.tsx`.
 *
 * It draws the attachment's signed URL in an `Image`, which never runs a
 * response as a document, so it keeps the trust rule the forced download
 * exists for (`spec/behavior/chat/README.md` § File and image uploads).
 *
 * The pager draws in the app's overlay layer, never a `Modal`
 * (`spec/ui/mobile/patterns.md` § Overlays). The thread screen owns the state
 * through {@link useImageViewer}, draws {@link ImageViewer}, and hides the
 * thread from accessibility while it is open. The rows under it reach it
 * through {@link ImageViewerContext} rather than a prop threaded through the
 * row and its body.
 */
export interface ViewerImage {
  id: string;
  filename: string;
  contentType: string | null;
  url: string;
  /**
   * The timeline's preview copy, already on disk from the thread, drawn
   * while the original loads so the viewer opens on the photo, not a blank.
   */
  previewUrl: string | null;
}

/** The fields of an attachment row the viewer reads. */
interface AttachmentRow {
  id: string;
  filename: string;
  content_type: string | null;
  download_url: string;
  preview_url?: string | null;
}

/** A message's images, in order: the attachments `isViewableImage` accepts. */
export function viewerImages(
  attachments: readonly AttachmentRow[],
): ViewerImage[] {
  return attachments
    .filter((attachment) => isViewableImage(attachment.content_type))
    .map((attachment) => ({
      id: attachment.id,
      filename: attachment.filename,
      contentType: attachment.content_type,
      url: attachment.download_url,
      previewUrl: attachment.preview_url ?? null,
    }));
}

/** Which message's images the viewer shows, and which one. */
interface ViewerTarget {
  channelId: string;
  messageId: string;
  imageId: string;
}

interface OpenTarget extends ViewerTarget {
  /** Counts opens, so each one starts with fresh share state. */
  session: number;
}

export interface ImageViewerState {
  target: OpenTarget | null;
  open: (target: ViewerTarget) => void;
  close: () => void;
  show: (imageId: string) => void;
}

/**
 * Opens the viewer on one of a message's images. Null outside a screen that
 * hosts a viewer, where an image opens in the browser like any other file.
 */
export const ImageViewerContext = createContext<
  ImageViewerState["open"] | null
>(null);

export function useOpenImageViewer(): ImageViewerState["open"] | null {
  return useContext(ImageViewerContext);
}

/**
 * The viewer's state, for the screen that hosts it.
 *
 * It holds ids, not the images: the viewer reads them through the same
 * attachments query the row does, so a refetch (the app coming back to the
 * foreground) hands it fresh signed URLs, which last an hour. The host closes
 * it when the message stops being shown (`chat-thread.tsx`).
 */
export function useImageViewer(): ImageViewerState {
  const [target, setTarget] = useState<OpenTarget | null>(null);
  const sessions = useRef(0);

  const open = useCallback((next: ViewerTarget) => {
    // The composer's keyboard would otherwise sit over the bottom of the image.
    Keyboard.dismiss();
    sessions.current += 1;
    setTarget({ ...next, session: sessions.current });
  }, []);
  const close = useCallback(() => setTarget(null), []);
  const show = useCallback(
    (imageId: string) =>
      setTarget((current) => (current ? { ...current, imageId } : current)),
    [],
  );

  // The pager's holds: Android's back closes it rather than popping the
  // thread, and the iOS edge swipe holds, so a swipe to the next image can't
  // take the thread away.
  usePhotoPagerHolds(target !== null, close, null);

  return { target, open, close, show };
}

export function ImageViewer({ viewer }: { viewer: ImageViewerState }) {
  if (!viewer.target) return null;
  // Keyed by the open, so a close unmounts everything an open started (a
  // share in flight, a failure message) and the next open starts clean.
  return (
    <ChatPhotoPager
      key={viewer.target.session}
      target={viewer.target}
      viewer={viewer}
    />
  );
}

const ZOOM_HINT = "Pinch or double-tap to zoom";

function ChatPhotoPager({
  target,
  viewer,
}: {
  target: OpenTarget;
  viewer: ImageViewerState;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const [isSharing, setIsSharing] = useState(false);
  // Which image a share failed on: the message is about that image, so
  // paging to another one clears it without an effect to reset it.
  const [failedId, setFailedId] = useState<string | null>(null);
  const saver = useSavePhotos();

  // The row that opened the viewer already holds this query, so opening sends
  // no request (`refetchOnMount: false`: a refetch mints new signed URLs and
  // would reload the image under a pinch). It still refetches when the app
  // comes back to the foreground once stale, which is what keeps its
  // hour-long signed URLs current.
  const query = useMessageAttachments(
    target.channelId,
    target.messageId,
    true,
    { refetchOnMount: false },
  );
  const images = query.data ? viewerImages(query.data) : [];
  const index = images.findIndex(
    (candidate) => candidate.id === target.imageId,
  );

  // What a share in flight checks before it presents its sheet: the member
  // may have closed the viewer, or paged to another image, while the
  // download ran, and a sheet appearing then would be about nothing they are
  // looking at.
  const showing = useRef<string | null>(target.imageId);
  useEffect(() => {
    showing.current = target.imageId;
  }, [target.imageId]);
  useEffect(
    () => () => {
      showing.current = null;
    },
    [],
  );

  // A refetch that no longer lists the image (the attachment was removed)
  // closes the viewer rather than leaving it open on nothing.
  const lost = query.data !== undefined && index === -1;
  const { close } = viewer;
  useEffect(() => {
    if (lost) close();
  }, [lost, close]);

  // The pager pages by index; the viewer keeps the image's id, so a refetch
  // that reorders or drops another image leaves it on the same photo.
  const pager: PhotoPagerControl = {
    index: index === -1 ? null : index,
    close,
    show: (at) => {
      const next = images[at];
      if (next) viewer.show(next.id);
    },
  };

  async function share(picked: ViewerImage) {
    // One at a time: iOS rejects a second share sheet while one is showing.
    if (isSharing) return;
    setFailedId(null);
    setIsSharing(true);
    const shared = await shareAttachment(
      picked,
      () => showing.current === picked.id,
    );
    // Nothing to update once the viewer has closed.
    if (showing.current === null) return;
    setIsSharing(false);
    if (!shared) setFailedId(picked.id);
  }

  return (
    <PhotoPager
      photos={images}
      pager={pager}
      hint={ZOOM_HINT}
      renderPhoto={(image, page) => <ZoomableImage image={image} page={page} />}
      // Icons only, beside the close: the image is the content, and nothing
      // around it should compete with it (Paul, 2026-11-05).
      actions={(image) => (
        <>
          {saver.available ? (
            <SavePhotoButton
              saving={saver.stateFor(image.id)?.status === "saving"}
              onPress={() => {
                // The line under the photo is about this tap now.
                setFailedId(null);
                void saver.save(image.id, [image]);
              }}
            />
          ) : null}
          <PhotoPagerButton
            label="Share photo"
            busy={isSharing}
            onPress={() => void share(image)}
          >
            {isSharing ? (
              <ActivityIndicator size="small" color={VIEWER_CONTROL_COLOR} />
            ) : (
              <ShareGlyph
                color={VIEWER_CONTROL_COLOR}
                size={VIEWER_GLYPH_SIZE}
              />
            )}
          </PhotoPagerButton>
        </>
      )}
      note={(image) =>
        failedId === image.id ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            Couldn&apos;t share that photo. Try again.
          </Text>
        ) : (
          <SavePhotoNote state={saver.stateFor(image.id)} />
        )
      }
    />
  );
}

/**
 * How far one finger travels on a zoomed photo before it pans: under it, the
 * touch is still a tap, so a double-tap's jitter fits the photo rather than
 * nudging it. The platform's own touch slop, which the pan had before it
 * activated by hand.
 */
const PAN_SLOP = 10;

/**
 * The image, with pinch and two-finger pan to zoom about the fingers, a
 * one-finger pan once zoomed, and a double-tap to zoom in or fit. The
 * arithmetic is `lib/chat/image-zoom.ts`; this only feeds it gestures and
 * animates the settle. It tells its page whether it is zoomed, so the pager
 * holds the swipe while a drag should pan the photo instead.
 *
 * The original draws over the thread's preview copy. If the original can't
 * load, the preview (already on disk) stays as the photo; with neither, the
 * page says so in the pager's words. A failure is remembered by URL, so the
 * fresh signed URL a refetch hands back is tried again.
 */
function ZoomableImage({
  image,
  page,
}: {
  image: ViewerImage;
  page: PhotoPage;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const duration = tokens.motion.duration.standard;
  const { setZoomed } = page;
  const [failedUris, setFailedUris] = useState<readonly string[]>([]);
  const originalFailed = failedUris.includes(image.url);
  const preview =
    image.previewUrl && !failedUris.includes(image.previewUrl)
      ? image.previewUrl
      : null;
  const drawn = !originalFailed
    ? { uri: image.url, kind: "original" as const }
    : preview
      ? { uri: preview, kind: "preview" as const }
      : null;

  const scale = useSharedValue(UNZOOMED.scale);
  const x = useSharedValue(UNZOOMED.x);
  const y = useSharedValue(UNZOOMED.y);
  const stageWidth = useSharedValue(0);
  const stageHeight = useSharedValue(0);
  // The image's own size, once it has loaded, for the fitted size the pan is
  // bounded by.
  const naturalWidth = useSharedValue(0);
  const naturalHeight = useSharedValue(0);
  // Where one finger came down, and whether the pan is running, for its
  // activation by hand.
  const touchX = useSharedValue(0);
  const touchY = useSharedValue(0);
  const panning = useSharedValue(false);

  // Nothing left to draw: the gestures go with the photo, so nothing could
  // fit it again. Let the swipe go, and start fitted if a fresh URL loads.
  const gone = drawn === null;
  useEffect(() => {
    if (!gone) return;
    scale.set(UNZOOMED.scale);
    x.set(UNZOOMED.x);
    y.set(UNZOOMED.y);
    setZoomed(false);
  }, [gone, scale, x, y, setZoomed]);

  const gesture = useMemo(() => {
    function apply(next: ZoomState, animate: boolean) {
      "worklet";
      if (animate) {
        scale.set(withTiming(next.scale, { duration }));
        x.set(withTiming(next.x, { duration }));
        y.set(withTiming(next.y, { duration }));
      } else {
        scale.set(next.scale);
        x.set(next.x);
        y.set(next.y);
      }
    }
    function current(): ZoomState {
      "worklet";
      return { scale: scale.get(), x: x.get(), y: y.get() };
    }
    function stage(): Size {
      "worklet";
      return { width: stageWidth.get(), height: stageHeight.get() };
    }
    function content(): Size {
      "worklet";
      return fittedSize(
        { width: naturalWidth.get(), height: naturalHeight.get() },
        stage(),
      );
    }
    /** Animates to `next` and tells the page whether it rests zoomed. */
    function land(next: ZoomState) {
      "worklet";
      apply(next, true);
      runOnJS(setZoomed)(next.scale > 1);
    }
    function rest() {
      "worklet";
      land(settle(current(), stage(), content()));
    }

    // Focal points arrive in the stage's coordinates, which start at its top
    // left; the arithmetic wants them relative to its centre. A pinch holds
    // the swipe from its start, so two fingers zoom rather than page.
    const pinch = Gesture.Pinch()
      .onStart(() => {
        runOnJS(setZoomed)(true);
      })
      .onChange((event) => {
        apply(
          zoomAbout(
            current(),
            event.scaleChange,
            event.focalX - stageWidth.get() / 2,
            event.focalY - stageHeight.get() / 2,
          ),
          false,
        );
      })
      .onEnd(rest);

    // Activated by hand, so a fitted photo's one-finger drag stays the
    // pager's swipe: two fingers pan with the pinch from the start, one
    // finger pans only a zoomed photo and only past the slop (a double-tap's
    // jitter stays a tap), and one finger past the slop on a fitted photo
    // gives way to the swipe. Once running, it is left alone.
    const pan = Gesture.Pan()
      .averageTouches(true)
      .manualActivation(true)
      .onTouchesDown((event) => {
        const touch = event.allTouches[0];
        if (event.numberOfTouches !== 1 || !touch) return;
        touchX.set(touch.absoluteX);
        touchY.set(touch.absoluteY);
      })
      .onTouchesMove((event, manager) => {
        if (panning.get()) return;
        if (event.numberOfTouches >= 2) {
          manager.activate();
          return;
        }
        const touch = event.allTouches[0];
        if (!touch) return;
        const moved = Math.hypot(
          touch.absoluteX - touchX.get(),
          touch.absoluteY - touchY.get(),
        );
        if (moved < PAN_SLOP) return;
        if (scale.get() > 1) manager.activate();
        else manager.fail();
      })
      .onStart(() => {
        panning.set(true);
      })
      .onChange((event) => {
        if (scale.get() <= 1) return;
        x.set(x.get() + event.changeX);
        y.set(y.get() + event.changeY);
      })
      .onEnd(rest)
      .onFinalize(() => {
        panning.set(false);
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd((event, success) => {
        if (!success) return;
        land(
          toggleZoom(
            current(),
            event.x - stageWidth.get() / 2,
            event.y - stageHeight.get() / 2,
            stage(),
            content(),
          ),
        );
      });

    return Gesture.Race(doubleTap, Gesture.Simultaneous(pinch, pan));
  }, [
    duration,
    setZoomed,
    scale,
    x,
    y,
    stageWidth,
    stageHeight,
    naturalWidth,
    naturalHeight,
    touchX,
    touchY,
    panning,
  ]);

  const zoomStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: y.get() },
      { scale: scale.get() },
    ],
  }));

  if (!drawn) return <PhotoPagerStatus failed />;

  return (
    <GestureDetector gesture={gesture}>
      <View
        collapsable={false}
        style={styles.stage}
        onLayout={(event) => {
          stageWidth.set(event.nativeEvent.layout.width);
          stageHeight.set(event.nativeEvent.layout.height);
        }}
      >
        <Animated.View style={[styles.image, zoomStyle]}>
          <Image
            // Keyed by file, not by the signed URL, so a photo opened before
            // opens from disk (`photo-cache.ts`).
            source={{
              uri: drawn.uri,
              cacheKey: chatPhotoCacheKey(image.id, drawn.kind),
            }}
            placeholder={
              drawn.kind === "original" && preview
                ? {
                    uri: preview,
                    cacheKey: chatPhotoCacheKey(image.id, "preview"),
                  }
                : null
            }
            placeholderContentFit="contain"
            contentFit="contain"
            cachePolicy="disk"
            accessibilityIgnoresInvertColors
            onLoad={(event) => {
              naturalWidth.set(event.source.width);
              naturalHeight.set(event.source.height);
            }}
            onError={() =>
              setFailedUris((uris) =>
                uris.includes(drawn.uri) ? uris : [...uris, drawn.uri],
              )
            }
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    stage: {
      flex: 1,
      // A zoomed image overhangs its page; the pager's bar above and the
      // next page beside must stay clear of it.
      overflow: "hidden",
    },
    image: {
      width: "100%",
      height: "100%",
    },
    error: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructive,
      paddingHorizontal: tokens.spacing.lg,
      paddingVertical: tokens.spacing.xs,
      textAlign: "center",
    },
  });
}
