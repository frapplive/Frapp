"use client";

import type { PhotoBurst } from "@repo/chat-core/photo-burst";
import {
  useMakeAlbumForm,
  type AlbumOfferKit,
  type AlbumTiles,
} from "@repo/hooks/use-photo-burst-offer";
import {
  ALBUM_OFFER_WORDS,
  ALBUM_TITLE_MAX_LENGTH,
  CONTROL_WORDS,
  PHOTOS_COPY,
  photoCountLabel,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { Symbol } from "@repo/ui/web/symbol";
import { AudienceLine } from "../photos/audience-line";

/**
 * The album offer under a burst of your own photos (#6462,
 * `spec/behavior/photos.md` § The offer after a burst). No board draws it:
 * it is one quiet line at the conversation's density, built like the line
 * under a message that didn't send (two small buttons), with a close. It is
 * never automatic and never comes back once dismissed. Google Photos offers
 * an album the same way after a share, and GroupMe keeps a chat's photos as
 * albums.
 */

export type { AlbumOfferKit };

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
        <Symbol name="close" />
      </IconButton>
    </div>
  );
}

/** The most photos the dialog draws before it counts the rest. */
const TILES_SHOWN = 10;

/**
 * Make an album from a burst: the photos, one title, Create album. The burst's
 * photos are already picked, so this asks the API what Photos' New album and
 * Add photos do in one dialog: make the album, then add the chat photos to it
 * by their attachment ids.
 */
export function MakeAlbumDialog({
  channelId,
  channelName,
  burst,
  onClose,
  onMade,
}: {
  channelId: string;
  channelName: string;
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
          channelName={channelName}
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
  channelName,
  burst,
  onClose,
  onMade,
}: {
  channelId: string;
  channelName: string;
  burst: PhotoBurst;
  onClose: () => void;
  onMade: (album: { id: string; title: string }) => void;
}) {
  // Shared with the phone's dialog: the photos, the title, the two
  // requests, and the album kept for a retry (`useMakeAlbumForm`).
  const form = useMakeAlbumForm({
    channelId,
    channelName,
    burst,
    tilesShown: TILES_SHOWN,
    onMade,
  });
  useFailureToast(form.failure, {
    track: "Album from chat photos: failed",
    retry: () => void form.submit(),
  });

  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.submit();
      }}
    >
      <Tiles tiles={form.tiles} failed={form.filesFailed} />
      {form.overLimit ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {ALBUM_OFFER_WORDS.firstOnly}
        </p>
      ) : null}
      {form.line ? <AudienceLine>{form.line}</AudienceLine> : null}
      <Field label={PHOTOS_COPY.albumTitle}>
        <TextField
          size="base"
          value={form.title}
          maxLength={ALBUM_TITLE_MAX_LENGTH}
          placeholder={PHOTOS_COPY.titlePlaceholder}
          // Made: the album has its name, and the press left only adds.
          disabled={form.made}
          autoFocus
          onChange={(event) => form.setTitle(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:justify-end fr:gap-2">
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          track="album-offer: press words"
          type="submit"
          variant="main"
          unmet={form.unmet}
          pending={form.pending}
        >
          {form.pressWords}
        </Button>
      </div>
    </form>
  );
}

const TILE_CLASS =
  "fr:size-16 fr:shrink-0 fr:overflow-hidden fr:rounded-tile fr:border fr:border-line fr:bg-fill-active";

/** The burst's photos as small squares, named once by how many there are. */
function Tiles({ tiles, failed }: { tiles: AlbumTiles; failed: boolean }) {
  if (failed) {
    return (
      <p className="fr:m-0 fr:text-meta fr:text-bad">
        {ALBUM_OFFER_WORDS.photosLoadFailed}
      </p>
    );
  }
  return (
    <ul
      aria-label={photoCountLabel(tiles.total)}
      aria-busy={tiles.photos ? undefined : true}
      className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-1.5 fr:p-0"
    >
      {Array.from({ length: tiles.drawn }, (_, index) => {
        const photo = tiles.photos?.[index];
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
      {tiles.more > 0 ? (
        <li
          className={`${TILE_CLASS} fr:flex fr:items-center fr:justify-center fr:text-label fr:font-semibold fr:text-text-muted`}
        >
          +{tiles.more}
        </li>
      ) : null}
    </ul>
  );
}
