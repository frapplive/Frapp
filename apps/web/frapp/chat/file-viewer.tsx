"use client";

import { useMessageAttachments, type MessageAttachment } from "@repo/hooks";
import { useLinkRecord } from "@repo/hooks/file-opened";
import { useHeldLink } from "@repo/hooks/held-link";
import { CONTROL_WORDS, PHOTOS_COPY } from "@repo/validation";
import { IconButton, IconLink } from "@repo/ui/web/icon-button";
import { Viewer, ViewerClose } from "@repo/ui/web/viewer";
import { FileSkeleton, PdfFile } from "../resources/file-view";

/**
 * A message's PDF opened large, in the frame its photos open in and the viewer
 * Documents uses: its name, Download and Close over the pages. WhatsApp and
 * Slack open one over the conversation the same way.
 */
export function MessageFileViewer({
  file,
  channelId,
  onClose,
}: {
  /** The file shown, or null while the viewer is closed. */
  file: MessageAttachment | null;
  channelId: string;
  onClose: () => void;
}) {
  return (
    <Viewer open={file !== null} onClose={onClose} label={file?.filename ?? ""}>
      {file ? (
        <>
          <header
            data-viewer-chrome
            className="fr:flex fr:h-pane-header fr:shrink-0 fr:items-center fr:gap-3 fr:pr-3.5 fr:pl-5"
          >
            <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold fr:text-text">
              {file.filename}
            </span>
            <IconLink
              symbol="download"
              label={PHOTOS_COPY.download}
              href={file.download_url}
              download={file.filename}
            />
            <ViewerClose asChild>
              <IconButton symbol="close" label={CONTROL_WORDS.close} />
            </ViewerClose>
          </header>
          {/* A press beside a page is part of reading it, never a close. */}
          <div
            data-viewer-hold
            className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col"
          >
            <OpenFile key={file.id} file={file} channelId={channelId} />
          </div>
        </>
      ) : null}
    </Viewer>
  );
}

/** The pages, from a link read again when the row's is no longer new. */
function OpenFile({
  file,
  channelId,
}: {
  file: MessageAttachment;
  channelId: string;
}) {
  const query = useMessageAttachments(channelId, file.message_id, true);
  // From this read and not the row's `file`, which is a render behind it: a
  // retry would hold on to the link that just failed.
  const now = query.data?.find(({ id }) => id === file.id) ?? file;
  const { url, attempt, retry } = useHeldLink(query, now.download_url);
  useLinkRecord(url ? "here" : "coming", { from: "chat", type: "pdf" });
  if (!url) return <FileSkeleton fillsWindow />;
  return (
    <PdfFile
      key={attempt}
      url={url}
      title={file.filename}
      onRetry={retry}
      freshUrl={async () => {
        const { data } = await query.refetch();
        return data?.find(({ id }) => id === file.id)?.download_url ?? null;
      }}
      from="chat"
      fillsWindow
    />
  );
}
