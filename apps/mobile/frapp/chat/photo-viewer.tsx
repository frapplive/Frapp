import { useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatDayTime } from "@repo/formatting";
import type { MessageAttachment } from "@repo/hooks";
import {
  CONTROL_WORDS,
  MESSAGE_WORDS,
  PHOTO_LOAD_FAILED,
} from "@repo/validation";
import { chatPhotoCacheKey } from "@/lib/chat/photo-cache";
import { PhotoImage } from "@/lib/photo-image";
import { color, size, space, text } from "../theme";
import { Layer } from "../ui/layer";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";

const CLOSE_REACH = touchReach(size.icon, { width: size.icon });

const STEP_ACTIONS = [
  { name: "previous", label: MESSAGE_WORDS.previousPhoto },
  { name: "next", label: MESSAGE_WORDS.nextPhoto },
];

/**
 * A message's photos full screen on the phone (#7570), web's `PhotoViewer`
 * (R15Messages) at its smallest: who sent them and when, "2 of 3", and a
 * close, over the photo at its own shape. A swipe pages between the
 * message's photos; a screen reader steps with the photo's previous and
 * next actions. Android's back closes it.
 *
 * It draws the links the row already read, so opening it mints none: the
 * original, with the preview the row drew under it while the original
 * loads. A photo that can't load says so in the words every phone photo
 * viewer uses. Save to Photos is #6770's.
 */
export function PhotoViewer({
  photos,
  openId,
  onShow,
  onClose,
  sender,
  sentAt,
}: {
  photos: readonly MessageAttachment[];
  /** The photo shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
  sender: string;
  sentAt: string;
}) {
  const index = openId ? photos.findIndex((photo) => photo.id === openId) : -1;
  if (index === -1) return null;
  return (
    <Layer onBack={onClose}>
      <Pages
        photos={photos}
        index={index}
        onShow={onShow}
        onClose={onClose}
        sender={sender}
        sentAt={sentAt}
      />
    </Layer>
  );
}

function Pages({
  photos,
  index,
  onShow,
  onClose,
  sender,
  sentAt,
}: {
  photos: readonly MessageAttachment[];
  index: number;
  onShow: (id: string) => void;
  onClose: () => void;
  sender: string;
  sentAt: string;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pager = useRef<ScrollView>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const total = photos.length;
  const photo = photos[index]!;
  // A step from a screen reader's action scrolls the pager there; a swipe
  // already sits there, and scrolling to where it is moves nothing.
  useEffect(() => {
    pager.current?.scrollTo({ x: index * width, animated: false });
  }, [index, width]);

  function step(delta: -1 | 1) {
    const next = photos[index + delta];
    if (next) onShow(next.id);
  }

  function onSettled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const place = Math.round(event.nativeEvent.contentOffset.x / width);
    const landed = photos[place];
    if (landed && place !== index) onShow(landed.id);
  }

  return (
    <View
      testID="photo-viewer"
      style={styles.viewer}
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
    >
      <View style={[styles.top, { paddingTop: insets.top + space[2] }]}>
        <View style={styles.who}>
          <Text numberOfLines={1} style={styles.sender}>
            {sender}
          </Text>
          <Text numberOfLines={1} style={styles.when}>
            {formatDayTime(sentAt) ?? ""}
          </Text>
        </View>
        {total > 1 ? (
          <Text style={styles.place}>
            {MESSAGE_WORDS.photoPlace(index + 1, total)}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={CONTROL_WORDS.close}
          hitSlop={CLOSE_REACH}
          onPress={onClose}
        >
          <Symbol name="close" />
        </Pressable>
      </View>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: index * width, y: 0 }}
        onMomentumScrollEnd={onSettled}
        style={styles.pager}
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          total > 1
            ? `${photo.filename}, ${MESSAGE_WORDS.showPhoto(index + 1, total)}`
            : photo.filename
        }
        accessibilityActions={total > 1 ? STEP_ACTIONS : undefined}
        onAccessibilityAction={(event: AccessibilityActionEvent) => {
          if (event.nativeEvent.actionName === "previous") step(-1);
          if (event.nativeEvent.actionName === "next") step(1);
        }}
      >
        {photos.map((page) => (
          <View
            key={page.id}
            style={[styles.page, { width, paddingBottom: insets.bottom }]}
          >
            {failed.has(page.id) ? (
              <Text style={styles.failed}>{PHOTO_LOAD_FAILED}</Text>
            ) : (
              <PhotoImage
                source={{
                  uri: page.download_url,
                  cacheKey: chatPhotoCacheKey(page.id, "original"),
                }}
                placeholderSource={
                  page.preview_url
                    ? {
                        uri: page.preview_url,
                        cacheKey: chatPhotoCacheKey(page.id, "preview"),
                      }
                    : null
                }
                placeholderContentFit="contain"
                contentFit="contain"
                recyclingKey={page.id}
                style={styles.picture}
                onFailed={() =>
                  setFailed((before) => new Set(before).add(page.id))
                }
              />
            )}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: color.ground },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  who: { flex: 1, minWidth: 0 },
  sender: { ...text("body", "semibold"), color: color.text },
  when: { ...text("meta"), color: color.textMuted },
  place: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  pager: { flex: 1 },
  page: { flex: 1, padding: space[2] },
  picture: { flex: 1 },
  failed: {
    ...text("body"),
    color: color.textMuted,
    textAlign: "center",
    marginTop: "auto",
    marginBottom: "auto",
  },
});
