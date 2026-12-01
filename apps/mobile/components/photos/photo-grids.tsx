import type { ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import type { AlbumPhoto, PhotoAlbumSummary } from "@repo/hooks";
import type { SignetTokens } from "@repo/theme/signet";
import { photoCountLabel } from "@repo/validation";
import {
  itemMenuAccessibility,
  longPressOf,
  type ItemMenuHandle,
} from "@/components/item-actions-menu";
import {
  SkeletonBlock,
  SkeletonRegion,
  SkeletonText,
} from "@/components/state-block";
import { AlbumImage } from "@/components/photos/album-image";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * Photos' two grids (#6263, `spec/behavior/photos.md` § Screens): the
 * chapter's albums, two covers a row, and one album's photos, three a row,
 * as Google Photos' and Apple Photos' album lists and album pages lay them
 * out. Each has its skeleton here beside it, drawn from the same frames, so
 * the loaded grid lands in the placeholder's place (rulebook § 5).
 */

/** Albums a row on the Photos page. */
export const ALBUM_COLUMNS = 2;
/** Photos a row in an album, as Google Photos and Apple Photos draw them. */
export const PHOTO_COLUMNS = 3;
/**
 * The gap between an album's photos (`spacing.xs`, 4): each a rounded tile,
 * as web's album grid draws them, with room enough between that the corners
 * read. Add photos' pick grid (`add-photos-sheet.tsx`) draws the same.
 */
export function photoGap(tokens: SignetTokens): number {
  return tokens.spacing.xs;
}

/**
 * A photo square's corner, in an album's grid, its skeleton and Add photos'
 * pick grid: the chip radius (8), web's `rounded-xs` on the same tiles, so
 * the two apps' grids match. Album covers take {@link coverRadius}.
 */
export function tileRadius(tokens: SignetTokens): number {
  return tokens.radius.chip;
}

/**
 * An album cover's corner on Photos: the control radius (12), web's
 * `rounded-md`. The album page's big cover keeps the card radius, as web's
 * `rounded-lg` does.
 */
export function coverRadius(tokens: SignetTokens): number {
  return tokens.radius.control;
}

/**
 * The disk-cache key of an album's cover on Photos: its cover photo's id, the
 * key the album page draws that photo under, so a changed cover is a new
 * file (not the old one kept under the album's id) and the album page opens
 * on a cover already on the phone.
 */
export function albumCoverCacheKey(album: PhotoAlbumSummary): string {
  return album.cover_photo_id ?? `cover:${album.id}`;
}

/** `items` in rows of `columns`, the last one short. */
export function gridRows<T>(items: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let at = 0; at < items.length; at += columns) {
    rows.push(items.slice(at, at + columns));
  }
  return rows;
}

/** A row of cells, padded with blanks so a short last row keeps the columns. */
function GridRow({
  cells,
  columns,
  gap,
}: {
  cells: ReactNode[];
  columns: number;
  gap: number;
}) {
  const blanks = Array.from({ length: columns - cells.length }, (_, i) => (
    <View key={`blank-${i}`} style={rowCell} />
  ));
  return (
    <View style={{ flexDirection: "row", gap }}>
      {cells.map((cell, i) => (
        <View key={i} style={rowCell}>
          {cell}
        </View>
      ))}
      {blanks}
    </View>
  );
}

const rowCell = { flex: 1, minWidth: 0 } as const;

/**
 * A cell's width in a grid across the screen's body, for a skeleton block,
 * which takes a height in points: the body's width (`ScreenShell`'s, at most
 * 880, inside its side padding) shared by the columns and their gaps.
 */
function useCellWidth(columns: number, gap: number): number {
  const { tokens } = useFrappTheme();
  const { width } = useWindowDimensions();
  const body = Math.min(width, BODY_MAX_WIDTH) - tokens.spacing.lg * 2;
  return Math.max(0, Math.floor((body - gap * (columns - 1)) / columns));
}

/** `ScreenShell`'s body width cap. */
const BODY_MAX_WIDTH = 880;

/**
 * The chapter's albums: each its cover, square, with its title and photo
 * count under it. A tap opens the album; `menuFor` gives an album the viewer
 * may edit its long-press menu.
 */
