"use client";

import { useMessageAttachments, type MessageAttachment } from "@repo/hooks";
import { useLinkRecord } from "@repo/hooks/file-opened";
import { useHeldLink } from "@repo/hooks/held-link";
import { PHOTOS_COPY } from "@repo/validation";
import { IconLink } from "@repo/ui/web/icon-button";
import { FileSkeleton, PdfFile } from "../resources/file-view";
import { FileViewer } from "../ui/file-viewer";

/** A message's PDF opened large, in the viewer Documents uses, with Download. */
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
    <FileViewer
      name={file?.filename ?? null}
      onClose={onClose}
      actions={
        file ? (
          <IconLink
            symbol="download"
            label={PHOTOS_COPY.download}
            href={file.download_url}
            download={file.filename}
          />
        ) : null
      }
    >
      {file ? (
        <OpenFile key={file.id} file={file} channelId={channelId} />
      ) : null}
    </FileViewer>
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
