"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { isViewableImage } from "@repo/chat-core/attachments";
import type { PhotoBurst } from "@repo/chat-core/photo-burst";
import {
  useAddAlbumPhotos,
  useCreatePhotoAlbum,
  useMessagesAttachments,
  type MessageAttachment,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  ALBUM_ADD_MAX,
  ALBUM_OFFER_WORDS,
  ALBUM_TITLE_MAX_LENGTH,
  CONTROL_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  photoCountLabel,
  photosFailure,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";

/**
 * The album offer under a burst of your own photos (#6462,
 * `spec/behavior/photos.md` § The offer after a burst). No board draws it:
 * it is one quiet line at the conversation's density, built like the line
 * under a message that didn't send (two small buttons), with a close. It is
 * never automatic and never comes back once dismissed. Google Photos offers
 * an album the same way after a share, and GroupMe keeps a chat's photos as
 * albums.
 */

/** What a row needs to draw the offer under its message. */
export type AlbumOfferKit = {
  /** Opens the dialog below with the burst's photos. */
  onMake: () => void;
  /** Turns the channel's own album on; `null` without `channels:manage`. */
  onKeep: (() => void) | null;
  /** The channel's album is being turned on. */
  keeping: boolean;
  onDismiss: () => void;
};

export function AlbumOfferLine({ offer }: { offer: AlbumOfferKit }) {
  return (
    <div className="fr:mt-1.5 fr:flex fr:flex-wrap fr:items-center fr:gap-2">
      <Button size="small" variant="quiet" onClick={offer.onMake}>
        {ALBUM_OFFER_WORDS.make}
      </Button>
      {offer.onKeep ? (
        <Button
          size="small"
          variant="quiet"
          pending={offer.keeping}
          onClick={offer.onKeep}
        >
          {ALBUM_OFFER_WORDS.keep}
        </Button>
      ) : null}
      <IconButton
        size="small"
        label={ALBUM_OFFER_WORDS.dismiss}
        onClick={offer.onDismiss}
      >
        <X aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/**
 * The album already made for a burst whose photos haven't joined it yet,
 * by the burst's key. Kept outside the dialog, so closing it after a failed
 * add and opening it again adds to that album and never makes a second.
 */
const madeFor = new Map<string, { id: string; title: string }>();

/** The most photos the dialog draws before it counts the rest. */
const TILES_SHOWN = 10;

/**
 * Make an album from a burst: the photos, one title, Create album. Today's New
 * album and Add photos are legacy screens the new tree can't open, so this
 * asks the same two things of the API they do: make the album, then add the
 * chat photos to it by their attachment ids.
 */
export function MakeAlbumDialog({
  channelId,
  burst,
  onClose,
  onMade,
}: {
  channelId: string;
  /** The burst being made into an album; `null` keeps the dialog shut. */
  burst: PhotoBurst | null;
  onClose: () => void;
  onMade: (album: { id: string; title: string }) => void;
}) {
  return (
    <Dialog
      open={burst !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={PHOTOS_COPY.newAlbum}
    >
      {/* Mounted while open, so each opening starts with an empty title. */}
      {burst ? (
        <MakeAlbumForm
          channelId={channelId}
          burst={burst}
          onClose={onClose}
          onMade={onMade}
        />
      ) : null}
    </Dialog>
  );
}

function MakeAlbumForm({
  channelId,
  burst,
  onClose,
  onMade,
}: {
  channelId: string;
  burst: PhotoBurst;
  onClose: () => void;
  onMade: (album: { id: string; title: string }) => void;
}) {
  const files = useMessagesAttachments(channelId, burst.messageIds, true);
  const photos = files.data?.filter((file) =>
    isViewableImage(file.content_type),
  );
  const create = useCreatePhotoAlbum();
  const add = useAddAlbumPhotos();
  // The album once it is made: a failed add tries again into this one,
  // never into a second album.
  const [made, setMade] = useState(() => madeFor.get(burst.key) ?? null);
  const [title, setTitle] = useState(made?.title ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const busy = create.isPending || add.isPending;
  const name = title.trim();
  const sent = photos?.slice(0, ALBUM_ADD_MAX) ?? [];

  const make = async () => {
    if (busy || sent.length === 0) return;
    setProblem(null);
    let album = made;
    if (!album) {
      if (!name) return;
      try {
        const created = await create.mutateAsync(name);
        album = { id: created.id, title: created.title };
        madeFor.set(burst.key, album);
        setMade(album);
      } catch (error) {
        setProblem(photosFailure(PHOTOS_WRITE_FAILED.create, errorCopy(error)));
        return;
      }
    }
    try {
      await add.mutateAsync({
        albumId: album.id,
        chat_attachment_ids: sent.map((photo) => photo.id),
      });
    } catch (error) {
      setProblem(photosFailure(ALBUM_OFFER_WORDS.addFailed, errorCopy(error)));
      return;
    }
    madeFor.delete(burst.key);
    onMade(album);
  };

  const unmet = files.isError
    ? ALBUM_OFFER_WORDS.photosLoadFailed
    : !made && !name
      ? ALBUM_OFFER_WORDS.needsTitle
      : null;

  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void make();
      }}
    >
      <Tiles
        photos={photos}
        count={burst.photoCount}
        failed={files.isError && !photos}
      />
      {photos && photos.length > ALBUM_ADD_MAX ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {ALBUM_OFFER_WORDS.firstOnly}
        </p>
      ) : null}
      <Field label={PHOTOS_COPY.albumTitle}>
        <TextField
          size="small"
          value={title}
          maxLength={ALBUM_TITLE_MAX_LENGTH}
          placeholder={PHOTOS_COPY.titlePlaceholder}
          // Made: the album has its name, and the press left only adds.
          disabled={made !== null}
          autoFocus
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      {problem ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {problem}
        </p>
      ) : null}
      <div className="fr:flex fr:justify-end fr:gap-2">
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={unmet}
          pending={busy || (!photos && !files.isError)}
        >
          {made ? ALBUM_OFFER_WORDS.tryAgain : PHOTOS_COPY.createAlbum}
        </Button>
      </div>
    </form>
  );
}

