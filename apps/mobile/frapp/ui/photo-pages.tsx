import { useEffect, useRef, useState, type ReactNode } from "react";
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
import {
  CONTROL_WORDS,
  MESSAGE_WORDS,
  PHOTO_LOAD_FAILED,
} from "@repo/validation";
import { PhotoImage, type PhotoSource } from "@/lib/photo-image";
import { color, size, space, text } from "../theme";
import { Layer } from "./layer";
import { Symbol } from "./symbol";
import { touchReach } from "./touch";

const CLOSE_REACH = touchReach(size.icon, { width: size.icon });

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
 * Photos full screen on the phone: the frame chat's viewer (#7570) and an
 * album's (#7694) both draw. What it is from (`lead`: who sent it and when,
 * an album's title), "2 of 3", the screen's own controls (`actions`: Save)
 * and a close, over the photo at its own shape. A swipe pages; a screen
 * reader steps with the photo's previous and next actions. Android's back
 * closes it. A photo that can't load says so in the words every phone photo
 * viewer uses. `note` is a line under the top bar (how a save went).
 */
export function PhotoPages({
  pages,
  openId,
  onShow,
  onClose,
  lead,
  actions,
  note,
}: {
  pages: readonly PhotoPage[];
  /** The photo shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
  lead: ReactNode;
  actions?: ReactNode;
  note?: ReactNode;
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
        lead={lead}
        actions={actions}
        note={note}
      />
    </Layer>
  );
}

function Pages({
  pages,
  index,
  onShow,
  onClose,
  lead,
  actions,
  note,
}: {
  pages: readonly PhotoPage[];
  index: number;
  onShow: (id: string) => void;
  onClose: () => void;
  lead: ReactNode;
  actions?: ReactNode;
  note?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pager = useRef<ScrollView>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const total = pages.length;
  const page = pages[index]!;
  // A step from a screen reader's action scrolls the pager there; a swipe
  // already sits there, and scrolling to where it is moves nothing.
  useEffect(() => {
    pager.current?.scrollTo({ x: index * width, animated: false });
  }, [index, width]);

  function step(delta: -1 | 1) {
    const next = pages[index + delta];
    if (next) onShow(next.id);
  }

  function onSettled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const place = Math.round(event.nativeEvent.contentOffset.x / width);
    const landed = pages[place];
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
        <View style={styles.lead}>{lead}</View>
        {total > 1 ? (
          <Text style={styles.place}>
            {MESSAGE_WORDS.photoPlace(index + 1, total)}
          </Text>
        ) : null}
        {actions}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={CONTROL_WORDS.close}
          hitSlop={CLOSE_REACH}
          onPress={onClose}
        >
          <Symbol name="close" />
        </Pressable>
      </View>
      {note}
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
            ? `${page.label}, ${MESSAGE_WORDS.showPhoto(index + 1, total)}`
            : page.label
        }
        accessibilityActions={total > 1 ? STEP_ACTIONS : undefined}
        onAccessibilityAction={(event: AccessibilityActionEvent) => {
          if (event.nativeEvent.actionName === "previous") step(-1);
          if (event.nativeEvent.actionName === "next") step(1);
        }}
      >
        {pages.map((one) => (
          <View
            key={one.id}
            style={[styles.page, { width, paddingBottom: insets.bottom }]}
          >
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
                onFailed={() =>
                  setFailed((before) => new Set(before).add(failureKey(one)))
                }
              />
            )}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** The viewer's `lead`: a line in the body face, and a quieter one under it. */
export function PhotoPagesLead({
  title,
  meta,
}: {
  title: string;
  meta?: string | null;
}) {
  return (
    <>
      <Text numberOfLines={1} style={styles.title}>
        {title}
      </Text>
      {meta ? (
        <Text numberOfLines={1} style={styles.meta}>
          {meta}
        </Text>
      ) : null}
    </>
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
  lead: { flex: 1, minWidth: 0 },
  title: { ...text("body", "semibold"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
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
