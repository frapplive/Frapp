import { useCallback, useRef } from "react";
import {
  PLUS_MENU_CREATE_ROWS,
  PLUS_MENU_RECONNECT,
  plusCreateForms,
  plusMenuModel,
  type PlusCreateContext,
} from "@repo/chat-core/plus-menu";
import type { OutgoingGif } from "@repo/chat-core/types";
import {
  gifToSend,
  useGifAvailability,
  useMyPermissions,
  useRequestChatUploadUrl,
  type GifResult,
} from "@repo/hooks";
import { type CreateKind, useKeptCreateKinds } from "@repo/hooks/create-drafts";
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
import { useChapterModules } from "./chapter-modules";

/**
 * The plus's Poll, Event and Task (#7037, step 4g2; web's `ComposerCreate`):
 * what the shared `plusMenuModel` reads to offer, grey and leave out each
 * row, which forms hold a kept draft, and what opening one does. The
 * composer adds `replying` and the photos staged, as web's does.
 */
export type ComposerCreate = {
  context: PlusCreateContext;
  drafts: ReadonlySet<CreateKind>;
  onOpen: (kind: CreateKind) => void;
};

/**
 * What the composer's plus adds to a message (#6995, step 4g): the photos
 * waiting above the field, the GIF picker, and the forms (4g2). Handed to
 * `Composer` as `attach`; a composer without it draws no plus.
 */
export type ComposerAttach = {
  /** Photos waiting for the next send, in the order picked. */
  photos: readonly StagedPhoto[];
  /**
   * Opens the library for as many photos as the message still holds;
   * `null` where the composer takes no photos (a thread's reply).
   */
  pickPhotos: (() => void) | null;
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
  /** The forms' rows, where this composer offers them (a channel's own). */
  create: ComposerCreate | null;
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
    | "photos"
    | "addPhotos"
    | "removePhoto"
    | "retryPhoto"
    | "sendGif"
    | "viewerId"
  >,
  channelId: string,
  onSent?: () => void,
  takeReply?: () => { replyToId: string; giveBack: () => void } | null,
  openCreate?: (kind: CreateKind) => void,
): ComposerAttach {
  const { isOffline } = useConnection();
  const requestUploadUrl = useRequestChatUploadUrl();
  const gifs = useGifAvailability();
  // Two taps landing in one tick both read the state before it commits, and
  // on Android a second library launch over the first rejects.
  const picking = useRef(false);
  const { photos, addPhotos, removePhoto, retryPhoto, sendGif, viewerId } =
    chat;
  const create = useComposerCreate(viewerId, channelId, openCreate);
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
    create,
  };
}

/**
 * What the plus's form rows read for one channel, by the context web's
 * conversation passes: the board's rows (`PLUS_MENU_CREATE_ROWS`), the
 * member's role (`plusCreateForms`), the chapter's modules and the
 * connection. Only the forms the phone has built yet are offered
 * (`PHONE_CREATE_ROWS`). The form screen reads the same, so a form reached
 * any other way than its row is held by the same rules (#7037).
 */
export function usePlusCreateContext(): PlusCreateContext {
  const { isOffline } = useConnection();
  const permissionsRead = useMyPermissions();
  const permissions = permissionsRead.data?.permissions as
    readonly string[] | undefined;
  const modules = useChapterModules();
  return {
    rows: PLUS_MENU_CREATE_ROWS.filter((row) =>
      PHONE_CREATE_ROWS.includes(row),
    ),
    forms: plusCreateForms(permissions, permissionsRead.isError),
    moduleStatus: modules.status,
    isModuleEnabled: modules.isEnabled,
    offline: isOffline,
    // Read only by a form reached without its row; the plus draws no
    // footer, as web's doesn't.
    roleRetryHint: PHONE_ROLE_RETRY,
  };
}

/** What the member does when their role couldn't be read, on the phone. */
const PHONE_ROLE_RETRY = "Close this and try again.";

/**
 * The plus's Poll, Event and Task for one channel. Without `onOpen` there
 * is no form to open, so no rows.
 */
function useComposerCreate(
  viewerId: string | null,
  channelId: string,
  onOpen: ((kind: CreateKind) => void) | undefined,
): ComposerCreate | null {
  const context = usePlusCreateContext();
  const drafts = useKeptCreateKinds(viewerId, channelId);
  if (!onOpen) return null;
  return { context, drafts, onOpen };
}

/** The plus's forms built on the phone so far: Event and Task are 4g3. */
const PHONE_CREATE_ROWS: readonly CreateKind[] = ["poll"];

/**
 * A thread's reply plus (#7037, step 4g2): a GIF is all it holds, so the
 * composer's plus opens the picker itself, as web's thread does. The GIF
 * goes as a reply in the thread (`useMessageThread().sendGif`); one that
 * didn't send stays as a row with Retry, and `onSent` runs as it goes so
 * the list keeps to its end. Where this server has no GIF search, nothing:
 * no plus.
 */
export function useThreadGifAttach(
  sendGif: (gif: OutgoingGif) => Promise<{ error: string | null }>,
  onSent: () => void,
  notSent: (error: string | null) => void,
): ComposerAttach | null {
  const { isOffline } = useConnection();
  const gifs = useGifAvailability();
  const { provider } = gifs;
  const send = useCallback(
    (gif: GifResult) => {
      onSent();
      void sendGif(gifToSend(gif, provider)).then(({ error }) =>
        notSent(error),
      );
    },
    [sendGif, provider, onSent, notSent],
  );
  if (!gifs.available) return null;
  return {
    photos: NO_PHOTOS,
    pickPhotos: null,
    photoOff: null,
    removePhoto: ignore,
    retryPhoto: ignore,
    gif: {
      provider,
      send,
      off: isOffline ? PLUS_MENU_RECONNECT : null,
    },
    create: null,
  };
}

const NO_PHOTOS: readonly StagedPhoto[] = [];
const ignore = () => undefined;
