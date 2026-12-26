import { useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import {
  useAddAlbumPhotos,
  useAlbumSourceChannels,
  useAlbumUploadTickets,
  useChannelPhotos,
  usePhotoAlbum,
  type ChannelPhoto,
} from "@repo/hooks";
import { albumAudience } from "@repo/hooks/album-audience";
import { failureLine } from "@repo/hooks/error-copy";
import {
  addPickedPhotosLabel,
  ALBUM_ADD_MAX,
  CONTROL_WORDS,
  OFFLINE_WORD,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
} from "@repo/validation";
import { offerCameraSettings } from "@/lib/camera-settings";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import { useConnection } from "@/lib/connection/use-connection";
import { selectionHaptic, successHaptic } from "@/lib/haptics";
import {
  addRoom,
  pickAlbumPhotos,
  sendAlbumPhotos,
  takeAlbumPhoto,
} from "@/lib/photos/add-photos";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../ui/failure-toast";
import { PickerList, type PickerOption } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { AudienceLine } from "./audience-line";
import { gridRows, LocalSquare, PhotoSquare } from "./photo-square";

const COLUMNS = 3;

/** A channel photo picked, with the channel it was picked from. */
type ChannelPick = { photo: ChannelPhoto; channelId: string };

/** One cell of the pick grid: a photo the member added, or a channel's. */
type Cell =
  | { kind: "upload"; image: PickedImage; at: number }
  | ({ kind: "channel" } & ChannelPick);

function cellKey(cell: Cell): string {
  return cell.kind === "upload"
    ? `upload:${cell.image.uri}:${cell.at}`
    : `chat:${cell.photo.attachment_id}`;
}

/**
 * Add photos (#7694; `spec/behavior/photos.md` § Screens), a tall sheet
 * over the album with its three sources: **Upload** (the library, several at
 * once), **Take photo** (the camera, one at a time) and **Channel**
 * (one of the channels the member reads, a locked one with its lock, then
 * its photos newest first, a page at a time), as Google Photos' "Add to
 * album" and Apple Photos' add take a multi-select. What is picked from each
 * stays picked, so a member can take a few from the library, shoot one, and
 * add a few from #general in one add, up to `ALBUM_ADD_MAX`. With photos from
 * a locked channel, one line says who will see them (`albumAudience`).
 *
 * The one commit names how many ("Add 5 photos"), greyed with nothing
 * picked and offline (it says why). While the add is on its way the picks
 * dim in place and it reads Uploading. A photo that didn't go up stays
 * picked, to try again, and the error toast says why; what went up is in. It drives the
 * phone's send (`lib/photos/add-photos.ts`), today's own.
 */
export function AddPhotosSheet({
  open,
  albumId,
  onClose,
}: {
  open: boolean;
  albumId: string;
  onClose: () => void;
}) {
  const { writeBlockedReason } = useConnection();
  const [picked, setPicked] = useState<PickedImage[]>([]);
  const [chatPicks, setChatPicks] = useState<ChannelPick[]>([]);
  const [channelId, setChannelId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | string | null>(null);
  const [sending, setSending] = useState(false);
  // Refs, not state, which two taps in one frame would both read as false.
  const pickingRef = useRef(false);
  const sendingRef = useRef(false);

  const channels = useAlbumSourceChannels({ enabled: open });
  const channelPhotos = useChannelPhotos(channelId);
  const tickets = useAlbumUploadTickets();
  const add = useAddAlbumPhotos();

  const count = picked.length + chatPicks.length;
  const room = addRoom(count);
  const chosen = new Set(chatPicks.map(({ photo }) => photo.attachment_id));
  const channelList = [...(channels.data ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const channel = channelList.find((each) => each.id === channelId) ?? null;
  const album = usePhotoAlbum(open ? albumId : null).data;
  const audienceOf = (picks: readonly string[]) =>
    albumAudience({
      album,
      channels: channels.data,
      picks,
      uploads: picked.length,
      showing: channelId,
    });
  const pickedFrom = chatPicks.map((pick) => pick.channelId);
  const audience = audienceOf(pickedFrom);
  // Room for the line a pick from this channel would bring, so the grid stays
  // where it is when the pick is made.
  const coming =
    audience.line === null && channel
      ? audienceOf([...pickedFrom, channel.id]).line
      : null;
  const audienceLine = audience.line ?? coming;
  const fromChannel = channelId
    ? (channelPhotos.data?.pages.flatMap((page) => page.photos) ?? [])
    : [];
  const noChannels = channels.isSuccess && channelList.length === 0;

  async function upload() {
    if (pickingRef.current || room === 0 || sending) return;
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

  async function takePhoto() {
    if (pickingRef.current || room === 0 || sending) return;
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

  function toggle({ photo, channelId: from }: ChannelPick) {
    if (sending) return;
    setFailure(null);
    if (!chosen.has(photo.attachment_id) && room === 0) {
      setFailure(PHOTOS_COPY.tooMany);
      return;
    }
    selectionHaptic();
    setChatPicks((held) =>
      held.some((one) => one.photo.attachment_id === photo.attachment_id)
        ? held.filter((one) => one.photo.attachment_id !== photo.attachment_id)
        : [...held, { photo, channelId: from }],
    );
  }

  async function send() {
    if (sendingRef.current || count === 0 || writeBlockedReason) return;
    sendingRef.current = true;
    setSending(true);
    setFailure(null);
    try {
      const result = await sendAlbumPhotos(
        {
          albumId,
          images: picked,
          chatAttachmentIds: chatPicks.map(({ photo }) => photo.attachment_id),
          limitedToChannelId: audience.limitedToChannelId,
        },
        { requestTickets: tickets.mutateAsync, add: add.mutateAsync },
      );
      setChatPicks([]);
      if (result.status === "added") {
        successHaptic();
        setPicked([]);
        setChannelId(null);
        onClose();
      } else {
        // What went up is in; what didn't stays picked, to try again.
        setPicked(result.failed);
        setFailure({ line: result.reason, retry: result.retryable });
      }
    } catch (error) {
      setFailure(
        actionFailure(
          error,
          failureLine(error, PHOTOS_WRITE_FAILED.add, {
            serverWritesForMembers: true,
          }),
        ),
      );
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }
  useFailureToast(failure, {
    track: "add-photos: failed",
    retry: () => void send(),
  });

  // The sheet stays mounted while it is closed, so its failure goes with it.
  const close = () => {
    setFailure(null);
    onClose();
  };

  // Channel photos picked in another channel than the one showing: still
  // counted, drawn after the uploads so they can be taken off.
  const elsewhere = chatPicks.filter(
    ({ photo }) =>
      !fromChannel.some((one) => one.attachment_id === photo.attachment_id),
  );
  const cells: Cell[] = [
    ...picked.map((image, at) => ({ kind: "upload" as const, image, at })),
    ...elsewhere.map((pick) => ({ kind: "channel" as const, ...pick })),
    ...(channel
      ? fromChannel.map((photo) => ({
          kind: "channel" as const,
          photo,
          channelId: channel.id,
        }))
      : []),
  ];

  const channelOptions: PickerOption<string>[] = channelList.map((each) => ({
    value: each.id,
    label: each.name,
    lead: (
      <Symbol name={each.locked ? "lock" : "channel"} tint={color.textMuted} />
    ),
  }));

  const sources = (
    <View style={styles.head}>
      <Group>
        <Row
          size="base"
          lead={<Symbol name="upload" tint={color.textMuted} />}
          title={PHOTOS_COPY.upload}
          onOpen={room === 0 || sending ? undefined : () => void upload()}
        />
        <Row
          size="base"
          lead={<Symbol name="camera" tint={color.textMuted} />}
          title={PHOTOS_COPY.takePhoto}
          onOpen={room === 0 || sending ? undefined : () => void takePhoto()}
        />
        <Row
          size="base"
          lead={
            <Symbol
              name={channel?.locked ? "lock" : "channel"}
              tint={color.textMuted}
            />
          }
          title={PHOTOS_COPY.fromChannel}
          wrap={noChannels}
          meta={noChannels ? PHOTOS_COPY.noChannels : channel?.name}
          trailing={
            noChannels ? undefined : (
              <Symbol name="open" size="small" tint={color.textFaint} />
            )
          }
          onOpen={noChannels || sending ? undefined : () => setChoosing(true)}
        />
      </Group>
      {audienceLine ? (
        <View style={styles.audience}>
          <AudienceLine unsaid={audience.line === null}>
            {audienceLine}
          </AudienceLine>
        </View>
      ) : null}
      {/* At the limit the unpicked photos dim; this line says why. */}
      {room === 0 ? (
        <Text accessibilityLiveRegion="polite" style={styles.limit}>
          {PHOTOS_COPY.tooMany}
        </Text>
      ) : null}
      {channelId && channelPhotos.isSuccess && fromChannel.length === 0 ? (
        <EmptyLine line={PHOTOS_COPY.noChannelPhotos} />
      ) : null}
      {channelId && channelPhotos.isError && !channelPhotos.data ? (
        <ErrorCard
          title={PHOTOS_COPY.channelPhotosLoadFailed}
          error={channelPhotos.error}
          retrying={channelPhotos.isFetching}
          onRetry={() => void channelPhotos.refetch()}
        />
      ) : null}
    </View>
  );

  return (
    <Sheet
      scrolls={false}
      // The sources, the grid and the channel list carry the sheet's edge
      // in their own rows.
      edge="flush"
      open={open}
      onClose={close}
      title={choosing ? PHOTOS_COPY.pickChannel : PHOTOS_COPY.addPhotos}
      height="tall"
      // The picks stay in the sheet while it is closed, so closing loses
      // nothing and asks nothing.
      changed={false}
      // Choosing the channel is a step inside the sheet, with its own Back.
      cancel={!choosing}
      commit={
        choosing
          ? undefined
          : {
              label: sending
                ? PHOTOS_COPY.uploading
                : addPickedPhotosLabel(count),
              track: "add-photos-sheet: uploading",
              pending: sending,
              unmet: writeBlockedReason
                ? OFFLINE_WORD
                : count === 0
                  ? PHOTOS_COPY.addPhotos
                  : null,
              onPress: () => void send(),
            }
      }
    >
      {choosing ? (
        <View style={styles.top}>
          <LinkButton
            label={CONTROL_WORDS.back}
            onPress={() => setChoosing(false)}
          />
        </View>
      ) : null}
      {choosing ? (
        // Channel's pick, in the sheet's place: the list, with its
        // search line past eight, as every pick does.
        <PickerList
          value={channelId}
          options={channelOptions}
          onPick={(next) => {
            setFailure(null);
            setChannelId(next);
            setChoosing(false);
          }}
        />
      ) : (
        <FlatList
          data={gridRows(cells, COLUMNS)}
          keyExtractor={(row) => cellKey(row[0]!)}
          ListHeaderComponent={sources}
          style={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[styles.body, sending && styles.sending]}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (
              channelPhotos.hasNextPage &&
              !channelPhotos.isFetchingNextPage
            ) {
              void channelPhotos.fetchNextPage();
            }
          }}
          renderItem={({ item: row }) => (
            <View style={styles.line}>
              {row.map((cell) =>
                cell.kind === "upload" ? (
                  <PickTile
                    key={cellKey(cell)}
                    picked
                    disabled={sending}
                    label={`Photo you added, ${cell.at + 1} of ${picked.length}`}
                    onPress={() =>
                      setPicked((held) => held.filter((_, i) => i !== cell.at))
                    }
                  >
                    <LocalSquare uri={cell.image.uri} />
                  </PickTile>
                ) : (
                  <PickTile
                    key={cellKey(cell)}
                    picked={chosen.has(cell.photo.attachment_id)}
                    disabled={
                      sending ||
                      (room === 0 && !chosen.has(cell.photo.attachment_id))
                    }
                    label="Photo from the channel"
                    onPress={() => toggle(cell)}
                  >
                    <PhotoSquare
                      image={cell.photo}
                      cacheId={`chat:${cell.photo.attachment_id}`}
                    />
                  </PickTile>
                ),
              )}
              {Array.from({ length: COLUMNS - row.length }, (_, at) => (
                <View key={`blank-${at}`} style={styles.cell} />
              ))}
            </View>
          )}
        />
      )}
    </Sheet>
  );
}

/**
 * A photo to pick: a tap puts it in or takes it out, and a picked one wears
 * the filled check in its corner, as Apple Photos' and Google Photos'
 * selections do.
 */
function PickTile({
  picked,
  disabled,
  label,
  onPress,
  children,
}: {
  picked: boolean;
  disabled: boolean;
  label: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: picked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.cell,
        disabled && !picked && styles.off,
        pressed && styles.pressed,
      ]}
    >
      {children}
      <View
        pointerEvents="none"
        style={[styles.mark, picked ? styles.markOn : styles.markOff]}
      >
        {picked ? (
          <Symbol name="check" size="small" tint={color.onMainButton} />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: {
    alignItems: "flex-start",
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  head: { gap: space[3], paddingBottom: space[3] },
  limit: {
    ...text("label"),
    color: color.textMuted,
    paddingHorizontal: size.screenInset,
  },
  audience: { paddingHorizontal: size.screenInset },
  list: { flex: 1 },
  body: { gap: space[1], paddingBottom: space[6] },
  sending: { opacity: opacity.inFlight },
  line: {
    flexDirection: "row",
    gap: space[1],
    paddingHorizontal: size.screenInset,
  },
  cell: { flex: 1, minWidth: 0 },
  off: { opacity: opacity.disabled },
  pressed: { opacity: opacity.pressed },
  mark: {
    position: "absolute",
    top: space[1.5],
    right: space[1.5],
    width: size.icon,
    height: size.icon,
    borderRadius: radius.full,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  markOn: {
    borderColor: color.mainButton,
    backgroundColor: color.mainButton,
  },
  markOff: { borderColor: color.mainButton, backgroundColor: color.scrim },
});
