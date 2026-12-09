"use client";

import { useRef, useState } from "react";
import { Download, FileText, RefreshCw, Trash2, Upload } from "lucide-react";
import {
  useConfirmMinutesFile,
  useMinutesFile,
  useRemoveMinutesFile,
  useRequestMinutesFileUploadUrl,
} from "@repo/hooks";
import { uploadedLine } from "@repo/hooks/document-library";
import { formatDay } from "@repo/formatting";
import { MINUTES_FILE_COPY, acceptAttribute } from "@repo/validation";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { FOCUS_RING_OFFSET } from "@/components/ui/focus";
import { EYEBROW } from "@/components/ui/typography";
import { RowMenu, type RowMenuEntry } from "@/components/shared/row-menu";
import { useConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  inspectDocumentFile,
  putDocumentFile,
} from "@repo/hooks/document-file-upload";
import { ZIP_REFUSAL } from "@/lib/documents/folder-import";
import { useToast } from "@/lib/hooks/use-toast";
import { cn, getErrorMessage } from "@/lib/utils";

/**
 * A meeting's uploaded minutes (#6313; `spec/behavior/meetings.md`
 * § Uploaded minutes): the recording secretary's own minutes file, one row
 * under Frapp's minutes, as BoardEffect and Diligent keep a board's minutes
 * document with its meeting and Notion keeps a file in a meeting's notes.
 *
 * The row is the file's name over Documents' uploaded line ("Uploaded
 * November 30 by Eli Sorensen"), with a Download glyph; whoever may edit the
 * minutes also gets Replace file in its menu, and they and the file's
 * uploader Remove file. With no file, editors get Upload minutes; a reader
 * with no file to read sees nothing. The server decides all of it
 * (`can_manage`, `can_remove`, and a 404 to a reader the minutes leave out),
 * so nothing here re-derives who may.
 *
 * The file is saved, never loaded as a page, which keeps the trust rule
 * Documents' viewer keeps for a member's upload.
 */
export function UploadedMinutes({ meetingId }: { meetingId: string }) {
  const { toast } = useToast();
  const { confirm, confirmDialog } = useConfirmDialog();
  const state = useMinutesFile(meetingId);
  const requestUpload = useRequestMinutesFileUploadUrl(meetingId);
  const confirmUpload = useConfirmMinutesFile(meetingId);
  const remove = useRemoveMinutesFile(meetingId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function upload(file: File) {
    const inspected = inspectDocumentFile(file, ZIP_REFUSAL);
    if (!inspected.ok) {
      toast({
        title: MINUTES_FILE_COPY.uploadFailed,
        description: inspected.description,
        variant: "destructive",
      });
      return;
    }
    const contentType = inspected.contentType;
    const body = {
      filename: file.name,
      content_type: contentType,
      size_bytes: file.size,
    };
    setUploading(true);
    try {
      const storagePath = await putDocumentFile(file, contentType, () =>
        requestUpload.mutateAsync(body),
      );
      await confirmUpload.mutateAsync({ ...body, storage_path: storagePath });
    } catch (error) {
      toast({
        title: MINUTES_FILE_COPY.uploadFailed,
        description: getErrorMessage(error, "Try the upload again."),
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  }

  async function removeFile() {
    const ok = await confirm({
      title: MINUTES_FILE_COPY.removeTitle,
      description: MINUTES_FILE_COPY.removeBody,
      confirmLabel: MINUTES_FILE_COPY.remove,
      tone: "destructive",
    });
    if (!ok) return;
    try {
      await remove.mutateAsync();
    } catch (error) {
      toast({
        title: MINUTES_FILE_COPY.removeFailed,
        description: getErrorMessage(error, "Try again in a moment."),
        variant: "destructive",
      });
    }
  }

  const data = state.data;
  if (!data) return null;
  const { file, can_manage: canManage, can_remove: canRemove } = data;
  if (!file && !canManage) return null;

  const choose = () => {
    if (!uploading) inputRef.current?.click();
  };
  const input = canManage ? (
    <input
      ref={inputRef}
      type="file"
      hidden
      tabIndex={-1}
      aria-hidden
      accept={acceptAttribute("document")}
      data-testid="minutes-file-input"
      onChange={(event) => {
        const picked = event.target.files?.[0];
        // Cleared, so picking the same file again still fires a change.
        event.target.value = "";
        if (picked) void upload(picked);
      }}
    />
  ) : null;

  if (!file) {
    return (
      <div className="border-t border-border pt-6">
        {input}
        <Button
          variant="action"
          disabled={uploading}
          aria-busy={uploading || undefined}
          onClick={choose}
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          {uploading ? MINUTES_FILE_COPY.uploading : MINUTES_FILE_COPY.upload}
        </Button>
      </div>
    );
  }

  const meta = uploadedLine(formatDay(file.uploaded_at), file.uploaded_by_name);
  const entries: RowMenuEntry[] = [
    {
      type: "item",
      key: "download",
      label: MINUTES_FILE_COPY.download,
      icon: Download,
      href: file.download_url,
    },
    ...(canManage
      ? ([
          {
            type: "item",
            key: "replace",
            label: MINUTES_FILE_COPY.replace,
            icon: RefreshCw,
            disabled: uploading,
            onSelect: choose,
          },
        ] satisfies RowMenuEntry[])
      : []),
    // Its uploader may remove it without editing the minutes (#6313).
    ...(canRemove
      ? ([
          { type: "separator", key: "sep" },
          {
            type: "item",
            key: "remove",
            label: MINUTES_FILE_COPY.remove,
            icon: Trash2,
            destructive: true,
            disabled: remove.isPending,
            onSelect: () => void removeFile(),
          },
        ] satisfies RowMenuEntry[])
      : []),
  ];

  return (
    <section
      aria-labelledby={`minutes-file-${meetingId}`}
      className="space-y-3 border-t border-border pt-6"
    >
      <h3 id={`minutes-file-${meetingId}`} className={`${EYEBROW} text-muted`}>
        {MINUTES_FILE_COPY.label}
      </h3>
      {input}
      <RowMenu entries={entries} label={`More for ${file.file_name}`}>
        {(menuButton) => (
          <div
            className={cn(
              "group flex items-center gap-2 rounded-lg border p-3 text-sm",
              uploading && "opacity-60",
            )}
            aria-busy={uploading || undefined}
          >
            <FileText
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <a
                href={file.download_url}
                className={cn(
                  "block truncate font-semibold hover:underline",
                  FOCUS_RING_OFFSET,
                )}
              >
                {file.file_name}
              </a>
              {meta ? (
                <p className="truncate text-caption text-muted-foreground">
                  {meta}
                </p>
              ) : null}
            </div>
            <IconButton
              asChild
              label={`${MINUTES_FILE_COPY.download} ${file.file_name}`}
            >
              <a href={file.download_url}>
                <Download className="h-4 w-4" aria-hidden="true" />
              </a>
            </IconButton>
            {menuButton}
          </div>
        )}
      </RowMenu>
      {confirmDialog}
    </section>
  );
}
