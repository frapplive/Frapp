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
import { useStillHere } from "@repo/hooks/still-here";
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
  addedPhotosLine,
  inspectUploadFile,
  photosFailure,
  photosNotAddedLine,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "@repo/ui/web/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "@repo/ui/web/picker";
import { Choice } from "@repo/ui/web/segments";
import { MoreSentinel } from "../ui/more-sentinel";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Skeleton, SkeletonLine } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { AudienceLine } from "@repo/ui/web/audience-line";
import { ChoiceMark } from "@repo/ui/web/choice-mark";
import { PhotoSquare } from "@repo/ui/web/photo-square";
import { DraftRestored } from "@repo/ui/web/unsaved-guard";
import { useLeaveFiles } from "../ui/use-leave-files";
import {
  AddPhotoSquare,
  AlbumImage,
  PHOTO_CORNER_CLASS,
  PhotoGrid,
} from "./album-image";
import {
  bothPicks,
  countPicks,
  useAlbumAdds,
  useDropGoneAlbumAdds,
  type AlbumPicks,
  type LocalUpload,
} from "./album-adds";
import { useAddToAlbum } from "./use-add-to-album";
import { clearFailure, errorToast, toast } from "@repo/ui/web/toast";

/** A pick that was turned away, taken down by the next one that isn't. */
const PICK_REFUSED = "add-photos: pick refused";
/** Photos that didn't reach the album, taken down as they are sent again. */
const ADD_FAILED = "add-photos: failed";

/** Lets go of what was picked for an album that isn't among `albums`. */
export function useDropGoneAlbums(albums: readonly string[] | null): void {
  useDropGoneAlbumAdds(albums, () => clearFailure(ADD_FAILED));
}

type Source = "upload" | "channel";

const SOURCES = [
  { value: "upload", label: PHOTOS_COPY.upload },
  { value: "channel", label: PHOTOS_COPY.fromChannel },
] as const satisfies readonly { value: Source; label: string }[];

let uploadKeys = 0;

/**
 * Add photos (`spec/behavior/photos.md` § Screens; P3HAlbum's main action):
 * a pane in the album's place (`&panel=add`), with an arrow back to the
 * album, since it holds a growing grid.
 * Two sources, as GroupMe's album and Google Photos' shared album offer
 * them: **Upload** (several at once, or dropped onto the pane) and
 * **Channel** (one of the channels the member reads, a locked one with its
 * lock, then its photos newest first, a page at a time, pressed to pick).
 * Picks from both are kept while the member switches between them, and the
 * header's one button adds them all, naming how many ("Add 12 photos"), up to
 * `ALBUM_ADD_MAX`. With photos from a locked channel, one line says who will
 * see them (`albumAudience`).
 *
 * Left before they are added, the picks are kept for this album while the app
 * is open, as a form's draft is; only the X lets them go, and asks first.
 *
 * Sending outlives the pane (`album-adds.ts`). What is on its way is dimmed,
 * here or come back to, and what is picked meanwhile waits for the next
 * press. The member goes to the album once it lands only from the pane they
 * pressed Add in, with nothing more picked; anywhere else a toast says so. A
 * refusal is said in the error toast wherever they are, and what didn't go in
 * is here to try again, alone when the rest did.
 */
