import { useCallback, useRef } from "react";
import { PLUS_MENU_RECONNECT, plusMenuModel } from "@repo/chat-core/plus-menu";
import {
  gifToSend,
  useGifAvailability,
  useRequestChatUploadUrl,
  type GifResult,
} from "@repo/hooks";
import {
  CHAT_PHOTO_LIMIT,
  pickChatPhotos,
  uploadChatPhoto,
} from "@/lib/chat/attachment-upload";
import type {
  StagedPhoto,
  UseChatChannelResult,
} from "@/lib/chat/use-chat-channel";
import { useConnection } from "@/lib/connection/use-connection";
import { toast } from "../ui/toast";

/**
 * What the composer's plus adds to a message (#6995, step 4g): the photos
 * waiting above the field, and the GIF picker. Handed to `Composer` as
 * `attach`; a composer without it draws no plus.
 */
export type ComposerAttach = {
  /** Photos waiting for the next send, in the order picked. */
  photos: readonly StagedPhoto[];
  /** Opens the library for as many photos as the message still holds. */
  pickPhotos: () => void;
  /**
   * Why Photo is greyed, beside its row: offline ("Reconnect first": a
   * photo uploads live, with no outbox behind it), or the message holds no
   * more ("Up to 10 photos", the shared model's words); else `null`.
   */
  photoOff: string | null;
  removePhoto: (key: string) => void;
  retryPhoto: (key: string) => void;
  /**
   * The GIF picker, where this server has GIF search set up; else `null`.
   * `off` greys its row offline, since search needs the network.
   */
  gif: {
    provider: string;
    send: (gif: GifResult) => void;
    off: string | null;
  } | null;
};

/**
 * The plus's Photo and GIF for one channel's composer, on the channel's own
 * hook (`useChatChannel`): picked photos are staged there and start going
 * up at once in the background (`addPhotos`), and a GIF goes through the
 * outbox as its own message (`sendGif`), so it queues offline like any
 * message. The screen is keyed by its channel, so a pick that finishes is
 * always this channel's.
 *
 * Offline both rows are greyed with "Reconnect first", as today's phone
 * plus greys them. A refused pick (photo access, a file the gate turns
 * away) is said in a toast, as a GIF that couldn't queue is. `onSent` runs
 * as a GIF goes, so the screen can take the list to the newest, as a
 * typed send does. `takeReply` hands over the reply staged above the
 * field, if any, so the GIF goes as that reply, as web's does (#6990), and
 * gives it back if the GIF couldn't queue.
 */
export function useComposerAttach(
  chat: Pick<
    UseChatChannelResult,
    "photos" | "addPhotos" | "removePhoto" | "retryPhoto" | "sendGif"
  >,
  channelId: string,
  onSent?: () => void,
  takeReply?: () => { replyToId: string; giveBack: () => void } | null,
): ComposerAttach {
  const { isOffline } = useConnection();
  const requestUploadUrl = useRequestChatUploadUrl();
  const gifs = useGifAvailability();
  // Two taps landing in one tick both read the state before it commits, and
  // on Android a second library launch over the first rejects.
  const picking = useRef(false);
  const { photos, addPhotos, removePhoto, retryPhoto, sendGif } = chat;
  const room = CHAT_PHOTO_LIMIT - photos.length;
  const requestUrl = requestUploadUrl.mutateAsync;

  const pickPhotos = useCallback(() => {
    if (picking.current || room < 1 || isOffline) return;
    picking.current = true;
    void (async () => {
      try {
        const result = await pickChatPhotos(room);
        if (result.status === "picked") {
          addPhotos(
            result.photos.map((photo) => ({
              previewUri: photo.previewUri,
              width: photo.width,
              height: photo.height,
              upload: () => uploadChatPhoto(channelId, photo, requestUrl),
            })),
          );
        } else if (result.status === "refused") {
          toast({ line: result.reason });
        }
      } finally {
        picking.current = false;
      }
    })();
  }, [addPhotos, channelId, requestUrl, room, isOffline]);

  const { provider } = gifs;
  const sendPicked = useCallback(
    (gif: GifResult) => {
      onSent?.();
      const reply = takeReply?.() ?? null;
      void sendGif(gifToSend(gif, provider), {
        replyToId: reply?.replyToId ?? null,
      }).then((result) => {
        if (result.ok) return;
        reply?.giveBack();
        toast({ line: result.error });
      });
    },
    [sendGif, provider, onSent, takeReply],
  );

  // Photo's own limit, in the shared model's words ("Up to 10 photos").
  const photoFull = plusMenuModel({
    forms: [],
    moduleStatus: "ready",
    isModuleEnabled: () => true,
    replying: false,
    attachmentNoun: "photo",
    attachmentsStaged: photos.length,
    attachmentLimit: CHAT_PHOTO_LIMIT,
    offline: false,
    roleRetryHint: "",
  }).attachDisabledReason;

  return {
    photos,
    pickPhotos,
    photoOff: isOffline ? PLUS_MENU_RECONNECT : photoFull,
    removePhoto,
    retryPhoto,
    gif: gifs.available
      ? {
          provider,
          send: sendPicked,
          off: isOffline ? PLUS_MENU_RECONNECT : null,
        }
      : null,
  };
}
