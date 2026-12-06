"use client";

import { Paperclip } from "lucide-react";
import { isViewableImage } from "@repo/chat-core/attachments";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatBytes } from "@repo/formatting";
import { useMessageAttachments, type MessageAttachment } from "@repo/hooks";
import { webSize } from "@repo/theme/tokens";
import { MESSAGE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";

/**
 * A message's photos and files (R6Chat): photos side by side as squares, a
 * lone photo at its own shape, and a file as a row with its name and size.
 * The links are signed per request and fetched for every message on screen
 * in one batch (`useMessageAttachments`), as today's chat does.
 *
 * A photo opens full size in a new tab for now; the photo viewer
 * (R15Messages) comes with a later slice of #6450.
 */
export function MessageFiles({
  message,
  confirmed,
}: {
  message: ChatMessage;
  /** The outbox has no id for a message it hasn't sent yet. */
  confirmed: boolean;
}) {
  const query = useMessageAttachments(
    message.channel_id,
    message.id,
    confirmed && message.attachment_count > 0,
  );
  if (!confirmed || query.isPending) {
    return (
      <div className="fr:mt-1.5 fr:flex fr:gap-1.5">
        {Array.from(
          { length: Math.min(message.attachment_count, 3) },
          (_, index) => (
            <span
              key={index}
              className="fr:size-photo fr:rounded-tile fr:bg-fill-active"
            />
          ),
        )}
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <p className="fr:m-0 fr:mt-1 fr:text-meta fr:text-bad">
        {MESSAGE_WORDS.filesFailed(message.attachment_count)}
      </p>
    );
  }
  const photos = query.data.filter((file) =>
    isViewableImage(file.content_type),
  );
  const files = query.data.filter(
    (file) => !isViewableImage(file.content_type),
  );
  return (
    <div className="fr:mt-1.5 fr:flex fr:flex-col fr:gap-1.5">
      {photos.length > 0 ? (
        <div className="fr:flex fr:flex-wrap fr:gap-1.5">
          {photos.map((photo) => (
            <Photo key={photo.id} photo={photo} alone={photos.length === 1} />
          ))}
        </div>
      ) : null}
      {files.map((file) => (
        <a
          key={file.id}
          href={file.download_url}
          target="_blank"
          rel="noreferrer"
          download={file.filename}
          className={cn(
            "fr:flex fr:h-row-compact fr:max-w-pane-narrow fr:items-center fr:gap-3 fr:rounded-control fr:border fr:border-line fr:bg-fill-hover fr:px-3 fr:text-label fr:text-text fr:no-underline fr:hover:bg-fill-active",
            FOCUS_CLASS,
          )}
        >
          <Paperclip
            aria-hidden="true"
            className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
          />
          <span className="fr:min-w-0 fr:flex-1 fr:truncate">
            {file.filename}
          </span>
          {file.byte_size ? (
            <span className="fr:shrink-0 fr:text-small fr:text-text-faint">
              {formatBytes(file.byte_size)}
            </span>
          ) : null}
        </a>
      ))}
    </div>
  );
}

function Photo({ photo, alone }: { photo: MessageAttachment; alone: boolean }) {
  const src = photo.preview_url || photo.download_url;
  // A lone photo keeps its shape inside the lone photo's box; one of several
  // is a square, as the board draws them.
  const box =
    alone && photo.width && photo.height
      ? fit(photo.width, photo.height, webSize.photoAlone)
      : null;
  return (
    <a
      href={photo.download_url}
      target="_blank"
      rel="noreferrer"
      aria-label={MESSAGE_WORDS.openPhoto(photo.filename)}
      className={cn(
        "fr:block fr:overflow-hidden fr:rounded-tile fr:border fr:border-line fr:bg-fill-active",
        box ? null : "fr:size-photo",
        FOCUS_CLASS,
      )}
      style={box ?? undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a signed storage URL that expires within the hour; Next's optimiser would cache it past that. */}
      <img
        src={src}
        alt=""
        loading="lazy"
        className="fr:block fr:size-full fr:object-cover"
      />
    </a>
  );
}

/** The box a photo of this shape takes inside a square of `edge`. */
function fit(width: number, height: number, edge: number) {
  const scale = Math.min(1, edge / Math.max(width, height));
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}
