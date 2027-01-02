import { useCallback, useState } from "react";
import { isViewableImage } from "@repo/chat-core/attachments";
import type { ChatMessage } from "@repo/chat-core/types";
import type { MessageAttachment } from "@repo/hooks";
import {
  MessageAttachments,
  MessageGifTile,
  openChatFile,
  type GifControl,
} from "./message-files";
import { MessagePhotoViewer } from "./photo-viewer";
import { fileActions, gifAction, type RowAction } from "./row-actions";
import type { RowParts } from "./use-row-parts";

/** A message's photos, files and GIF, and the photo viewer the row hosts. */
export type RowFilesState = {
  /** It has files, whether or not they have been read yet. */
  any: boolean;
  /** The files once their read has handed them up: for their names. */
  shown: readonly MessageAttachment[] | null;
  gif: NonNullable<ChatMessage["gif"]> | null;
  /** The photo the viewer is open on. */
  viewing: string | null;
  view: (fileId: string | null) => void;
  close: () => void;
  onRead: (files: readonly MessageAttachment[] | null) => void;
  onGifControl: (control: GifControl | null) => void;
  /** Each file, and a still GIF's play, for a screen reader. */
  actions: RowAction[];
};

export function useRowFiles({ message, quiet }: RowParts): RowFilesState {
  const [read, onRead] = useState<readonly MessageAttachment[] | null>(null);
  const [viewing, view] = useState<string | null>(null);
  const [gifControl, onGifControl] = useState<GifControl | null>(null);
  const close = useCallback(() => view(null), []);
  const any = !quiet && message.attachment_count > 0;
  const shown = any ? read : null;
  const gif = quiet ? null : (message.gif ?? null);
  return {
    any,
    shown,
    gif,
    viewing,
    view,
    close,
    onRead,
    onGifControl,
    actions: [
      ...fileActions(shown ?? [], (file) =>
        isViewableImage(file.content_type)
          ? view(file.id)
          : openChatFile(file, message.channel_id),
      ),
      ...(gif && gifControl ? [gifAction(gifControl)] : []),
    ],
  };
}

/** The photos and files, then the GIF: bare on the speaker's side in Bubbles. */
export function RowFiles({
  parts: { message, kit, own, sending, menu },
  files,
}: {
  parts: RowParts;
  files: RowFilesState;
}) {
  return (
    <>
      {files.any ? (
        <MessageAttachments
          message={message}
          own={own}
          onRead={files.onRead}
          onOpenPhoto={files.view}
          onHoldFile={menu.holdFile}
          onRetry={message._final ? undefined : () => kit.retry(message)}
        />
      ) : null}
      {files.gif ? (
        <MessageGifTile
          gif={files.gif}
          own={own}
          sending={sending}
          onLongPress={menu.hold}
          onControl={files.onGifControl}
        />
      ) : null}
    </>
  );
}

/** The viewer a photo opens in, over the screen. */
export function RowPhotoViewer({
  parts: { message, kit, author },
  files,
}: {
  parts: RowParts;
  files: RowFilesState;
}) {
  if (!files.shown) return null;
  return (
    <MessagePhotoViewer
      photos={files.shown.filter((file) => isViewableImage(file.content_type))}
      openId={files.viewing}
      onShow={files.view}
      onClose={files.close}
      sender={author.name}
      sentAt={message.created_at}
      onReply={kit.startReply ? () => kit.startReply?.(message) : undefined}
      onGoTo={kit.jumpTo ? () => kit.jumpTo?.(message.id) : undefined}
    />
  );
}