const TILE_CLASS =
  "fr:size-16 fr:shrink-0 fr:overflow-hidden fr:rounded-tile fr:border fr:border-line fr:bg-fill-active";

/** The burst's photos as small squares, named once by how many there are. */
function Tiles({
  photos,
  count,
  failed,
}: {
  /** `undefined` while they are read. */
  photos: MessageAttachment[] | undefined;
  /** How many the messages say they carry, for the shape while reading. */
  count: number;
  failed: boolean;
}) {
  if (failed) {
    return (
      <p className="fr:m-0 fr:text-meta fr:text-bad">
        {ALBUM_OFFER_WORDS.photosLoadFailed}
      </p>
    );
  }
  const total = photos?.length ?? count;
  // Past the last tile, the rest are counted on it.
  const drawn = total > TILES_SHOWN ? TILES_SHOWN - 1 : total;
  return (
    <ul
      aria-label={photoCountLabel(total)}
      aria-busy={photos ? undefined : true}
      className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-1.5 fr:p-0"
    >
      {Array.from({ length: drawn }, (_, index) => {
        const photo = photos?.[index];
        return (
          <li key={photo?.id ?? index} className={TILE_CLASS}>
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL that expires within the hour; Next's optimiser would cache it past that.
              <img
                src={photo.preview_url || photo.download_url}
                alt=""
                className="fr:block fr:size-full fr:object-cover"
              />
            ) : null}
          </li>
        );
      })}
      {total > drawn ? (
        <li
          className={`${TILE_CLASS} fr:flex fr:items-center fr:justify-center fr:text-label fr:font-semibold fr:text-text-muted`}
        >
          +{total - drawn}
        </li>
      ) : null}
    </ul>
  );
}
