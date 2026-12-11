"use client";

import { DISCORD_ROUTES_WRITE_FOR_MEMBERS } from "@/lib/discord-error-copy";
import { useCallback, useState } from "react";
import type { StagedExport } from "@repo/hooks/discord-import/staged";
import {
  EXPORT_UPLOAD_COPY,
  uploadDiscordExport,
  type ConfirmUploadsRequest,
  type UploadTicket,
  type UploadUrlRequest,
} from "@repo/hooks/discord-import/export-upload";
import {
  meterFillClassName,
  meterTrackClassName,
} from "@/components/shared/meter";
import { Label } from "@/components/ui/label";
import { useToast } from "@/lib/hooks/use-toast";
import { getErrorMessage } from "@/lib/utils";

export type { UploadTicket };

type Mutation<TVars, TData> = {
  mutateAsync: (vars: TVars) => Promise<TData>;
  isPending: boolean;
};

/**
 * Folder picker, header scan, and direct-to-storage upload.
 *
 * The bytes never touch the API: the browser asks for a signed URL per file and
 * PUTs to storage itself. That is what makes a multi-gigabyte archive possible
 * at all against an API instance sized in hundreds of megabytes.
 */
export function UploadStep({
  importId,
  alreadyUploaded,
  requestUrls,
  confirmUploads,
  onStaged,
}: {
  importId: string;
  /** Relative paths the manifest already records as uploaded. */
  alreadyUploaded: ReadonlySet<string>;
  requestUrls: Mutation<UploadUrlRequest, UploadTicket[]>;
  confirmUploads: Mutation<ConfirmUploadsRequest, unknown>;
  onStaged: (staged: StagedExport) => void;
}) {
  const { toast } = useToast();
  const [status, setStatus] = useState<
    "idle" | "reading" | "uploading" | "done"
  >("idle");
  const [uploaded, setUploaded] = useState(0);
  const [total, setTotal] = useState(0);
  const [failures, setFailures] = useState<string[]>([]);
  // Why the server refused to register files, kept in state rather than only
  // toasted: a toast is dismissible and the failures panel is the surface an
  // admin is still looking at when they decide what to do next.
  const [mintFailure, setMintFailure] = useState<string | null>(null);
  // Files the run never sent, because it stopped early. Distinct from
  // `failures`, which holds only what was sent and refused.
  const [unattempted, setUnattempted] = useState(0);

  const handleFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      try {
        // The scan, signed uploads and confirms are shared with the new
        // tree's step (`@repo/hooks/discord-import/export-upload`).
        const staged = await uploadDiscordExport({
          files: Array.from(fileList),
          importId,
          alreadyUploaded,
          requestUrls: (vars) => requestUrls.mutateAsync(vars),
          confirmUploads: (vars) => confirmUploads.mutateAsync(vars),
          errorOptions: DISCORD_ROUTES_WRITE_FOR_MEMBERS,
          progress: {
            reading: () => {
              setStatus("reading");
              setFailures([]);
              setMintFailure(null);
              setUnattempted(0);
              setUploaded(0);
            },
            uploading: (count) => {
              setTotal(count);
              setStatus("uploading");
            },
            failed: (paths) => setFailures((prev) => [...prev, ...paths]),
            settled: (count) => setUploaded((prev) => prev + count),
            mintRefused: setMintFailure,
            unattempted: setUnattempted,
            tell: (line) =>
              toast({ variant: "destructive", description: line }),
          },
        });
        setStatus("done");
        onStaged(staged);
      } catch (error) {
        // This runs as `void handleFiles(...)`, so an escaping rejection would
        // leave the screen frozen with the input disabled, no error, and no way
        // forward — after the admin had already uploaded gigabytes.
        setStatus("idle");
        toast({
          variant: "destructive",
          description: getErrorMessage(
            error,
            EXPORT_UPLOAD_COPY.failed,
            DISCORD_ROUTES_WRITE_FOR_MEMBERS,
          ),
        });
      }
    },
    [alreadyUploaded, confirmUploads, importId, onStaged, requestUrls, toast],
  );

  const percent = total === 0 ? 0 : Math.round((uploaded / total) * 100);

  return (
    <div className="space-y-4">
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>
          Export your server with DiscordChatExporter, then pick the export
          folder below. Frapp uploads the files straight from your browser.
        </p>
        <pre className="overflow-x-auto rounded-md border border-border bg-surface-1 p-3 text-xs">
          <code>
            DiscordChatExporter.Cli exportguild -t &lt;token&gt; -g &lt;server
            id&gt; -f Json --media --utc --partition 8mb -o export/
          </code>
        </pre>
        {/* #2858. An upload's range is set here, not at review: by then its
            media is already uploaded. `--after` is ExportCommandBase's, so
            exportguild takes it (checked against DiscordChatExporter's
            source, 2026-09-29). */}
        <p className="text-xs">
          To leave out old history, add{" "}
          <code className="rounded bg-surface-1 px-1">--after 2023-01-01</code>{" "}
          with your own date. Older messages and their media then stay out of
          the export and the upload.
        </p>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="discord-export-folder">Export folder</Label>
        <input
          id="discord-export-folder"
          type="file"
          multiple
          // Non-standard but universally supported; the React types do not
          // declare it, hence the cast.
          {...({ webkitdirectory: "" } as Record<string, string>)}
          onChange={(event) => void handleFiles(event.target.files)}
          disabled={status === "reading" || status === "uploading"}
          className="text-sm"
        />
      </div>

      {status !== "idle" ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-sm">
            <span>
              {status === "reading"
                ? "Reading the export…"
                : status === "uploading"
                  ? "Uploading"
                  : "Upload complete"}
            </span>
            {/* The bar is aria-hidden, so this text is the accessible signal —
                not a redundant caption. */}
            <span className="text-muted-foreground">
              {uploaded} of {total} files · {percent}%
            </span>
          </div>
          <div aria-hidden="true" className={meterTrackClassName}>
            <div
              className={meterFillClassName}
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      ) : null}

      {failures.length > 0 ? (
        <div className="rounded-md border border-border p-3 text-sm">
          <p className="font-semibold text-destructive-text">
            {failures.length + unattempted} file(s) did not upload
            {unattempted > 0
              ? `, ${unattempted} of them were never attempted because the upload stopped early`
              : null}
          </p>
          {/*
            When the server said why, say that instead of guessing. The generic
            advice below is actively wrong for an archive-quota refusal: re-picking
            the folder is refused identically every time, and the cause is not the
            100 MB per-file limit it names.
          */}
          {mintFailure ? (
            <p className="mt-1 text-destructive-text">{mintFailure}</p>
          ) : (
            <p className="mt-1 text-muted-foreground">
              Pick the folder again to retry. Frapp re-sends only what is
              missing. Files over 100 MB cannot be imported.
            </p>
          )}
          <ul className="mt-2 max-h-32 space-y-0.5 overflow-y-auto text-xs text-muted-foreground">
            {failures.slice(0, 20).map((path) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {status === "done" && failures.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Uploaded. Next, decide where each Discord channel should land.
        </p>
      ) : null}
    </div>
  );
}
