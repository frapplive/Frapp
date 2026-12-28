import {
  GIF_TABS,
  type GifList,
  useGifPicker,
} from "@repo/hooks/use-gif-picker";
import type { GifResult } from "@repo/hooks/use-gifs";
import { scrollbar, size, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { GifGrid, GifPlaces, gifTileWidth } from "@repo/ui/phone/gif-grid";
import { pressHaptic } from "@repo/ui/phone/haptics";
import { Sheet, SHEET_SIDES, SheetSearch } from "@repo/ui/phone/sheet";
import { errorToast } from "@repo/ui/phone/toast";
import { ViewWord } from "@repo/ui/phone/view-word";
import { GIF_PICKER_WORDS } from "@repo/validation";
import { useEffect, useRef, type ReactNode } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

/** Within this of the list's foot, the next page is asked for. */
const MORE_WITHIN = size.photo;

/**
 * The GIF picker on the phone (#6995, step 4g), web's `gif-picker.tsx` as a
 * sheet at the emoji picker's height (Paul's design review on #6995, notes
 * 108 and 112): a Search | Favorites switch at the top; trending GIFs until
 * the member types, then search; two columns at the GIFs' own heights, with
 * more loaded on scroll and a retry where more didn't load. One tap sends,
 * with no preview and no caption. The phone has no hover, so press and hold
 * stars or unstars a GIF, with a tap you can feel, and the star shows on a
 * starred GIF only. Behavior: `spec/behavior/chat/README.md` § GIFs.
 */
export function GifPicker({
  open,
  onClose,
  provider,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  /** The provider's name, for the field's "Search KLIPY". */
  provider: string;
  onPick: (gif: GifResult) => void;
}) {
  return (
    <Sheet
      scrolls={false}
      open={open}
      onClose={onClose}
      title={GIF_PICKER_WORDS.label}
      height="tall"
    >
      {open ? (
        <GifPanel
          provider={provider}
          onPick={(gif) => {
            onClose();
            onPick(gif);
          }}
        />
      ) : null}
    </Sheet>
  );
}

function GifPanel({
  provider,
  onPick,
}: {
  provider: string;
  onPick: (gif: GifResult) => void;
}) {
  const { tab, setTab, query, setQuery, list, star, ...drawn } = useGifPicker(
    (line) => errorToast({ line }),
  );
  const { shows } = list;
  const width = gifTileWidth(useWindowDimensions().width - SHEET_SIDES);
  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <ViewWord
          views={GIF_TABS}
          value={tab}
          onChange={setTab}
          label={GIF_PICKER_WORDS.label}
        />
        {tab === "search" ? (
          <SheetSearch
            value={query}
            onChange={setQuery}
            placeholder={GIF_PICKER_WORDS.field(provider)}
          />
        ) : null}
      </View>
      <GifScroller key={tab} list={list}>
        {shows.kind === "failed" ? (
          <ErrorCard title={shows.title} onRetry={shows.retry} />
        ) : shows.kind === "loading" ? (
          <GifPlaces />
        ) : shows.kind === "none" ? (
          <EmptyLine line={shows.line} />
        ) : (
          <GifGrid
            gifs={shows.gifs}
            width={width}
            waiting={shows.waiting}
            autoplay={drawn.autoplay}
            isStarred={drawn.isStarred}
            onStar={(gif) => {
              pressHaptic();
              star(gif);
            }}
            onPick={onPick}
          />
        )}
      </GifScroller>
    </View>
  );
}

/**
 * The list's box, filling the sheet under its head, and the next page when
 * its foot comes near. Not after a failed load, which would retry in a
 * loop: the button at the foot retries instead. A new search starts at the
 * top, without drawing the grid again (the last results stay, dimmed).
 */
function GifScroller({
  list: { busy, startsOver, more },
  children,
}: {
  list: GifList;
  children: ReactNode;
}) {
  const view = useRef<ScrollView>(null);
  useEffect(() => {
    view.current?.scrollTo?.({ y: 0, animated: false });
  }, [startsOver]);
  // One ask per page: the scroll fires many times before the page lands.
  const asked = useRef(false);
  const loading = more?.loading ?? false;
  useEffect(() => {
    if (!loading) asked.current = false;
  }, [loading]);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!more || more.failed || more.loading || asked.current) return;
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const fromFoot =
      contentSize.height - contentOffset.y - layoutMeasurement.height;
    if (fromFoot < MORE_WITHIN) {
      asked.current = true;
      more.load();
    }
  };
  return (
    <ScrollView
      ref={view}
      style={styles.scroller}
      contentContainerStyle={styles.scrolled}
      accessibilityState={{ busy }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      indicatorStyle={scrollbar.indicatorOnPhone}
      scrollEventThrottle={100}
      onScroll={onScroll}
    >
      {children}
      {more?.failed ? (
        <View style={styles.more}>
          <Button
            variant="quiet"
            label={GIF_PICKER_WORDS.moreFailed}
            onPress={more.load}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, gap: space[2] },
  head: { gap: space[2] },
  scroller: { flex: 1 },
  scrolled: { paddingBottom: space[3] },
  more: { alignItems: "center", paddingTop: space[2] },
});
