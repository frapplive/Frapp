import type { OutboxAttachment } from "@repo/chat-core/adapters";
import {
  type NewStagedUpload,
  type StagedUpload,
  stagedUploads,
} from "@repo/chat-core/staged-uploads";
import type { PickedChatPhoto } from "./attachment-upload";
import { chatNetworkState } from "./chat-network-state";
import {
  deleteVideoFile,
  deleteVideoFiles,
  keepingVideoFiles,
} from "./video-files";

/** A photo just picked, with the upload that turns it into a claim. */
export type NewStagedPhoto = NewStagedUpload<PickedChatPhoto>;

/** A photo waiting in the composer for the next send (#8179). */
export type StagedPhoto = StagedUpload & PickedChatPhoto;

/** What one that failed is called, in the toast and as Send's reason: a video isn't a photo. */
export const failedKind = ({ video }: PickedChatPhoto) => ({ photo: !video });

/**
 * Deletes what the phone holds of a video that won't be back: the picked
 * file, the copy made of it and its first frame. Photos are small, and go
 * with the cache.
 */
export function releaseStagedPhoto({ video, asset }: PickedChatPhoto): void {
  if (!video) return;
  deleteVideoFile(asset.uri);
  if (video.name) deleteVideoFiles(video.name);
}

/*
 * The phone's photos waiting to send, in the store web's files wait in too
 * (`@repo/chat-core/staged-uploads`), per member and conversation (#8182), and
 * then in the message they were sent with (`sending-photos.ts`, #9543).
 *
 * - The key carries the member (`stagedPhotosScope`), as a draft's does, so
 *   one member's photos can't be reached by another on the same phone.
 * - Signing out, changing account and changing chapter drop everything and
 *   stop its uploads (`dropAllStagedPhotos`, from `FrappProvider`, beside the
 *   kept form drafts): the API refuses a link asked for under another
 *   sign-in or chapter. A file already on its way stops there. A message's
 *   photos go up again once its member is back (`sending-photos.ts`).
 * - Three go up at once: enough to fill LTE, few enough to finish in order.
 * - With no signal they wait for it.
 * - A video taken off leaves no file behind (`releaseStagedPhoto`).
 */
export const stagedPhotos = stagedUploads<PickedChatPhoto>({
  atOnce: 3,
  net: chatNetworkState,
  release: releaseStagedPhoto,
});

/**
 * Conversations with a pick under way, and whether its picker has closed with
 * the photos still on their way to the box.
 */
const picking = new Map<string, { coming: boolean }>();

export const subscribeStagedPhotos = stagedPhotos.subscribe;
export const stagePhotos = stagedPhotos.stage;
export const stagedPhotosIn = stagedPhotos.rowsIn;
export const stagedPhotosEra = stagedPhotos.era;
export const removeStagedPhotos = stagedPhotos.remove;
export const retryStagedPhoto = stagedPhotos.retry;
export const putBackPhotos = stagedPhotos.putBack;

/** Where a conversation's (or a thread's) photos wait for one member. */
export function stagedPhotosScope(
  userId: string,
  conversation: string,
): string {
  return `${userId}|${conversation}`;
}

/** Whether a pick is under way in this conversation, from its press on. */
export function isPickingPhotos(scope: string | null): boolean {
  return scope !== null && picking.has(scope);
}

/** Whether its picker has closed, with the photos still on their way. */
export function arePhotosComing(scope: string | null): boolean {
  return scope !== null && picking.get(scope)?.coming === true;
}

/** One pick, as the conversation it is for holds it. */
export type PhotoPickHold = {
  /** The picker has closed: a tile holds the photos' place from here. */
  coming: () => void;
  /** They are in the box, or none came. */
  done: () => void;
};

/**
 * Holds Send, and then a place, for a pick's photos until it is `done`. Here,
 * not in the screen, so a member who leaves while the library is still copying
 * and comes back finds Send still waiting for them.
 */
export function beginPhotoPick(scope: string | null): PhotoPickHold {
  if (!scope) return { coming: () => {}, done: () => {} };
  const pick = { coming: false };
  picking.set(scope, pick);
  stagedPhotos.emit(scope);
  return {
    coming: () => {
      if (picking.get(scope) !== pick) return;
      pick.coming = true;
      stagedPhotos.emit(scope);
    },
    done: () => {
      if (picking.get(scope) !== pick) return;
      picking.delete(scope);
      stagedPhotos.emit(scope);
    },
  };
}

/** Takes the photos already in off the row, for a send that carries them. */
export function takeReadyPhotos(
  scope: string,
): (StagedPhoto & { attachment: OutboxAttachment })[] {
  return stagedPhotos.take(
    scope,
    (photo): photo is StagedPhoto & { attachment: OutboxAttachment } =>
      photo.attachment !== null,
  );
}

/**
 * Lets go of everything waiting anywhere, and stops what is going up. The
 * files stay on the phone: a message's go up again once its member is back.
 */
export function dropAllStagedPhotos(): void {
  picking.clear();
  keepingVideoFiles(() => stagedPhotos.dropAll());
}
