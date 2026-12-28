"use client";

import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  useAlbumSourceChannels,
  useChannelPhotos,
  usePhotoAlbum,
  type ChannelPhoto,
} from "@repo/hooks";
import { albumAudience } from "@repo/hooks/album-audience";
import {
  describeLoadFailure,
  errorCopy,
  failureLine,
} from "@repo/hooks/error-copy";
import {
  ALBUM_ADD_MAX,
  MESSAGE_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  acceptAttribute,
  addPickedPhotosLabel,
  inspectUploadFile,
  photosFailure,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "@repo/ui/web/failure-toast";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "@repo/ui/web/icon-button";
import { PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "@repo/ui/web/picker";
import { Choice } from "@repo/ui/web/segments";
import { MoreSentinel } from "../ui/more-sentinel";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Skeleton, SkeletonLine } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { AudienceLine } from "./audience-line";
import {
  AddPhotoSquare,
  PHOTO_CORNER_CLASS,
  PHOTO_GRID_CLASS,
  PhotoSquare,
} from "./photo-square";
import { useAddToAlbum, type PickedUpload } from "./use-add-to-album";
import { clearFailure, errorToast } from "@repo/ui/web/toast";

/** A pick that was turned away, taken down by the next one that isn't. */
const PICK_REFUSED = "add-photos: pick refused";

type Source = "upload" | "channel";

const SOURCES = [
  { value: "upload", label: PHOTOS_COPY.upload },
  { value: "channel", label: PHOTOS_COPY.fromChannel },
] as const satisfies readonly { value: Source; label: string }[];

/** A picked file, with a local URL to draw it by until it is sent. */
type LocalUpload = PickedUpload & { key: string; previewUrl: string };

let uploadKeys = 0;

/**
 * Add photos (`spec/behavior/photos.md` § Screens; P3HAlbum's main action):
 * the album's pane turned to the add flow (`&panel=add`), its back crumb
 * going back to the album, since it holds a growing grid.
 * Two sources, as GroupMe's album and Google Photos' shared album offer
 * them: **Upload** (several at once, or dropped onto the pane) and
 * **Channel** (one of the channels the member reads, a locked one with its
 * lock, then its photos newest first, a page at a time, pressed to pick).
 * Picks from both are kept while the member switches between them, and the
 * header's one button adds them all, naming how many ("Add 12 photos"), up to
 * `ALBUM_ADD_MAX`. With photos from a locked channel, one line says who will
 * see them (`albumAudience`).
 *
 * While it sends, the picks dim in place and the button reads Uploading; a
 * refusal is said in the error toast and the picks stay to try again.
 */
export function AddPhotosPane({
  albumTitle,
  albumId,
  onBack,
  onDone,
  onClose,
}: {
  albumTitle: string;
  albumId: string;
  /** Back to the album without adding. */
  onBack: () => void;
  /** Added: back to the album, which now holds them. */
  onDone: () => void;
  onClose?: () => void;
}) {
  const [source, setSource] = useState<Source>("upload");
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  // Each picked channel photo, with the channel it was picked from.
  const [picks, setPicks] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [channelId, setChannelId] = useState<string | null>(null);
  const channels = useAlbumSourceChannels({
    enabled: source === "channel" || picks.size > 0,
  });
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const adder = useAddToAlbum();
  const count = uploads.length + picks.size;
  const busy = adder.pending;
  const audience = albumAudience({
    album: usePhotoAlbum(albumId).data,
    channels: channels.data,
    picks: [...picks.values()],
    uploads: uploads.length,
    showing: source === "channel" ? channelId : null,
  });

  // Each local URL is let go when its photo is, and all of them on close.
  const live = useRef(uploads);
  useEffect(() => {
    live.current = uploads;
  }, [uploads]);
  useEffect(
    () => () => {
      for (const upload of live.current) URL.revokeObjectURL(upload.previewUrl);
    },
    [],
  );

  // Said by hand, not kept in state: the same refusal twice is said twice.
  const refuse = (line: string) => errorToast({ line, track: PICK_REFUSED });

  function addFiles(files: readonly File[]) {
    if (busy) return;
    setFailure(null);
    const room = ALBUM_ADD_MAX - count;
    const accepted: LocalUpload[] = [];
    let skipped = false;
    let over = false;
    for (const file of files) {
      const inspected = inspectUploadFile("image", file);
      if (!inspected.ok) {
        skipped = true;
        continue;
      }
      if (accepted.length >= room) {
        over = true;
        break;
      }
      accepted.push({
        key: `upload-${(uploadKeys += 1)}`,
        file,
        contentType: inspected.contentType,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (accepted.length > 0) setUploads((current) => [...current, ...accepted]);
    if (over) refuse(PHOTOS_COPY.tooMany);
    else if (skipped) refuse(PHOTOS_COPY.skipped);
    else clearFailure(PICK_REFUSED);
  }

  function removeUpload(key: string) {
    if (busy) return;
    setUploads((current) =>
      current.filter((upload) => {
        if (upload.key !== key) return true;
        URL.revokeObjectURL(upload.previewUrl);
        return false;
      }),
    );
  }

  function togglePick(photo: ChannelPhoto, from: string) {
    if (busy) return;
    setFailure(null);
    if (!picks.has(photo.attachment_id) && count >= ALBUM_ADD_MAX) {
      refuse(PHOTOS_COPY.tooMany);
      return;
    }
    clearFailure(PICK_REFUSED);
    setPicks((current) => {
      const next = new Map(current);
      if (next.has(photo.attachment_id)) next.delete(photo.attachment_id);
      else next.set(photo.attachment_id, from);
      return next;
    });
  }

  async function commit() {
    if (count === 0 || busy) return;
    setFailure(null);
    try {
      await adder.run({
        albumId,
        uploads,
        chatAttachmentIds: [...picks.keys()],
        limitedToChannelId: audience.limitedToChannelId,
      });
      onDone();
    } catch (error) {
      setFailure(
        actionFailure(
          error,
          failureLine(error, PHOTOS_WRITE_FAILED.add, {
            serverWritesForMembers: true,
          }),
        ),
      );
    }
  }
  useFailureToast(failure, {
    track: "add-photos: failed",
    retry: () => void commit(),
  });

  return (
    <>
      <PaneHeader
        title={PHOTOS_COPY.addPhotos}
        back={{ to: albumTitle, onBack }}
        action={
          <Button
            label={busy ? PHOTOS_COPY.uploading : addPickedPhotosLabel(count)}
            track="add-photos: uploading"
            variant="main"
            pending={busy}
            unmet={count === 0 ? PHOTOS_COPY.addPhotos : null}
            onClick={() => void commit()}
          />
        }
        onClose={onClose}
      />
      <PaneBody
        aria-busy={busy || undefined}
        onDragOver={(event: DragEvent<HTMLDivElement>) => {
          if (event.dataTransfer.types.includes("Files"))
            event.preventDefault();
        }}
        onDrop={(event: DragEvent<HTMLDivElement>) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          setSource("upload");
          addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
          {PHOTOS_COPY.addPhotos}
        </p>
        <div className="fr:flex fr:self-start">
          <Choice
            label={PHOTOS_COPY.addPhotos}
            options={SOURCES}
            value={source}
            onChange={setSource}
          />
        </div>
        <div
          className={cn(busy && "fr:pointer-events-none fr:opacity-disabled")}
        >
          {source === "upload" ? (
            <div className="fr:flex fr:flex-col fr:gap-3">
              {audience.line ? (
                <AudienceLine>{audience.line}</AudienceLine>
              ) : null}
              <UploadPicks
                uploads={uploads}
                onFiles={addFiles}
                onRemove={removeUpload}
                busy={busy}
              />
            </div>
          ) : (
            <ChannelPicks
              channels={channels}
              channelId={channelId}
              onChannel={setChannelId}
              picks={picks}
              onToggle={togglePick}
              audience={audience.line}
            />
          )}
        </div>
      </PaneBody>
    </>
  );
}

/** Upload: the button where the first photo goes, then the picks. */
function UploadPicks({
  uploads,
  onFiles,
  onRemove,
  busy,
}: {
  uploads: readonly LocalUpload[];
  onFiles: (files: readonly File[]) => void;
  onRemove: (key: string) => void;
  busy: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <ul role="list" className={PHOTO_GRID_CLASS}>
      <li>
        <AddPhotoSquare
          label={PHOTOS_COPY.upload}
          disabled={busy}
          onClick={() => input.current?.click()}
        />
        <input
          ref={input}
          type="file"
          multiple
          accept={acceptAttribute("image")}
          className="fr:sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="album-upload-input"
          onChange={(event) => {
            onFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </li>
      {uploads.map((upload) => (
        <li key={upload.key}>
          <PhotoSquare photo={{ url: upload.previewUrl }}>
            <span className="fr:absolute fr:top-1 fr:right-1 fr:rounded-control fr:bg-scrim">
              <IconButton
                symbol="close"
                track="add-photos: Remove"
                label={`Remove ${upload.file.name}`}
                size="small"
                disabled={busy}
                onClick={() => onRemove(upload.key)}
              />
            </span>
          </PhotoSquare>
        </li>
      ))}
    </ul>
  );
}

/** Channel: the channel, then its photos to press, a page at a time. */
function ChannelPicks({
  channels,
  channelId,
  onChannel,
  picks,
  onToggle,
  audience,
}: {
  channels: ReturnType<typeof useAlbumSourceChannels>;
  channelId: string | null;
  onChannel: (channelId: string) => void;
  picks: ReadonlyMap<string, string>;
  onToggle: (photo: ChannelPhoto, from: string) => void;
  /** Who will see what is picked from a locked channel. */
  audience: string | null;
}) {
  if (channels.isError && !channels.data) {
    return <EmptyLine line={describeLoadFailure(channels.error)} />;
  }
  if (!channels.data) {
    return (
      <Skeleton label={PHOTOS_COPY.pickChannel}>
        <SkeletonLine width="medium" />
      </Skeleton>
    );
  }
  const listed = channels.data;
  if (listed.length === 0) return <EmptyLine line={PHOTOS_COPY.noChannels} />;
  const channel = listed.find((each) => each.id === channelId);
  const options = [...listed]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((each) => {
      const mark = each.locked ? "lock" : "channel";
      return {
        value: each.id,
        label: each.name,
        lead: (
          <Symbol name={mark} size="small" className="fr:text-text-muted" />
        ),
      };
    });
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-3.5 fr:gap-y-2">
        <Picker
          label={PHOTOS_COPY.pickChannel}
          placeholder={PHOTOS_COPY.pickChannel}
          options={options}
          value={channel?.id ?? null}
          onChange={onChannel}
        />
        {audience ? (
          <AudienceLine lock={!channel?.locked}>{audience}</AudienceLine>
        ) : null}
      </div>
      {channel ? (
        <ChannelPhotoGrid
          key={channel.id}
          channelId={channel.id}
          picks={picks}
          onToggle={(photo) => onToggle(photo, channel.id)}
        />
      ) : null}
    </div>
  );
}

function ChannelPhotoGrid({
  channelId,
  picks,
  onToggle,
}: {
  channelId: string;
  picks: ReadonlyMap<string, string>;
  onToggle: (photo: ChannelPhoto) => void;
}) {
  const photosQuery = useChannelPhotos(channelId);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = photosQuery;
  if (photosQuery.isPending) return <SquaresSkeleton />;
  if (photosQuery.isError && !photosQuery.data) {
    return (
      <EmptyLine
        line={photosFailure(
          PHOTOS_COPY.channelPhotosLoadFailed,
          errorCopy(photosQuery.error),
        )}
      />
    );
  }
  const photos = photosQuery.data.pages.flatMap((page) => page.photos);
  if (photos.length === 0)
    return <EmptyLine line={PHOTOS_COPY.noChannelPhotos} />;
  const more = () => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  };
  return (
    <>
      <ul role="list" className={PHOTO_GRID_CLASS}>
        {photos.map((photo, index) => {
          const picked = picks.has(photo.attachment_id);
          return (
            <li key={photo.attachment_id}>
              <button
                type="button"
                aria-pressed={picked}
                aria-label={MESSAGE_WORDS.showPhoto(index + 1, photos.length)}
                onClick={() => onToggle(photo)}
                className={cn(
                  "fr:block fr:w-full fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0",
                  PHOTO_CORNER_CLASS,
                  FOCUS_CLASS,
                )}
              >
                <PhotoSquare
                  photo={photo}
                  className={
                    picked
                      ? "fr:outline-2 fr:-outline-offset-2 fr:outline-accent-primary fr:outline-solid"
                      : undefined
                  }
                >
                  <PickMark picked={picked} />
                </PhotoSquare>
              </button>
            </li>
          );
        })}
      </ul>
      {isFetchingNextPage ? <SquaresSkeleton count={6} /> : null}
      {hasNextPage ? <MoreSentinel key={photos.length} onReach={more} /> : null}
    </>
  );
}

/** The pick's mark, as Google Photos' check: filled when picked, a ring when not. */
function PickMark({ picked }: { picked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:absolute fr:top-1.5 fr:right-1.5 fr:flex fr:size-icon fr:items-center fr:justify-center fr:rounded-full fr:border",
        picked
          ? "fr:border-accent-primary fr:bg-accent-primary fr:text-accent-on-primary"
          : "fr:border-line-strong fr:bg-scrim",
      )}
    >
      {picked ? <Symbol name="check" size="small" /> : null}
    </span>
  );
}

/** Squares standing in for photos while they load. */
export function SquaresSkeleton({ count = 12 }: { count?: number }): ReactNode {
  return (
    <ul role="list" aria-hidden="true" className={PHOTO_GRID_CLASS}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>
          <span
            className={cn(
              "fr:block fr:aspect-square fr:w-full fr:bg-fill-active",
              PHOTO_CORNER_CLASS,
            )}
          />
        </li>
      ))}
    </ul>
  );
}
