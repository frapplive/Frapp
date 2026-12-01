import { forwardRef, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import {
  BottomSheetFooter,
  BottomSheetModal,
  type BottomSheetFooterProps,
} from "@gorhom/bottom-sheet";
import {
  useAddAlbumPhotos,
  useAlbumSourceChannels,
  useAlbumUploadTickets,
  useChannelPhotos,
  type ChannelPhoto,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import type { SignetTokens } from "@repo/theme/signet";
import {
  addPickedPhotosLabel,
  ALBUM_ADD_MAX,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  photosFailure,
} from "@repo/validation";
import {
  CameraLineGlyph,
  CheckGlyph,
  PlusGlyph,
  UploadGlyph,
} from "@/components/control-glyphs";
import { InlineNote } from "@/components/inline-note";
import { ListRow, ListSection } from "@/components/list-section";
import { OptionSheet } from "@/components/option-sheet";
import { AlbumImage } from "@/components/photos/album-image";
import {
  gridRows,
  PHOTO_COLUMNS,
  photoGap,
  tileRadius,
} from "@/components/photos/photo-grids";
import { HashGlyph } from "@/components/settings-glyphs";
import {
  SheetBackToClose,
  SheetGrabber,
  SheetScrim,
  TallSheetHeader,
  useSheetBackgroundStyle,
  useSheetClose,
  useSheetTopInset,
  useSheetVisit,
  SHEET_STACK_BEHAVIOR,
} from "@/components/sheet-scaffold";
import { SkeletonBlock, SkeletonRegion } from "@/components/state-block";
import { TaskBarPill } from "@/components/tasks/task-action-bar";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import { useChapterBranding } from "@/lib/chapter-branding";
import { useConnection } from "@/lib/connection/use-connection";
import { successHaptic } from "@/lib/haptics";
import { offerCameraSettings } from "@/lib/camera-settings";
import {
  addRoom,
  pickAlbumPhotos,
  sendAlbumPhotos,
  takeAlbumPhoto,
} from "@/lib/photos/add-photos";
import { BottomSheetFlatList } from "@/lib/sheet-scrollables";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * One cell of the sheet's grid: a photo the member added (from the library
 * or the camera), or a channel's.
 */
type Cell =
  | { kind: "upload"; image: PickedImage; at: number }
  | { kind: "channel"; photo: ChannelPhoto };

/**
 * Add photos (#6263, `spec/behavior/photos.md` § Screens): a sheet over the
 * album with its sources, **Upload** (the library, several at once),
 * **Take photo** (the camera, one at a time, #6464) and **From a channel**
 * (pick one of the channels the whole chapter reads, then tap its photos), as
 * Google Photos' "Add to album" and Apple Photos' add take a multi-select.
 * What is picked from each stays picked, so a member can take a few from the
 * library, shoot one, and add a few from #general in one add.
 *
 * The commit is the floating glass bar's pill (rulebook § 9), "Add 5 photos",
 * off with nothing picked and while offline (the connection pill says why;
 * the pill's hint says it to a screen reader). The picks outlive a swipe
 * away, not an add. While the add is on its way the grid dims in place and
 * the pill reads "Uploading" (rulebook § 5: pending is a dim in place).
 *
 * Sized to what it holds (dynamic sizing, as the short sheets are): the three
 * sources and the pill while nothing is showing, the picked photos' rows as
 * they come, and the full height once a channel's photos are up, since that
 * grid scrolls and pages. It opened full height with two rows in it, mostly
 * empty. "Pick a channel" is an `OptionSheet` stacked over this one, the
 * app's pick inside a sheet (the channel form's Category, the new role's
 * tier).
 */
export const AddPhotosSheet = forwardRef<
  BottomSheetModal,
  {
    albumId: string;
    /** Fired once photos went in, with how many. */
    onAdded?: (count: number) => void;
  }
>(function AddPhotosSheet({ albumId, onAdded }, ref) {
  const { tokens } = useFrappTheme();
  const brand = useChapterBranding();
  const styles = createStyles(tokens, brand.accent);
  const backgroundStyle = useSheetBackgroundStyle();
  const { height: windowHeight } = useWindowDimensions();
  // The tall sheet's top: the status bar and a sliver (`useTallSheetProps`).
  const sheetTopInset = useSheetTopInset();
  const close = useSheetClose(ref);
  const { onAnimate, markClosed, dismiss, visit, isSameVisit } =
    useSheetVisit(ref);
  const { writeBlockedReason } = useConnection();
  const channelSheet = useRef<BottomSheetModal>(null);

  const [picked, setPicked] = useState<PickedImage[]>([]);
  const [chatPicks, setChatPicks] = useState<ChannelPhoto[]>([]);
  const [channelId, setChannelId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // A ref, not state, which two taps in one frame would both read as false:
  // a second launch while the first is up rejects on Android.
  const pickingRef = useRef(false);
  const sendingRef = useRef(false);

  const channels = useAlbumSourceChannels();
  const channelPhotos = useChannelPhotos(channelId);
  const tickets = useAlbumUploadTickets();
  const add = useAddAlbumPhotos();

  const count = picked.length + chatPicks.length;
  const room = addRoom(count);
  // At the limit the unpicked tiles dim; this line says why.
  const shownFailure = failure ?? (room === 0 ? PHOTOS_COPY.tooMany : null);
  const chosen = new Set(chatPicks.map((photo) => photo.attachment_id));
  const channelList = channels.data ?? [];
  const channelName =
    channelList.find((channel) => channel.id === channelId)?.name ?? null;
  const fromChannel = channelId
    ? (channelPhotos.data?.pages.flatMap((page) => page.photos) ?? [])
    : [];

  async function upload() {
    if (pickingRef.current || room === 0) return;
    pickingRef.current = true;
    setFailure(null);
    const result = await pickAlbumPhotos(room);
    pickingRef.current = false;
    if (result.status === "picked") {
      setPicked((held) => [...held, ...result.images].slice(0, ALBUM_ADD_MAX));
      if (result.refused) setFailure(result.refused);
    } else if (result.status === "refused") {
      setFailure(result.reason);
    }
  }

  /** One shot from the camera (#6464), picked beside the library's. */
  async function takePhoto() {
    if (pickingRef.current || room === 0) return;
    pickingRef.current = true;
    setFailure(null);
    const result = await takeAlbumPhoto();
    pickingRef.current = false;
    if (result.status === "picked") {
      setPicked((held) => [...held, result.image].slice(0, ALBUM_ADD_MAX));
    } else if (result.status === "refused") {
      setFailure(result.reason);
    } else if (result.status === "blocked") {
      offerCameraSettings(result.reason);
    }
  }

  function toggle(photo: ChannelPhoto) {
    setFailure(null);
    setChatPicks((held) =>
      held.some((one) => one.attachment_id === photo.attachment_id)
        ? held.filter((one) => one.attachment_id !== photo.attachment_id)
        : held.length + picked.length >= ALBUM_ADD_MAX
          ? held
          : [...held, photo],
    );
  }

  async function send() {
    if (sendingRef.current || count === 0 || writeBlockedReason) return;
    sendingRef.current = true;
    setSending(true);
    setFailure(null);
    const sentFrom = visit();
    try {
      const result = await sendAlbumPhotos(
        {
          albumId,
          images: picked,
          chatAttachmentIds: chatPicks.map((photo) => photo.attachment_id),
        },
        { requestTickets: tickets.mutateAsync, add: add.mutateAsync },
      );
      setChatPicks([]);
      if (result.status === "added") {
        successHaptic();
        setPicked([]);
        setChannelId(null);
        if (isSameVisit(sentFrom)) dismiss();
      } else {
        // What went up is in; what didn't stays picked, to try again.
        setPicked(result.failed);
        setFailure(result.reason);
      }
      if (result.count > 0) onAdded?.(result.count);
    } catch (error) {
      setFailure(
        photosFailure(
          PHOTOS_WRITE_FAILED.add,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      );
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  // A channel's photos are loading or showing (not its empty or failed line).
  const channelGrid =
    channelId !== null && (channelPhotos.isPending || fromChannel.length > 0);

  const cells: Cell[] = [
    ...picked.map((image, at) => ({ kind: "upload" as const, image, at })),
    ...fromChannel.map((photo) => ({ kind: "channel" as const, photo })),
  ];
  // Channel photos picked from another channel than the one showing: still
  // counted, drawn first so they can be taken off.
  const elsewhere = chatPicks.filter(
    (photo) =>
      !fromChannel.some((one) => one.attachment_id === photo.attachment_id),
  );
  const allCells: Cell[] = [
    ...cells.slice(0, picked.length),
    ...elsewhere.map((photo) => ({ kind: "channel" as const, photo })),
    ...cells.slice(picked.length),
  ];

  const header = (
    <View style={styles.header}>
      <TallSheetHeader title={PHOTOS_COPY.addPhotos} onClose={close} />
      <ListSection>
        <ListRow
          label={PHOTOS_COPY.upload}
          leading={<UploadGlyph color={tokens.color.text.mutedForeground} />}
          disabled={room === 0 || sending}
          accessibilityHint="Opens your photo library to pick several."
          onPress={() => void upload()}
        />
        <ListRow
          label={PHOTOS_COPY.takePhoto}
          leading={
            <CameraLineGlyph color={tokens.color.text.mutedForeground} />
          }
          disabled={room === 0 || sending}
          accessibilityHint="Opens the camera to take one."
          onPress={() => void takePhoto()}
        />
        <ListRow
          label={PHOTOS_COPY.fromChannel}
          leading={<HashGlyph color={tokens.color.text.mutedForeground} />}
          value={channelName}
          disabled={sending || (channels.isSuccess && channelList.length === 0)}
          description={
            channels.isSuccess && channelList.length === 0
              ? PHOTOS_COPY.noChannels
              : null
          }
          onPress={() => channelSheet.current?.present()}
        />
      </ListSection>
      {shownFailure ? (
        <Text accessibilityLiveRegion="polite" style={styles.failure}>
          {shownFailure}
        </Text>
      ) : null}
      {channelId && channelPhotos.isSuccess && fromChannel.length === 0 ? (
        <InlineNote>{PHOTOS_COPY.noChannelPhotos}</InlineNote>
      ) : null}
      {channelId && channelPhotos.isError && !channelPhotos.data ? (
        <InlineNote
          tone="warning"
          action={{
            label: "Try again",
            onPress: () => void channelPhotos.refetch(),
          }}
        >
          {photosFailure(
            PHOTOS_COPY.channelPhotosLoadFailed,
            errorCopy(channelPhotos.error),
          )}
        </InlineNote>
      ) : null}
    </View>
  );

  return (
    <>
      <BottomSheetModal
        ref={ref}
        stackBehavior={SHEET_STACK_BEHAVIOR}
        enableDynamicSizing
        topInset={sheetTopInset}
        backgroundStyle={backgroundStyle}
        handleComponent={SheetGrabber}
        backdropComponent={SheetScrim}
        onAnimate={onAnimate}
        onDismiss={markClosed}
        footerComponent={(footer: BottomSheetFooterProps) => (
          <BottomSheetFooter {...footer}>
            <View style={styles.footer}>
              <TaskBarPill
                label={
                  sending ? PHOTOS_COPY.uploading : addPickedPhotosLabel(count)
                }
                glyph={(ink) => <PlusGlyph color={ink} />}
                fill={brand.accent}
                ink={tokens.color.gold.onHouse}
                disabled={count === 0 || sending || !!writeBlockedReason}
                hint={writeBlockedReason ?? undefined}
                onPress={() => void send()}
              />
            </View>
          </BottomSheetFooter>
        )}
      >
        <SheetBackToClose onClose={close} />
        <BottomSheetFlatList
          onAccessibilityEscape={close}
          data={gridRows(allCells, PHOTO_COLUMNS)}
          keyExtractor={(row: Cell[]) => cellKey(row[0]!)}
          ListHeaderComponent={header}
          ListFooterComponent={
            channelId &&
            (channelPhotos.isPending || channelPhotos.isFetchingNextPage) ? (
              <ChannelPhotosSkeleton />
            ) : (
              <View style={styles.footerRoom} />
            )
          }
          // One flat object: the sheet library passes this array to
          // `StyleSheet.compose`, which takes two styles and throws on a
          // third on web (on a device it drops it, so `dimmed` never showed).
          contentContainerStyle={StyleSheet.flatten([
            styles.body,
            // A channel's grid takes the whole height at once, rather than
            // growing a row at a time as its pages land; the sheet stops at
            // its top inset either way.
            channelGrid ? { minHeight: windowHeight } : null,
            sending ? styles.dimmed : null,
          ])}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (
              channelPhotos.hasNextPage &&
              !channelPhotos.isFetchingNextPage
            ) {
              void channelPhotos.fetchNextPage();
            }
          }}
          renderItem={({ item: row }: { item: Cell[] }) => (
            <View style={styles.gridRow}>
              {row.map((cell) => (
                <View key={cellKey(cell)} style={styles.cell}>
                  {cell.kind === "upload" ? (
                    <PickTile
                      selected
                      disabled={sending}
                      label={`Photo you added, ${cell.at + 1} of ${picked.length}`}
                      onPress={() =>
                        setPicked((held) =>
                          held.filter((_, i) => i !== cell.at),
                        )
                      }
                    >
                      <Image
                        source={{ uri: cell.image.uri }}
                        contentFit="cover"
                        accessibilityIgnoresInvertColors
                        style={styles.tile}
                      />
                    </PickTile>
                  ) : (
                    <PickTile
                      selected={chosen.has(cell.photo.attachment_id)}
                      disabled={
                        sending ||
                        (room === 0 && !chosen.has(cell.photo.attachment_id))
                      }
                      label="Photo from the channel"
                      onPress={() => toggle(cell.photo)}
                    >
                      <AlbumImage
                        image={cell.photo}
                        cacheKey={`chat:${cell.photo.attachment_id}`}
                        style={styles.tile}
                      />
                    </PickTile>
                  )}
                </View>
              ))}
              {Array.from({ length: PHOTO_COLUMNS - row.length }, (_, i) => (
                <View key={`blank-${i}`} style={styles.cell} />
              ))}
            </View>
          )}
        />
      </BottomSheetModal>
      <OptionSheet
        ref={channelSheet}
        title={PHOTOS_COPY.pickChannel}
        options={channelList.map((channel) => ({
          value: channel.id,
          label: `#${channel.name}`,
        }))}
        selected={channelId}
        searchPlaceholder={PHOTOS_COPY.findChannel}
        onSelect={(value) => {
          setFailure(null);
          setChannelId(value);
        }}
      />
    </>
  );
});

function cellKey(cell: Cell): string {
  return cell.kind === "upload"
    ? `upload:${cell.image.uri}:${cell.at}`
    : `chat:${cell.photo.attachment_id}`;
}

/**
 * A photo to pick: a tap puts it in or takes it out, and a picked one wears
 * the accent check in its corner, as Apple Photos' and Google Photos'
 * selections do.
 */
function PickTile({
  selected,
  disabled,
  label,
  onPress,
  children,
}: {
  selected: boolean;
  disabled: boolean;
  label: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const { tokens } = useFrappTheme();
  const brand = useChapterBranding();
  const styles = createStyles(tokens, brand.accent);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        disabled && !selected ? styles.dimmed : null,
        pressed ? styles.pressed : null,
      ]}
    >
      {children}
      <View
        pointerEvents="none"
        style={[styles.check, selected ? styles.checkOn : styles.checkOff]}
      >
        {selected ? (
          <CheckGlyph color={tokens.color.gold.onHouse} size={14} />
        ) : null}
      </View>
    </Pressable>
  );
}

/** A channel's next photos loading: a row of tiles in the grid's place. */
function ChannelPhotosSkeleton() {
  const { tokens } = useFrappTheme();
  const brand = useChapterBranding();
  const styles = createStyles(tokens, brand.accent);
  return (
    <SkeletonRegion label="Loading photos" flush style={styles.skeleton}>
      <View style={styles.gridRow}>
        {Array.from({ length: PHOTO_COLUMNS }, (_, i) => (
          <View key={i} style={styles.cell}>
            <SkeletonBlock
              width="100%"
              height={TILE_SKELETON}
              radius={tileRadius(tokens)}
            />
          </View>
        ))}
      </View>
    </SkeletonRegion>
  );
}

/** A skeleton tile's height: about a third of a phone's sheet. */
const TILE_SKELETON = 112;

function createStyles(tokens: SignetTokens, accent: string) {
  const check = 22;
  return StyleSheet.create({
    body: {
      paddingHorizontal: tokens.spacing.lg,
      gap: photoGap(tokens),
    },
    header: {
      gap: tokens.spacing.md,
      paddingBottom: tokens.spacing.md,
    },
    failure: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructiveText,
    },
    gridRow: { flexDirection: "row", gap: photoGap(tokens) },
    cell: { flex: 1, minWidth: 0 },
    tile: {
      width: "100%",
      aspectRatio: 1,
      borderRadius: tileRadius(tokens),
      overflow: "hidden",
    },
    check: {
      position: "absolute",
      top: tokens.spacing.xs,
      right: tokens.spacing.xs,
      width: check,
      height: check,
      borderRadius: check / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    checkOn: { backgroundColor: accent },
    checkOff: {
      borderWidth: 1.5,
      borderColor: tokens.color.text.foreground,
    },
    dimmed: { opacity: 0.5 },
    pressed: { opacity: 0.7 },
    skeleton: { paddingTop: photoGap(tokens) },
    // Room under the last row for the commit bar floating over it.
    footerRoom: { height: tokens.touch.minimum + tokens.spacing["3xl"] },
    footer: {
      alignItems: "center",
      paddingHorizontal: tokens.spacing.lg,
      paddingTop: tokens.spacing.md,
      paddingBottom: tokens.spacing.xl,
      backgroundColor: tokens.color.surface.popover,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: tokens.color.border.hairline,
    },
  });
}
