import { useCallback, useEffect, useRef } from "react";
import {
  PLUS_MENU_CREATE_ROWS,
  PLUS_MENU_RECONNECT,
  plusCreateForms,
  plusMenuModel,
  type PlusCreateContext,
} from "@repo/chat-core/plus-menu";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import type { OutgoingGif } from "@repo/chat-core/types";
import {
  gifToSend,
  useChatOnly,
  useGifAvailability,
  useMyPermissions,
  useRequestChatUploadUrls,
  type GifResult,
} from "@repo/hooks";
import { type CreateKind, useKeptCreateKinds } from "@repo/hooks/create-drafts";
import {
  CHAT_PHOTO_LIMIT,
  pickChatPhotos,
  recoverChatPhotos,
  takeChatPhotoFor,
  uploadChatPick,
  type ChatPhotoPickResult,
  type ChatPhotoTakeResult,
  type PickedChatPhoto,
} from "@/lib/chat/attachment-upload";
import { usePhotoPick, type PhotoPickSource } from "@/lib/photo-pick";
import { COMPOSER_WORDS } from "@repo/validation";
import {
  useStagedPhotos,
  type NewStagedPhoto,
  type StagedPhoto,
} from "@/lib/chat/use-staged-photos";
import type { UseChatChannelResult } from "@/lib/chat/use-chat-channel";
import { useConnection } from "@/lib/connection/use-connection";
import { timing } from "../theme";
import { errorToast } from "../ui/toast";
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
 * waiting in the box (#8179), the GIF picker, and the forms (4g2). Handed to
 * `Composer` as `attach`; a composer without it draws no plus.
 */
export type ComposerAttach = {
  /** Photos waiting for the next send, in the order picked. */
  photos: readonly StagedPhoto[];
  /**
   * Opens the library for as many photos as the message still holds;
   * `null` where the composer takes no photos.
   */
  pickPhotos: (() => void) | null;
  /**
   * The library or the camera is open, or its photos are still on their
   * way to the box: the phone copies each one out of the library after the
   * picker closes, which takes seconds for a photo kept in iCloud. The box
   * holds a tile for them from the moment the picker goes (Paul,
   * 2026-12-19), so a pick never looks like nothing happened.
   */
  picking?: boolean;
  /**
   * How many picks have landed in the box while its screen was in front:
   * each one brings the keyboard up (`useFocusWhenPicked`).
   */
  landed?: number;
  /**
   * Why Photo is greyed, beside its row: offline ("Reconnect first": a
   * photo uploads live, with no outbox behind it), or the message holds no
   * more ("Up to 10 photos", the shared model's words); else `null`.
   */
  photoOff: string | null;
  removePhoto: (key: string) => void;
  retryPhoto: (key: string) => void;
  /**
   * For a Send later, which takes its photos as the request goes and puts
   * them back if it fails, as web's does: left in the box they would still
   * be there, with Send live, for a member who left and came back.
   */
  tray: {
    take: () => StagedPhoto[];
    putBack: (taken: readonly StagedPhoto[]) => void;
    waitingNow: () => number;
  };
  /**
   * Opens the camera for one photo, which waits in the box like a picked
   * one and goes with the next send (#6503, Paul's picks: never sent on
   * its own); `null` where the composer takes no photos.
   */
  takePhoto?: (() => void) | null;
  /** Why the camera is greyed: `photoOff`'s reasons. */
  cameraOff?: string | null;
  /**
   * Brings back a shot Android stranded behind the camera, unsent. The
   * composer calls it as it mounts, so only a conversation the member can
   * write in takes one (a refusal line in its place doesn't).
   */
  recoverShot?: (() => void) | null;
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
function usePhotoAttach({
  channelId,
  cameraScope,
  forThread,
  photos,
  addPhotos,
  removePhoto,
  retryPhoto,
  isOffline,
}: {
  channelId: string;
  cameraScope: string;
  forThread: boolean;
  photos: readonly StagedPhoto[];
  addPhotos: (photos: NewStagedPhoto[]) => void;
  removePhoto: (key: string) => void;
  retryPhoto: (key: string) => void;
  isOffline: boolean;
}) {
  const requestUploadUrls = useRequestChatUploadUrls();
  const room = CHAT_PHOTO_LIMIT - photos.length;
  const { picking, beginPick, pickingNow, waitingNow, takeReady, putBack } =
    useStagedPhotos(cameraScope);
  const requestUrls = requestUploadUrls.mutateAsync;

  const stage = useCallback(
    (all: readonly PickedChatPhoto[]) => {
      // Counted as they land: others may have come in since the picker opened.
      const picked = all.slice(0, Math.max(0, CHAT_PHOTO_LIMIT - waitingNow()));
      if (picked.length < all.length) {
        errorToast({
          line: COMPOSER_WORDS.tooMany(CHAT_PHOTO_LIMIT),
          track: "composer-attach: too many",
        });
      }
      if (picked.length === 0) return;
      // The pick's links come in one request (#8530); removing a photo
      // before its turn takes it out of that request.
      const removed = picked.map(() => new AbortController());
      const uploads = uploadChatPick(channelId, picked, requestUrls, {
        forThread,
        removed: removed.map((controller) => controller.signal),
      });
      addPhotos(
        picked.map((photo, index) => ({
          previewUri: photo.previewUri,
          width: photo.width,
          height: photo.height,
          upload: uploads[index]!,
          cancel: () => removed[index]!.abort(),
        })),
      );
    },
    [addPhotos, channelId, requestUrls, forThread, waitingNow],
  );
  // The library and the camera share one pick: one is open at a time.
  const pick = usePhotoPick(forThread ? "thread" : "chat");
  const runPick = pick.run;
  // A pick outlives this screen, and its place in the box with it. Once the
  // screen has gone it is held a minute longer at most, so a copy out of the
  // library that never ends can't keep Send waiting on every way back.
  const endPick = useRef(() => {});
  useEffect(
    () => () => {
      setTimeout(endPick.current, timing.pickHeldAfterLeaving);
    },
    [],
  );
  const open = useCallback(
    (
      source: PhotoPickSource,
      choose: () => Promise<ChatPhotoPickResult | ChatPhotoTakeResult>,
    ) => {
      if (room < 1 || isOffline || pickingNow()) return;
      const done = beginPick();
      endPick.current = done;
      const land = (photos: PickedChatPhoto[]) => {
        stage(photos);
        // At once, so their tiles take over from the one that held the place.
        done();
      };
      void runPick(source, choose, land).then((refused) => {
        done();
        if (refused) {
          errorToast({
            line: refused,
            track: "composer-attach: result reason",
          });
        }
      });
    },
    [runPick, stage, room, isOffline, beginPick, pickingNow],
  );
  const pickPhotos = useCallback(
    () => open("library", () => pickChatPhotos(room)),
    [open, room],
  );
  const takePhoto = useCallback(
    () => open("camera", () => takeChatPhotoFor(cameraScope)),
    [open, cameraScope],
  );
  // A shot Android stranded by closing Frapp behind the camera comes back
  // to this composer, unsent (`recoverChatPhotos` takes only this scope's
  // own shot), while the message has room for it. The refs keep it one
  // function for the scope, so the composer asks once as it mounts.
  const stageRef = useRef(stage);
  const roomRef = useRef(room);
  useEffect(() => {
    stageRef.current = stage;
    roomRef.current = room;
  }, [stage, room]);
  const recoverShot = useCallback(() => {
    void recoverChatPhotos(cameraScope).then((recovered) => {
      if (recovered && roomRef.current >= recovered.length) {
        stageRef.current(recovered);
      }
    });
  }, [cameraScope]);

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

  // While photos are still coming, Photo and the camera wait for them.
  const photoOff = isOffline
    ? PLUS_MENU_RECONNECT
    : picking
      ? COMPOSER_WORDS.photosComing
      : photoFull;
  return {
    photos,
    pickPhotos,
    picking,
    landed: pick.landed,
    photoOff,
    takePhoto,
    cameraOff: photoOff,
    recoverShot,
    removePhoto,
    retryPhoto,
    tray: { take: takeReady, putBack, waitingNow },
  };
}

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
  // A GIF from the plus waits in the box as a card, to go with words
  // (#8187); answers false while a reply, edit or forward is staged, and
  // the GIF sends at once as before.
  stageGif?: (gif: OutgoingGif) => boolean,
): ComposerAttach {
  const { isOffline } = useConnection();
  const gifs = useGifAvailability();
  const { photos, addPhotos, removePhoto, retryPhoto, sendGif, viewerId } =
    chat;
  const create = useComposerCreate(viewerId, channelId, openCreate);
  const photoAttach = usePhotoAttach({
    channelId,
    cameraScope: channelId,
    forThread: false,
    photos,
    addPhotos,
    removePhoto,
    retryPhoto,
    isOffline,
  });

  const { provider } = gifs;
  const sendPicked = useCallback(
    (gif: GifResult) => {
      const picked = gifToSend(gif, provider);
      if (stageGif?.(picked)) return;
      onSent?.();
      const reply = takeReply?.() ?? null;
      void sendGif(picked, {
        replyToId: reply?.replyToId ?? null,
      }).then((result) => {
        if (result.ok) return;
        reply?.giveBack();
        errorToast({
          line: result.error,
          track: "composer-attach: result error",
        });
      });
    },
    [sendGif, provider, onSent, takeReply, stageGif],
  );

  return {
    ...photoAttach,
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
 * connection: Poll, Event and Task, as web's (#7090, step 4g3). The form
 * screen reads the same, so a form reached any other way than its row is
 * held by the same rules (#7037).
 */
export function usePlusCreateContext(): PlusCreateContext {
  const { isOffline } = useConnection();
  const permissionsRead = useMyPermissions();
  const permissions = permissionsRead.data?.permissions as
    readonly string[] | undefined;
  const modules = useChapterModules();
  const chatOnly = useChatOnly();
  return {
    rows: PLUS_MENU_CREATE_ROWS,
    forms: plusCreateForms(permissions, permissionsRead.isError, chatOnly),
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

/**
 * A thread reply's attachments: staged photos from the library or camera
 * (uploaded with `for_thread: true` so read-only announcement threads work)
 * and the GIF picker when configured on the server.
 */
export function useThreadAttach({
  channelId,
  rootId,
  sendGif,
  onSent,
  notSent,
}: {
  channelId: string;
  rootId: string;
  sendGif: (gif: OutgoingGif) => Promise<{ error: string | null }>;
  onSent: () => void;
  notSent: (error: string | null) => void;
}): {
  attach: ComposerAttach;
  takeReady: () => OutboxAttachment[];
} {
  const { isOffline } = useConnection();
  const gifs = useGifAvailability();
  const scope = `${channelId}|${rootId}`;
  const staged = useStagedPhotos(scope);
  const photoAttach = usePhotoAttach({
    channelId,
    cameraScope: scope,
    forThread: true,
    photos: staged.photos,
    addPhotos: staged.addPhotos,
    removePhoto: staged.removePhoto,
    retryPhoto: staged.retryPhoto,
    isOffline,
  });
  const { provider } = gifs;
  const { takeReady: takePhotos } = staged;
  const takeReady = useCallback(
    () => takePhotos().map(({ attachment }) => attachment),
    [takePhotos],
  );
  const send = useCallback(
    (gif: GifResult) => {
      onSent();
      void sendGif(gifToSend(gif, provider)).then(({ error }) =>
        notSent(error),
      );
    },
    [sendGif, provider, onSent, notSent],
  );
  return {
    attach: {
      ...photoAttach,
      gif: gifs.available
        ? {
            provider,
            send,
            off: isOffline ? PLUS_MENU_RECONNECT : null,
          }
        : null,
      create: null,
    },
    takeReady,
  };
}