export function AlbumGrid({
  albums,
  onOpen,
  menuFor,
}: {
  albums: readonly PhotoAlbumSummary[];
  onOpen: (album: PhotoAlbumSummary) => void;
  menuFor: (album: PhotoAlbumSummary) => ItemMenuHandle | null;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  return (
    <View style={styles.albumGrid}>
      {gridRows(albums, ALBUM_COLUMNS).map((row) => (
        <GridRow
          key={row[0]!.id}
          columns={ALBUM_COLUMNS}
          gap={tokens.spacing.md}
          cells={row.map((album) => {
            const menu = menuFor(album);
            const count = photoCountLabel(album.photo_count);
            return (
              <Pressable
                key={album.id}
                accessibilityRole="button"
                accessibilityLabel={`${album.title}, ${count}`}
                onPress={() => onOpen(album)}
                onLongPress={longPressOf(menu)}
                {...itemMenuAccessibility(menu)}
                style={({ pressed }) => [
                  styles.album,
                  pressed ? styles.pressed : null,
                ]}
              >
                <AlbumImage
                  image={album.cover}
                  cacheKey={albumCoverCacheKey(album)}
                  style={styles.cover}
                />
                <View style={styles.albumText}>
                  <Text style={styles.albumTitle} numberOfLines={1}>
                    {album.title}
                  </Text>
                  <Text style={styles.albumCount}>{count}</Text>
                </View>
              </Pressable>
            );
          })}
        />
      ))}
    </View>
  );
}

/** The Photos page loading: four albums' covers and lines, in the grid. */
export function AlbumGridSkeleton() {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const { role } = tokens.typography;
  const side = useCellWidth(ALBUM_COLUMNS, tokens.spacing.md);
  return (
    <SkeletonRegion label="Loading albums" flush style={styles.albumGrid}>
      {[0, 1].map((row) => (
        <GridRow
          key={row}
          columns={ALBUM_COLUMNS}
          gap={tokens.spacing.md}
          cells={[0, 1].map((cell) => (
            <View key={cell} style={styles.album}>
              <SkeletonBlock
                width="100%"
                height={side}
                radius={coverRadius(tokens)}
              />
              <View style={styles.albumText}>
                <SkeletonText role={role.label} width="70%" />
                <SkeletonText role={role.caption} width="40%" />
              </View>
            </View>
          ))}
        />
      ))}
    </SkeletonRegion>
  );
}

/**
 * One album's photos, three a row, square rounded tiles a small gap apart,
 * as web's album grid draws them. A tap opens the
 * viewer on that photo; `menuFor` gives each its long press (Make cover,
 * Remove from album) for a viewer who may edit the album.
 */
export function PhotoGrid({
  photos,
  onOpen,
  menuFor,
  dimmed = false,
}: {
  photos: readonly AlbumPhoto[];
  onOpen: (index: number) => void;
  menuFor: (photo: AlbumPhoto) => ItemMenuHandle | null;
  /** A write on the album is on its way: the grid dims in place. */
  dimmed?: boolean;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const total = photos.length;
  return (
    <View style={[styles.photoGrid, dimmed ? styles.dimmed : null]}>
      {gridRows(
        photos.map((photo, index) => ({ photo, index })),
        PHOTO_COLUMNS,
      ).map((row) => (
        <GridRow
          key={row[0]!.photo.id}
          columns={PHOTO_COLUMNS}
          gap={photoGap(tokens)}
          cells={row.map(({ photo, index }) => {
            const menu = menuFor(photo);
            return (
              <Pressable
                key={photo.id}
                accessibilityRole="imagebutton"
                accessibilityLabel={`Photo ${index + 1} of ${total}`}
                accessibilityHint="Opens it full screen."
                onPress={() => onOpen(index)}
                onLongPress={longPressOf(menu)}
                {...itemMenuAccessibility(menu)}
                style={({ pressed }) => (pressed ? styles.pressed : null)}
              >
                <AlbumImage
                  image={photo}
                  cacheKey={photo.id}
                  style={styles.photo}
                />
              </Pressable>
            );
          })}
        />
      ))}
    </View>
  );
}

/** An album loading: its cover, its count line, then two rows of photos. */
export function PhotoGridSkeleton() {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const side = useCellWidth(PHOTO_COLUMNS, photoGap(tokens));
  const body = useCellWidth(1, 0);
  return (
    <SkeletonRegion label="Loading photos" flush style={styles.albumPage}>
      <SkeletonBlock
        width="100%"
        height={Math.round((body * 2) / 3)}
        radius={tokens.radius.card}
      />
      <SkeletonText role={tokens.typography.role.caption} width="25%" />
      <View style={styles.photoGrid}>
        {[0, 1].map((row) => (
          <GridRow
            key={row}
            columns={PHOTO_COLUMNS}
            gap={photoGap(tokens)}
            cells={[0, 1, 2].map((cell) => (
              <SkeletonBlock
                key={cell}
                width="100%"
                height={side}
                radius={tileRadius(tokens)}
              />
            ))}
          />
        ))}
      </View>
    </SkeletonRegion>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    albumGrid: { gap: tokens.spacing.lg },
    album: { gap: tokens.spacing.sm },
    cover: {
      width: "100%",
      aspectRatio: 1,
      borderRadius: coverRadius(tokens),
      overflow: "hidden",
    },
    albumText: { gap: 2 },
    albumTitle: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
    albumCount: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    albumPage: { gap: tokens.spacing.md },
    photoGrid: { gap: photoGap(tokens) },
    photo: {
      width: "100%",
      aspectRatio: 1,
      borderRadius: tileRadius(tokens),
      overflow: "hidden",
    },
    pressed: { opacity: 0.7 },
    dimmed: { opacity: 0.5 },
  });
}
