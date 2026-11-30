"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
} from "react";
import { Check, Plus, X } from "lucide-react";
import {
  useAlbumSourceChannels,
  useChannelPhotos,
  type AlbumSourceChannel,
  type ChannelPhoto,
} from "@repo/hooks";
import { describeLoadFailure, errorCopy } from "@repo/hooks/error-copy";
import {
  ALBUM_ADD_MAX,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  acceptAttribute,
  addPickedPhotosLabel,
  inspectUploadFile,
  photosFailure,
} from "@repo/validation";
import {
  Panel,
  PanelBody,
  PanelContent,
  PanelHeader,
} from "@/components/shared/panel";
import { InlineNote } from "@/components/shared/inline-note";
import { MoreRowsSentinel } from "@/components/shared/more-rows-sentinel";
import { SearchablePicker } from "@/components/shared/searchable-picker";
import { FieldError } from "@/components/shared/short-form";
import { Button } from "@/components/ui/button";
import { FOCUS_RING } from "@/components/ui/focus";
import { IconButton } from "@/components/ui/icon-button";
import { SegmentedChoice } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";
import { PhotoSquare } from "./photo-tile";
import { PHOTO_GRID_CLASS, PhotoSquaresSkeleton } from "./photos-skeleton";
import { useAddToAlbum, type PickedUpload } from "./use-add-to-album";

type Source = "upload" | "channel";

const SOURCES = [
  { value: "upload", label: PHOTOS_COPY.upload },
  { value: "channel", label: PHOTOS_COPY.fromChannel },
] as const satisfies readonly { value: Source; label: string }[];

/** A picked file, with a local URL to draw it by until it is sent. */
type LocalUpload = PickedUpload & { key: string; previewUrl: string };

let uploadKeys = 0;

/**
 * Add photos to an album (`spec/behavior/photos.md` § Screens): docked in
 * place of the album with a back arrow to it, since it holds a growing grid
 * (rulebook § 2, "Big things are big"). Two sources, as GroupMe's album and
 * Google Photos' shared album offer them: **Upload** (several at once, or
 * dropped onto the panel) and **From a channel** (a channel the whole
 * chapter reads, then its photos newest first, tapped to select). Picks from
 * both are kept while the member switches between them, and the header's
 * one button adds them all, naming how many ("Add 12 photos").
 *
 * While it sends, the picks dim in place and the button reads Uploading; a
 * refusal is said in one line at the top and the picks stay to try again.
 */
