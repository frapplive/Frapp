import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "expo-image";
import { gifColumns, gifTileHeight } from "@repo/chat-core/gif-layout";
import {
  useAutoplayGifs,
  useGifFavorites,
  useGifSearch,
  useToggleGifFavorite,
  type GifResult,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { GIF_PICKER_WORDS } from "@repo/validation";
import { pressHaptic } from "@/lib/haptics";
import { color, opacity, radius, scrollbar, size, space } from "../theme";
import { Button } from "../ui/button";
import { SearchField } from "../ui/field";
import { ViewSwitch } from "../ui/segments";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";

type GifTab = "search" | "favorites";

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
      label={GIF_PICKER_WORDS.label}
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

const TABS = [
  { value: "search", label: GIF_PICKER_WORDS.search },
  { value: "favorites", label: GIF_PICKER_WORDS.favorites },
] as const;

function GifPanel({
  provider,
  onPick,
}: {
  provider: string;
  onPick: (gif: GifResult) => void;
}) {
  const [tab, setTab] = useState<GifTab>("search");
  const [query, setQuery] = useState("");
  const search = useGifSearch(query, tab === "search");
  const favorites = useGifFavorites();
  const toggle = useToggleGifFavorite();
  const frame = useWindowDimensions();
  // Two columns across the sheet, inside the sheet body's inset, with a gap
  // between.
  const tileWidth = (frame.width - size.screenInset * 2 - space[2]) / 2;

  const star = (gif: GifResult) => {
    const starred = !favorites.isStarred(gif.id);
    pressHaptic();
    toggle.mutate(
      { gif, starred },
      {
        onError: (error) =>
          errorToast({
            line: failureLine(
              error,
              starred
                ? GIF_PICKER_WORDS.starFailed
                : GIF_PICKER_WORDS.unstarFailed,
            ),
          }),
      },
    );
  };

  const grid = (results: readonly GifResult[], dimmed: boolean) => (
    <GifColumns
      results={results}
      tileWidth={tileWidth}
      dimmed={dimmed}
      isStarred={favorites.isStarred}
      onStar={star}
      onPick={onPick}
    />
  );

  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <ViewSwitch
          views={TABS}
          value={tab}
          onChange={setTab}
          label={GIF_PICKER_WORDS.label}
        />
        {tab === "search" ? (
          <SearchField
            value={query}
            onChange={setQuery}
            label={GIF_PICKER_WORDS.field(provider)}
            placeholder={GIF_PICKER_WORDS.field(provider)}
            size="base"
          />
        ) : null}
      </View>
      {tab === "search" ? (
        <GifScroller
          key="search"
          resetKey={query}
          busy={search.isLoading || search.isSearching}
          hasMore={search.hasNextPage}
          loadingMore={search.isFetchingNextPage}
          moreFailed={search.isFetchNextPageError}
          onMore={() => void search.fetchNextPage()}
        >
          {search.isError && search.results.length === 0 ? (
            <ErrorCard
              title={GIF_PICKER_WORDS.failed}
              onRetry={() => void search.refetch()}
            />
          ) : search.isLoading ? (
            <GifSkeleton />
          ) : search.results.length === 0 ? (
            <EmptyLine line={GIF_PICKER_WORDS.noMatch(query.trim())} />
          ) : (
            grid(search.results, search.isSearching)
          )}
        </GifScroller>
      ) : (
        <GifScroller
          key="favorites"
          resetKey="favorites"
          busy={favorites.isLoading}
        >
          {favorites.isError ? (
            <ErrorCard
              title={GIF_PICKER_WORDS.favoritesFailed}
              onRetry={() => void favorites.refetch()}
            />
          ) : favorites.isLoading ? (
            <GifSkeleton />
          ) : favorites.favorites.length === 0 ? (
            <EmptyLine line={GIF_PICKER_WORDS.noFavorites} />
          ) : (
            grid(favorites.favorites, false)
          )}
        </GifScroller>
      )}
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
  resetKey,
  busy,
  hasMore = false,
  loadingMore = false,
  moreFailed = false,
  onMore,
  children,
}: {
  resetKey: string;
  busy: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  moreFailed?: boolean;
  onMore?: () => void;
  children: ReactNode;
}) {
  const list = useRef<ScrollView>(null);
  useEffect(() => {
    list.current?.scrollTo?.({ y: 0, animated: false });
  }, [resetKey]);
  // One ask per page: the scroll fires many times before the page lands.
  const asked = useRef(false);
  useEffect(() => {
    if (!loadingMore) asked.current = false;
  }, [loadingMore]);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!onMore || !hasMore || moreFailed || loadingMore || asked.current) {
      return;
    }
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const fromFoot =
      contentSize.height - contentOffset.y - layoutMeasurement.height;
    if (fromFoot < MORE_WITHIN) {
      asked.current = true;
      onMore();
    }
  };
  return (
    <ScrollView
      ref={list}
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
      {moreFailed && onMore ? (
        <View style={styles.more}>
          <Button
            variant="quiet"
            size="base"
            label={GIF_PICKER_WORDS.moreFailed}
            onPress={onMore}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

/**
 * A tile is held between a row's height and one and a half photos', in
 * the columns both apps lay out (`@repo/chat-core/gif-layout`).
 */
const TILE_BOUNDS = { min: size.row, max: size.photo * 1.5, gap: space[2] };

function GifColumns({
  results,
  tileWidth,
  dimmed,
  isStarred,
  onStar,
  onPick,
}: {
  results: readonly GifResult[];
  tileWidth: number;
  dimmed: boolean;
  isStarred: (id: string) => boolean;
  onStar: (gif: GifResult) => void;
  onPick: (gif: GifResult) => void;
}) {
  // Still with Play GIFs automatically off (#6817), as today's sheet: a
  // tap sends, so a tile has no play of its own.
  const autoplay = useAutoplayGifs();
  const columns = useMemo(
    () => gifColumns(results, tileWidth, TILE_BOUNDS),
    [results, tileWidth],
  );
  return (
    // The last results stay while the next search loads, dimmed in place,
    // so the grid never flashes empty.
    <View style={[styles.columns, dimmed && styles.dimmed]}>
      {columns.map((column, index) => (
        <View key={index} style={styles.column}>
          {column.map((gif) => {
            const starred = isStarred(gif.id);
            return (
              <Pressable
                key={gif.id}
                accessibilityRole="button"
                accessibilityLabel={GIF_PICKER_WORDS.send(gif.title)}
                accessibilityState={{ selected: starred }}
                accessibilityActions={[
                  {
                    name: "star",
                    label: starred
                      ? GIF_PICKER_WORDS.unstar
                      : GIF_PICKER_WORDS.star,
                  },
                ]}
                onAccessibilityAction={() => onStar(gif)}
                onPress={() => onPick(gif)}
                onLongPress={() => onStar(gif)}
                style={({ pressed }) => [
                  styles.tile,
                  { height: gifTileHeight(gif, tileWidth, TILE_BOUNDS) },
                  pressed && styles.held,
                ]}
              >
                <Image
                  source={{ uri: gif.preview.url }}
                  style={styles.picture}
                  contentFit="cover"
                  autoplay={autoplay}
                  accessible={false}
                />
                {starred ? (
                  <View style={styles.star}>
                    <Symbol name="starred" size="small" tint={color.warn} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** The placeholder's two columns, tall and short in turn, as web's. */
const SKELETON = [
  [size.photo, size.rowLarge, size.photo],
  [size.rowLarge, size.photo, size.rowLarge],
];

function GifSkeleton() {
  return (
    <View
      style={styles.columns}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {SKELETON.map((column, index) => (
        <View key={index} style={styles.column}>
          {column.map((height, row) => (
            <View key={row} style={[styles.tile, { height }]} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, gap: space[2] },
  head: { gap: space[2] },
  scroller: { flex: 1 },
  scrolled: { paddingBottom: space[3] },
  columns: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  dimmed: { opacity: opacity.pressed },
  column: { flex: 1, minWidth: 0, gap: space[2] },
  tile: {
    width: "100%",
    overflow: "hidden",
    borderRadius: radius.tile,
    backgroundColor: color.fillActive,
  },
  held: { opacity: opacity.pressed },
  picture: { width: "100%", height: "100%" },
  star: {
    position: "absolute",
    top: space[1],
    right: space[1],
    width: size.controlSmall,
    height: size.controlSmall,
    borderRadius: radius.button,
    backgroundColor: color.float,
    alignItems: "center",
    justifyContent: "center",
  },
  more: { alignItems: "center", paddingTop: space[2] },
});