export function AddPhotosPane({
  albumTitle,
  albumId,
  onBack,
  onDone,
}: {
  albumTitle: string;
  albumId: string;
  /** Back to the album without adding. */
  onBack: () => void;
  /** Added: back to the album, which now holds them. */
  onDone: () => void;
}) {
  const [source, setSource] = useState<Source>("upload");
  const { adds, picked, going } = useAlbumAdds(albumId);
  const { uploads, picks } = picked;
  const shown = going ? bothPicks(going, picked) : picked;
  const [channelId, setChannelId] = useState<string | null>(null);
  const channels = useAlbumSourceChannels({
    enabled: source === "channel" || shown.picks.size > 0,
  });
  const addToAlbum = useAddToAlbum();
  const count = countPicks(picked);
  const busy = going !== null;
  const [restored, setRestored] = useState(count > 0 && !busy);
  const here = useStillHere();
  const audience = albumAudience({
    album: usePhotoAlbum(albumId).data,
    channels: channels.data,
    picks: [...shown.picks.values()],
    uploads: shown.uploads.length,
    showing: source === "channel" ? channelId : null,
  });

  const drop = () => {
    setRestored(false);
    clearFailure(ADD_FAILED);
    adds.discard();
  };
  const leaving = useLeaveFiles({
    unsent: count > 0 && !busy,
    sending: busy,
    onDrop: drop,
  });

  // Said by hand, not kept in state: the same refusal twice is said twice.
  const refuse = (line: string) => errorToast({ line, track: PICK_REFUSED });

  function addFiles(files: readonly File[]) {
    clearFailure(ADD_FAILED);
    const room = ALBUM_ADD_MAX - countPicks(shown);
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
      });
    }
    if (accepted.length > 0) {
      adds.change((now) => ({
        ...now,
        uploads: [...now.uploads, ...accepted],
      }));
    }
    if (over) refuse(PHOTOS_COPY.tooMany);
    else if (skipped) refuse(PHOTOS_COPY.skipped);
    else clearFailure(PICK_REFUSED);
  }

  function removeUpload(key: string) {
    adds.change((now) => ({
      ...now,
      uploads: now.uploads.filter((upload) => upload.key !== key),
    }));
  }

  function togglePick(photo: ChannelPhoto, from: string) {
    if (going?.picks.has(photo.attachment_id)) return;
    clearFailure(ADD_FAILED);
    if (!picks.has(photo.attachment_id) && countPicks(shown) >= ALBUM_ADD_MAX) {
      refuse(PHOTOS_COPY.tooMany);
      return;
    }
    clearFailure(PICK_REFUSED);
    adds.change((now) => {
      const next = new Map(now.picks);
      if (next.has(photo.attachment_id)) next.delete(photo.attachment_id);
      else next.set(photo.attachment_id, from);
      return { ...now, picks: next };
    });
  }

  /** Sends what is picked, or what was just refused `again`. */
  async function commit(again?: AlbumPicks) {
    setRestored(false);
    clearFailure(ADD_FAILED);
    const run = await adds.start(
      (sent, stopped) =>
        addToAlbum(
          {
            albumId,
            uploads: sent.uploads,
            chatAttachmentIds: [...sent.picks.keys()],
            limitedToChannelId: audience.limitedToChannelId,
          },
          stopped,
        ),
      again,
    );
    if (!run) return;
    const { added, refused, left } = run;
    if (refused) {
      errorToast({
        line: failureLine(
          refused.why,
          // Some of a send reads by how many: the rest of it is in.
          added > 0
            ? photosNotAddedLine(countPicks(refused.picks))
            : PHOTOS_WRITE_FAILED.add,
          { serverWritesForMembers: true },
        ),
        track: ADD_FAILED,
        retry: refused.retryable ? () => void commit(refused.picks) : undefined,
      });
    } else if (here.current && left === 0) {
      onDone();
    } else {
      toast({ line: addedPhotosLine(added), track: "add-photos: added" });
    }
  }

  return (
    <Pane aria-label={PHOTOS_COPY.addPhotos}>
      <PaneHeader
        title={PHOTOS_COPY.addPhotos}
        back={{ to: albumTitle, onBack }}
        onLeave={leaving.onLeave}
        action={
          <Button
            label={busy ? PHOTOS_COPY.uploading : addPickedPhotosLabel(count)}
            track="add-photos: uploading"
            variant="main"
            pending={busy}
            unmet={count === 0 && !busy ? PHOTOS_COPY.addPhotos : null}
            onClick={() => void commit()}
          />
        }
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
        {restored && count > 0 ? <DraftRestored onDiscard={drop} /> : null}
        <div className="fr:flex fr:self-start">
          <Choice
            label={PHOTOS_COPY.addPhotos}
            options={SOURCES}
            value={source}
            onChange={setSource}
          />
        </div>
        {source === "upload" ? (
          <div className="fr:flex fr:flex-col fr:gap-3">
            {audience.line ? (
              <AudienceLine>{audience.line}</AudienceLine>
            ) : null}
            <UploadPicks
              going={going?.uploads ?? []}
              uploads={uploads}
              onFiles={addFiles}
              onRemove={removeUpload}
            />
          </div>
        ) : (
          <ChannelPicks
            channels={channels}
            channelId={channelId}
            onChannel={setChannelId}
            going={going?.picks ?? NONE_GOING}
            picks={picks}
            onToggle={togglePick}
            audience={audience.line}
          />
        )}
      </PaneBody>
      {leaving.dialog}
    </Pane>
  );
}

