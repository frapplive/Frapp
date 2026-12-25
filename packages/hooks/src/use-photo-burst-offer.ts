import { failureLine } from "./error-copy";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  findPhotoBursts,
  type PhotoBurst,
  type PhotoBurstMessage,
} from "@repo/chat-core/photo-burst";
import { isViewableImage } from "@repo/chat-core/attachments";
import {
  ALBUM_ADD_MAX,
  ALBUM_AUDIENCE_LINES,
  ALBUM_OFFER_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  albumMadeLine,
  channelAlbumLine,
} from "@repo/validation";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { useMessagesAttachments, type MessageAttachment } from "./use-chat";
import {
  useAddAlbumPhotos,
  useChannelAlbum,
  useCreatePhotoAlbum,
  useSetChannelAlbum,
} from "./use-photo-albums";

/**
 * Which burst of the viewer's own photos gets the album offer (#6462,
 * `spec/behavior/photos.md` § The offer after a burst), the same on web and
 * the phone. What a burst is lives in `@repo/chat-core/photo-burst`; this
 * decides whether one is offered:
 *
 * - only a burst sent since the app was opened, so reading back through old
 *   photos offers nothing;
 * - only the newest one, and never one that was dismissed or acted on. That
 *   is remembered for as long as the app stays open, so leaving the
 *   conversation and coming back doesn't offer it again;
 * - only in a channel that can keep an album and doesn't keep one. The
 *   channel's album is read only once a burst exists, so opening a channel
 *   costs no request.
 */

/** When this tab (or the phone's app) loaded this module. */
const OPENED_AT = Date.now();

const retired = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Takes a burst's offer down for good: dismissed, or acted on. Remembered
 * by every message of the burst, so it stays down when the burst grows or
 * one of its messages is deleted.
 */
function retirePhotoBurstOffer(burst: PhotoBurst): void {
  for (const id of burst.messageIds) retired.add(id);
  version += 1;
  for (const listener of listeners) listener();
}

/**
 * The album already made for a burst whose photos haven't joined it yet,
 * by the burst's key (#6462). Kept outside the Make an album dialog, on web
 * and the phone alike, so closing it after a failed add and opening it
 * again adds to that album and never makes a second.
 */
const madeFor = new Map<string, { id: string; title: string }>();

/** The album made for this burst whose add hasn't gone through, if any. */
export function albumMadeForBurst(
  key: string,
): { id: string; title: string } | null {
  return madeFor.get(key) ?? null;
}

/** Remembers the album made for a burst until its photos have joined it. */
export function rememberAlbumForBurst(
  key: string,
  album: { id: string; title: string },
): void {
  madeFor.set(key, album);
}

/** The burst's photos joined its album: nothing left to retry into. */
export function forgetAlbumForBurst(key: string): void {
  madeFor.delete(key);
}

function usePhotoBurstOffer({
  channelId,
  messages,
  viewerId,
  enabled,
}: {
  channelId: string;
  /**
   * The conversation's messages, oldest first: all of them, a blocked
   * member's held ones too, so one of those still ends a run.
   */
  messages: readonly PhotoBurstMessage[];
  viewerId: string | null;
  /** False where no album is ever offered: a direct conversation. */
  enabled: boolean;
}): PhotoBurst | null {
  const seen = useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  const burst = useMemo(() => {
    // Read so a retired burst is dropped on the render it retires in.
    void seen;
    if (!enabled) return null;
    const newest = findPhotoBursts(messages, viewerId).at(-1);
    if (
      !newest ||
      // The server's time against this device's clock: one that runs fast
      // misses a burst sent in its first moments, and nothing corrects it.
      newest.lastAt < OPENED_AT ||
      newest.messageIds.some((id) => retired.has(id))
    ) {
      return null;
    }
    return newest;
  }, [enabled, messages, viewerId, seen]);
  const album = useChannelAlbum(channelId, { enabled: burst !== null });
  const offered =
    album.data?.can_keep === true &&
    !album.data.following &&
    // The row kept from another channel while this one's is read.
    album.data.channel_id === channelId;
  return offered ? burst : null;
}

/** A refusal in the words of the server, where it wrote them for members. */
function failureWords(what: string, error: unknown): string {
  return failureLine(error, what, { serverWritesForMembers: true });
}

