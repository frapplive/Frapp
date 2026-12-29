"use client";

import type { ReactNode } from "react";
import {
  chatReportActionLabel,
  chatReportCopy,
} from "@repo/hooks/chat-report-copy";
import { isViewableImage } from "@repo/chat-core/attachments";
import { formatBytes } from "@repo/formatting";
import { Button } from "@repo/ui/web/button";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * What a report's card shows of the message it is about, for both of the
 * places one is handled: a chapter's own queue
 * (`frapp/settings/chapter-chat-page.tsx`) and Frapp's
 * (`frapp/team/report-card.tsx`).
 */

const WORDS = chatReportCopy.attachments;

/** The reported words, or that there were none. */
export function ReportedWords({ words }: { words: string | null | undefined }) {
  return (
    words?.trim() || (
      <span className="fr:text-text-muted">{chatReportCopy.noContent}</span>
    )
  );
}

/** A file by its clip, its name and its size. */
export function ReportedFileLine({
  name,
  bytes,
}: {
  name: string;
  bytes?: number | null;
}) {
  return (
    <span className="fr:flex fr:max-w-full fr:min-w-0 fr:items-center fr:gap-2 fr:text-meta">
      <Symbol name="attachment" size="small" className="fr:text-text-faint" />
      <span className="fr:truncate">{name}</span>
      {bytes != null ? (
        <span className="fr:shrink-0 fr:text-text-faint">
          {formatBytes(bytes)}
        </span>
      ) : null}
    </span>
  );
}

type ReportedFile = {
  filename: string;
  content_type: string | null;
  byte_size?: number | null;
  download_url: string;
};

/**
 * A report's files: the report keeps them while it is open, even after the
 * sender deletes the message, and they load only when whoever handles it asks,
 * never with the queue. An image previews and links to its file; any other
 * file is a row that downloads. Both addresses force a download server-side
 * (the chat trust boundary), which an `<img>` ignores.
 */
export function ReportAttachments({
  count,
  before,
  open,
  shown,
  onShow,
  files,
  subject,
  reason,
}: {
  /** How many the message had. */
  count: number;
  /** What stands for them until they are asked for, and once they are let go. */
  before: ReactNode;
  /** The report is open, so its files are still kept. */
  open: boolean;
  shown: boolean;
  onShow: () => void;
  files: {
    data?: readonly ReportedFile[];
    isPending: boolean;
    isError: boolean;
    refetch: () => unknown;
  };
  /** What Show attachments is for, to a screen reader. */
  subject: string;
  reason: string;
}) {
  if (!open) return before;
  if (!shown) {
    return (
      <>
        {before}
        <div>
          <Button
            label={WORDS.show}
            track="report-parts: show"
            size="small"
            says={chatReportActionLabel.showAttachments(subject, reason)}
            onClick={onShow}
          />
        </div>
      </>
    );
  }
  if (files.isPending) {
    return (
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">{WORDS.loading}</p>
    );
  }
  if (files.isError || !files.data) {
    return (
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        <p className="fr:m-0 fr:text-meta fr:text-bad">{WORDS.error}</p>
        <Button
          label={WORDS.retry}
          track="report-parts: retry"
          size="small"
          onClick={() => void files.refetch()}
        />
      </div>
    );
  }
  const missing = count - files.data.length;
  return (
    <>
      <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:items-start fr:gap-1.5 fr:p-0">
        {files.data.map((file, index) => (
          // They have no ids, and two files can share a name.
          <li key={index} className="fr:max-w-full">
            <a
              {...pressAttributes("report-parts: reported file")}
              href={file.download_url}
              target="_blank"
              rel="noreferrer"
              download={file.filename}
              className={`fr:flex fr:max-w-full fr:items-center fr:rounded-control fr:border fr:border-line fr:px-2 fr:py-1.5 fr:text-text ${FOCUS_CLASS}`}
            >
              {isViewableImage(file.content_type) ? (
                /* A plain <img>, as in the chat timeline: the src is a
                   per-request signed Storage URL that /_next/image would
                   strip the signature from. */
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={file.download_url}
                  alt={file.filename}
                  className="fr:max-h-photo fr:max-w-full fr:rounded-control"
                />
              ) : (
                <ReportedFileLine name={file.filename} bytes={file.byte_size} />
              )}
            </a>
          </li>
        ))}
      </ul>
      {missing > 0 ? (
        <p className="fr:m-0 fr:text-meta fr:text-bad">
          {WORDS.partial(missing)}
        </p>
      ) : null}
    </>
  );
}