const NONE_GOING: ReadonlyMap<string, string> = new Map();

/** A photo on its way to the album: there, and not to be changed. */
const GOING_CLASS = "fr:pointer-events-none fr:opacity-disabled";

/**
 * Upload: the button where the first photo goes, then what is on its way and
 * the picks.
 */
function UploadPicks({
  going,
  uploads,
  onFiles,
  onRemove,
}: {
  going: readonly LocalUpload[];
  uploads: readonly LocalUpload[];
  onFiles: (files: readonly File[]) => void;
  onRemove: (key: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <PhotoGrid>
      <li>
        <AddPhotoSquare
          label={PHOTOS_COPY.upload}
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
      {going.map((upload) => (
        <li key={upload.key} className={GOING_CLASS}>
          <PhotoSquare picture={<LocalPicture file={upload.file} />}>
            <span className="fr:sr-only">
              {`${upload.file.name}, ${PHOTOS_COPY.uploading}`}
            </span>
          </PhotoSquare>
        </li>
      ))}
      {uploads.map((upload) => (
        <li key={upload.key}>
          <PhotoSquare picture={<LocalPicture file={upload.file} />}>
            <span className="fr:absolute fr:top-1 fr:right-1 fr:rounded-control fr:bg-scrim">
              <IconButton
                symbol="close"
                track="add-photos: Remove"
                label={`Remove ${upload.file.name}`}
                size="small"
                onClick={() => onRemove(upload.key)}
              />
            </span>
          </PhotoSquare>
        </li>
      ))}
    </PhotoGrid>
  );
}

/** A picked photo drawn from this device, its local address freed with it. */
function LocalPicture({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const made = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- made and freed together
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return url ? <AlbumImage photo={{ url }} /> : null;
}

/** Channel: the channel, then its photos to press, a page at a time. */
function ChannelPicks({
  channels,
  channelId,
  onChannel,
  going,
  picks,
  onToggle,
  audience,
}: {
  channels: ReturnType<typeof useAlbumSourceChannels>;
  channelId: string | null;
  onChannel: (channelId: string) => void;
  going: ReadonlyMap<string, string>;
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
          going={going}
          picks={picks}
          onToggle={(photo) => onToggle(photo, channel.id)}
        />
      ) : null}
    </div>
  );
}

function ChannelPhotoGrid({
  channelId,
  going,
  picks,
  onToggle,
}: {
  channelId: string;
  going: ReadonlyMap<string, string>;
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
      <PhotoGrid>
        {photos.map((photo, index) => {
          const sending = going.has(photo.attachment_id);
          const picked = sending || picks.has(photo.attachment_id);
          return (
            <li
              key={photo.attachment_id}
              className={sending ? GOING_CLASS : undefined}
            >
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
                  picture={<AlbumImage photo={photo} />}
                  picked={picked}
                >
                  <span className="fr:absolute fr:top-1.5 fr:right-1.5">
                    <ChoiceMark shape="round" on="photo" checked={picked} />
                  </span>
                </PhotoSquare>
              </button>
            </li>
          );
        })}
      </PhotoGrid>
      {isFetchingNextPage ? <SquaresSkeleton count={6} /> : null}
      {hasNextPage ? <MoreSentinel key={photos.length} onReach={more} /> : null}
    </>
  );
}

/** Squares standing in for photos while they load. */
export function SquaresSkeleton({ count = 12 }: { count?: number }): ReactNode {
  return (
    <PhotoGrid aria-hidden="true">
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
    </PhotoGrid>
  );
}