/** One line a screen shows for a moment, with at most one action. */
export type AlbumOfferToast = {
  line: string;
  action?: { label: string; onAction: () => void };
};

/** What a row needs to draw the offer under its message. */
export type AlbumOfferKit = {
  /** Opens the Make an album dialog with the burst's photos. */
  onMake: () => void;
  /** Turns the channel's own album on; `null` without `channels:manage`. */
  onKeep: (() => void) | null;
  /** The channel's album is being turned on. */
  keeping: boolean;
  onDismiss: () => void;
};

/**
 * The album offer as a conversation hosts it (#6462, #6892), the same on web
 * and the phone: which row draws it (`anchorId`) and its actions, and the
 * Make an album dialog's burst and what happens once the album is made. The
 * app says how a toast is shown and where an album opens.
 */
export function useAlbumOffer({
  channelId,
  messages,
  viewerId,
  enabled,
  canKeep,
  toast,
  openAlbum,
}: {
  channelId: string;
  /** Every message, a held one too: someone else's still ends a burst. */
  messages: readonly PhotoBurstMessage[];
  viewerId: string | null;
  /** False in a direct conversation and the audit log. */
  enabled: boolean;
  /** `channels:manage`: Keep an album of this channel is offered. */
  canKeep: boolean;
  toast: (message: AlbumOfferToast) => void;
  openAlbum: (albumId: string) => void;
}): {
  offer: { anchorId: string; kit: AlbumOfferKit } | null;
  /** The burst the dialog is making an album from; `null` keeps it shut. */
  making: PhotoBurst | null;
  closeDialog: () => void;
  onMade: (album: { id: string; title: string }) => void;
} {
  const burst = usePhotoBurstOffer({ channelId, messages, viewerId, enabled });
  const [making, setMaking] = useState<PhotoBurst | null>(null);
  const { mutate: setChannelAlbum, isPending: keeping } = useSetChannelAlbum();
  // The app's own toast and router, read when used, so a new one each
  // render doesn't rebuild the kit every row is drawn with.
  const say = useRef(toast);
  const open = useRef(openAlbum);
  useEffect(() => {
    say.current = toast;
    open.current = openAlbum;
  });
  const offer = useMemo(
    () =>
      burst
        ? {
            anchorId: burst.anchorId,
            kit: {
              onMake: () => setMaking(burst),
              onKeep: canKeep
                ? () =>
                    setChannelAlbum(
                      { channelId, following: true },
                      {
                        // The offer leaves with the switch: the channel
                        // keeps an album now.
                        onSuccess: (kept) => {
                          retirePhotoBurstOffer(burst);
                          const line = channelAlbumLine({
                            following: kept.following,
                            open: kept.open,
                            albumTitle: kept.album?.title ?? null,
                          });
                          if (line) say.current({ line });
                        },
                        onError: (error) =>
                          say.current({
                            line: failureWords(
                              ALBUM_OFFER_WORDS.keepFailed,
                              error,
                            ),
                          }),
                      },
                    )
                : null,
              keeping,
              onDismiss: () => retirePhotoBurstOffer(burst),
            },
          }
        : null,
    [burst, canKeep, channelId, setChannelAlbum, keeping],
  );
  const closeDialog = useCallback(() => setMaking(null), []);
  const onMade = useCallback(
    (album: { id: string; title: string }) => {
      if (making) retirePhotoBurstOffer(making);
      setMaking(null);
      say.current({
        line: albumMadeLine(album.title),
        action: {
          label: ALBUM_OFFER_WORDS.openAlbum,
          onAction: () => open.current(album.id),
        },
      });
    },
    [making],
  );
  return { offer, making, closeDialog, onMade };
}

/** The Make an album dialog's squares: which photos, how many drawn, how many counted. */
export type AlbumTiles = {
  /** The burst's photos once read; `undefined` while they are read. */
  photos: MessageAttachment[] | undefined;
  /** Squares drawn: a photo each, or an empty one while they are read. */
  drawn: number;
  /** Counted on one more square after the drawn ones ("+12"); 0 for none. */
  more: number;
  /** How many the burst holds, for the tiles' spoken name. */
  total: number;
};