export function AddPhotosPanel({
  album,
  open,
  onClose,
}: {
  album: { id: string; title: string } | null;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Panel
      open={open && album !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      docked
      backLabel={album ? `Back to ${album.title}` : "Back"}
    >
      {album ? (
        <PanelContent aria-describedby={undefined}>
          <AddPhotosForm key={album.id} albumId={album.id} onDone={onClose} />
        </PanelContent>
      ) : null}
    </Panel>
  );
}

function AddPhotosForm({
  albumId,
  onDone,
}: {
  albumId: string;
  onDone: () => void;
}) {
  const [source, setSource] = useState<Source>("upload");
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const [picks, setPicks] = useState<ReadonlyMap<string, ChannelPhoto>>(
    () => new Map(),
  );
  const [channel, setChannel] = useState<AlbumSourceChannel | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const adder = useAddToAlbum();
  const count = uploads.length + picks.size;
  const busy = adder.pending;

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

  function addFiles(files: readonly File[]) {
    if (busy) return;
    setProblem(null);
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
    if (over) setProblem(PHOTOS_COPY.tooMany);
    else if (skipped) setProblem(PHOTOS_COPY.skipped);
  }

  function removeUpload(key: string) {
    setUploads((current) =>
      current.filter((upload) => {
        if (upload.key !== key) return true;
        URL.revokeObjectURL(upload.previewUrl);
        return false;
      }),
    );
  }

  function togglePick(photo: ChannelPhoto) {
    if (busy) return;
    setProblem(null);
    if (!picks.has(photo.attachment_id) && count >= ALBUM_ADD_MAX) {
      setProblem(PHOTOS_COPY.tooMany);
      return;
    }
    setPicks((current) => {
      const next = new Map(current);
      if (next.has(photo.attachment_id)) next.delete(photo.attachment_id);
      else next.set(photo.attachment_id, photo);
      return next;
    });
  }

  async function commit() {
    if (count === 0 || busy) return;
    setProblem(null);
    try {
      await adder.run({
        albumId,
        uploads,
        chatAttachmentIds: [...picks.keys()],
      });
      onDone();
    } catch (error) {
      setProblem(
        photosFailure(
          PHOTOS_WRITE_FAILED.add,
          errorCopy(error, undefined, { serverWritesForMembers: true }),
        ),
      );
    }
  }

  return (
    <>
      <PanelHeader
        actions={
          <Button
            type="button"
            size="sm"
            disabled={count === 0 || busy}
            onClick={() => void commit()}
          >
            {busy ? PHOTOS_COPY.uploading : addPickedPhotosLabel(count)}
          </Button>
        }
      >
        {PHOTOS_COPY.addPhotos}
      </PanelHeader>
      <PanelBody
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
        <SegmentedChoice
          label={PHOTOS_COPY.addPhotos}
          options={SOURCES}
          value={source}
          onChange={setSource}
          disabled={busy}
          className="self-start"
        />
        {problem ? <FieldError>{problem}</FieldError> : null}
        <div className={cn(busy && "pointer-events-none opacity-50")}>
          {source === "upload" ? (
            <UploadPicks
              uploads={uploads}
              onFiles={addFiles}
              onRemove={removeUpload}
            />
          ) : (
            <ChannelPicks
              channel={channel}
              onChannel={setChannel}
              picks={picks}
              onToggle={togglePick}
            />
          )}
        </div>
      </PanelBody>
    </>
  );
}

/** The Upload source: the button where the first photo goes, then the picks. */
function UploadPicks({
  uploads,
  onFiles,
  onRemove,
}: {
  uploads: readonly LocalUpload[];
  onFiles: (files: readonly File[]) => void;
  onRemove: (key: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <ul role="list" className={PHOTO_GRID_CLASS}>
      <li>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={cn(
            "flex aspect-square w-full flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-control-edge text-sm font-semibold text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground",
            FOCUS_RING,
          )}
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
          {PHOTOS_COPY.upload}
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept={acceptAttribute("image")}
          className="sr-only"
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
        <li key={upload.key} className="relative">
          <PhotoSquare
            photo={{
              url: upload.previewUrl,
              preview_url: null,
              thumbhash: null,
            }}
          />
          <IconButton
            label={`Remove ${upload.file.name}`}
            onClick={() => onRemove(upload.key)}
            className="absolute right-1 top-1 bg-black/55 text-white hover:bg-black/70 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}

/** From a channel: the channel, then its photos to tap, a page at a time. */
function ChannelPicks({
  channel,
  onChannel,
  picks,
  onToggle,
}: {
  channel: AlbumSourceChannel | null;
  onChannel: (channel: AlbumSourceChannel) => void;
  picks: ReadonlyMap<string, ChannelPhoto>;
  onToggle: (photo: ChannelPhoto) => void;
}) {
  const channels = useAlbumSourceChannels();
  const items = [...(channels.data ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  if (channels.isError && !channels.data) {
    return <InlineNote>{describeLoadFailure(channels.error)}</InlineNote>;
  }
  if (channels.data && items.length === 0) {
    return <InlineNote>{PHOTOS_COPY.noChannels}</InlineNote>;
  }
  return (
    <div className="space-y-3">
      <SearchablePicker<AlbumSourceChannel>
        align="start"
        label={PHOTOS_COPY.pickChannel}
        placeholder={PHOTOS_COPY.findChannel}
        items={items}
        nameOf={(item) => item.name}
        keyOf={(item) => item.id}
        itemClassName="px-2 py-1.5 text-sm"
        renderItem={(item) => (
          <span className="block truncate">#{item.name}</span>
        )}
        status={channels.isPending ? PHOTOS_COPY.pickChannel : undefined}
        onPick={onChannel}
        trigger={
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="max-w-full"
          >
            <span className="truncate">
              {channel ? `#${channel.name}` : PHOTOS_COPY.pickChannel}
            </span>
          </Button>
        }
      />
      {channel ? (
        <ChannelPhotoGrid
          key={channel.id}
          channelId={channel.id}
          picks={picks}
          onToggle={onToggle}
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
  picks: ReadonlyMap<string, ChannelPhoto>;
  onToggle: (photo: ChannelPhoto) => void;
}) {
  const photosQuery = useChannelPhotos(channelId);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = photosQuery;
  const more = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  if (photosQuery.isPending) return <PhotoSquaresSkeleton />;
  if (photosQuery.isError && !photosQuery.data) {
    return (
      <InlineNote>
        {photosFailure(
          PHOTOS_COPY.channelPhotosLoadFailed,
          errorCopy(photosQuery.error),
        )}
      </InlineNote>
    );
  }
  const photos = photosQuery.data.pages.flatMap((page) => page.photos);
  if (photos.length === 0) {
    return <InlineNote>{PHOTOS_COPY.noChannelPhotos}</InlineNote>;
  }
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
                aria-label={`Photo ${index + 1}`}
                onClick={() => onToggle(photo)}
                className={cn("block w-full rounded-md", FOCUS_RING)}
              >
                <PhotoSquare
                  photo={photo}
                  className={cn(
                    "transition-[outline-color,opacity]",
                    picked
                      ? "outline outline-2 -outline-offset-2 outline-primary"
                      : "hover:opacity-90",
                  )}
                >
                  {/* The mark shows the pick (P4.6), as Google Photos'
                      check does: filled when picked, an empty ring when not. */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full border",
                      picked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-white/80 bg-black/30",
                    )}
                  >
                    {picked ? <Check className="h-3.5 w-3.5" /> : null}
                  </span>
                </PhotoSquare>
              </button>
            </li>
          );
        })}
        {isFetchingNextPage
          ? Array.from({ length: 6 }, (_, index) => (
              <li key={`more-${index}`} aria-hidden="true">
                <span className="block aspect-square w-full rounded-md bg-surface-1" />
              </li>
            ))
          : null}
      </ul>
      {hasNextPage ? (
        <MoreRowsSentinel key={photos.length} onReach={more} />
      ) : null}
    </>
  );
}