/**
 * The Make an album dialog's state and its press (#6462, #6892), the same on
 * web and the phone, which only draw it: the burst's photos (its files left
 * out), the first `ALBUM_ADD_MAX` of them sent, the title, why Create album
 * is greyed, and the two requests. It makes the album with the title, then
 * adds the burst's chat photos by their attachment ids. A failed add keeps
 * the album (here and in `albumMadeForBurst`, so a closed and reopened
 * dialog finds it), and the next press only adds. A ref holds a second press
 * in the same frame.
 *
 * In a locked channel the new album takes the channel's access, and `line`
 * says so before the press.
 */
export function useMakeAlbumForm({
  channelId,
  channelName,
  burst,
  tilesShown,
  onMade,
}: {
  channelId: string;
  channelName: string;
  burst: PhotoBurst;
  /** The most squares the app's dialog draws, the counted one included. */
  tilesShown: number;
  onMade: (album: { id: string; title: string }) => void;
}) {
  const files = useMessagesAttachments(channelId, burst.messageIds, true);
  // Read already: the offer that opened this is drawn from it.
  const locked = useChannelAlbum(channelId).data?.open === false;
  const photos = files.data?.filter((file) =>
    isViewableImage(file.content_type),
  );
  const { mutateAsync: createAlbum } = useCreatePhotoAlbum();
  const { mutateAsync: addPhotos } = useAddAlbumPhotos();
  const [made, setMade] = useState(() => albumMadeForBurst(burst.key));
  const [title, setTitleState] = useState(made?.title ?? "");
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const name = title.trim();
  const sent = photos?.slice(0, ALBUM_ADD_MAX) ?? [];
  const filesFailed = files.isError && !photos;

  const submit = async () => {
    if (busy.current || sent.length === 0) return;
    if (!made && !name) return;
    busy.current = true;
    setSending(true);
    setFailure(null);
    try {
      let album = made;
      if (!album) {
        try {
          const created = await createAlbum(name);
          album = { id: created.id, title: created.title };
          rememberAlbumForBurst(burst.key, album);
          setMade(album);
        } catch (error) {
          setFailure(
            actionFailure(
              error,
              failureWords(PHOTOS_WRITE_FAILED.create, error),
            ),
          );
          return;
        }
      }
      try {
        await addPhotos({
          albumId: album.id,
          chat_attachment_ids: sent.map((photo) => photo.id),
          // So who sees the album is what the form said, or nothing is added.
          limited_to_channel_id: locked ? channelId : null,
        });
      } catch (error) {
        setFailure(
          actionFailure(
            error,
            failureWords(ALBUM_OFFER_WORDS.addFailed, error),
          ),
        );
        return;
      }
      forgetAlbumForBurst(burst.key);
      onMade(album);
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  const total = photos?.length ?? burst.photoCount;
  // Past the last square, the rest are counted on it.
  const drawn = total > tilesShown ? tilesShown - 1 : total;
  const tiles: AlbumTiles = { photos, drawn, more: total - drawn, total };
  return {
    tiles,
    /** Who will see the album, when that isn't the whole chapter. */
    line: locked ? ALBUM_AUDIENCE_LINES.album(channelName) : null,
    /** The photos couldn't be read: the dialog says so in their place. */
    filesFailed,
    /** More photos than one add takes: the dialog says the first go in. */
    overLimit: (photos?.length ?? 0) > ALBUM_ADD_MAX,
    title,
    setTitle: (next: string) => {
      setFailure(null);
      setTitleState(next);
    },
    /** Made, and its photos not in it yet: the title is fixed, the press adds. */
    made: made !== null,
    /** Create album's words: Try again once the album exists. */
    pressWords: made ? ALBUM_OFFER_WORDS.tryAgain : PHOTOS_COPY.createAlbum,
    /** Why Create album is greyed, or `null` when it can be pressed. */
    unmet: files.isError
      ? ALBUM_OFFER_WORDS.photosLoadFailedWord
      : !made && !name
        ? ALBUM_OFFER_WORDS.needsTitle
        : null,
    /** A request is under way, or the photos are still being read. */
    pending: sending || (!photos && !files.isError),
    failure,
    submit,
  };
}
