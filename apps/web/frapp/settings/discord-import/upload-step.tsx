"use client";

import { DISCORD_ROUTES_WRITE_FOR_MEMBERS } from "@/lib/discord-error-copy";
import { useCallback, useId, useRef, useState } from "react";
import type { StagedExport } from "@repo/hooks/discord-import/staged";
import {
  EXPORT_UPLOAD_COPY,
  uploadDiscordExport,
  type ConfirmUploadsRequest,
  type UploadTicket,
  type UploadUrlRequest,
} from "@repo/hooks/discord-import/export-upload";
import { errorCopy } from "@repo/hooks/error-copy";
import { Button } from "../../ui/button";
import { Group, Row } from "../../ui/row";
import { ErrorCard } from "../../ui/states";
import { toast } from "../../ui/toast";

export type { UploadTicket };

type Mutation<TVars, TData> = {
  mutateAsync: (vars: TVars) => Promise<TData>;
  isPending: boolean;
};

type Status = "idle" | "reading" | "uploading" | "done";

const STATUS_LINE: Record<Exclude<Status, "idle">, string> = {
  reading: "Reading the export…",
  uploading: "Uploading",
  done: "Upload complete",
};

const MUTED_CLASS = "fr:m-0 fr:text-label fr:text-text-muted";
const CODE_CLASS =
  "fr:rounded-mark fr:bg-fill-active fr:px-1 fr:py-0.5 fr:font-mono fr:text-meta";

/**
 * Folder picker, header scan, and direct-to-storage upload (#7697).
 *
 * The run itself (the scan, the signed PUTs, the batched confirms, the stop
 * after three refused batches, the resume past `alreadyUploaded`) is
 * `@repo/hooks/discord-import/export-upload`, shared with today's step; this
 * draws its progress: a row with the count and a bar, and what didn't land.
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
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [status, setStatus] = useState<Status>("idle");
  const [uploaded, setUploaded] = useState(0);
  const [total, setTotal] = useState(0);
  const [failures, setFailures] = useState<string[]>([]);
  // Why the server refused to register files, kept in state rather than only
  // toasted: a toast goes away, and the failures are what the admin is still
  // looking at when they decide what to do next.
  const [mintFailure, setMintFailure] = useState<string | null>(null);
  // Files the run never sent, because it stopped early. Distinct from
  // `failures`, which holds only what was sent and refused.
  const [unattempted, setUnattempted] = useState(0);

  const handleFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      try {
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
            tell: (line) => toast({ line, track: "upload-step: line" }),
          },
        });
        setStatus("done");
        onStaged(staged);
      } catch (error) {
        // This runs as `void handleFiles(...)`, so an escaping rejection would
        // leave the screen frozen with the picker held, no error and no way
        // forward, after the admin had already uploaded gigabytes.
        setStatus("idle");
        toast({
          line: errorCopy(
            error,
            EXPORT_UPLOAD_COPY.failed,
            DISCORD_ROUTES_WRITE_FOR_MEMBERS,
          ),
        });
      }
    },
    [alreadyUploaded, confirmUploads, importId, onStaged, requestUrls],
  );

  const busy = status === "reading" || status === "uploading";
  const percent = total === 0 ? 0 : Math.round((uploaded / total) * 100);
  const progressLine = `${uploaded} of ${total} files · ${percent}%`;

  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <div className="fr:flex fr:flex-col fr:gap-2">
        <p className={MUTED_CLASS}>
          Export your server with DiscordChatExporter, then pick the export
          folder below. Frapp uploads the files straight from your browser.
        </p>
        <pre className="fr:m-0 fr:overflow-x-auto fr:rounded-tile fr:bg-fill-active fr:px-3 fr:py-2 fr:font-mono fr:text-meta fr:whitespace-pre-wrap fr:text-text">
          <code>
            DiscordChatExporter.Cli exportguild -t &lt;token&gt; -g &lt;server
            id&gt; -f Json --media --utc --partition 8mb -o export/
          </code>
        </pre>
        {/* #2858. An upload's range is set here, not at review: by then its
            media is already uploaded. `--after` is ExportCommandBase's, so
            exportguild takes it (checked 2026-09-29). */}
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          To leave out old history, add{" "}
          <code className={CODE_CLASS}>--after 2023-01-01</code> with your own
          date. Older messages and their media then stay out of the export and
          the upload.
        </p>
      </div>

      <div className="fr:flex fr:flex-col fr:gap-2">
        <Group>
          <Row
            title={
              <label htmlFor={inputId} className="fr:cursor-pointer">
                Export folder
              </label>
            }
            meta={status === "idle" ? undefined : STATUS_LINE[status]}
            trailing={
              <>
                {status === "idle" ? null : (
                  // The bar below is hidden from a screen reader, so this
                  // count is the accessible signal, not a caption.
                  <span className="fr:text-meta fr:text-text-muted">
                    {progressLine}
                  </span>
                )}
                <Button
                  size="small"
                  pending={busy}
                  onClick={() => input.current?.click()}
                >
                  Choose folder
                </Button>
              </>
            }
          />
        </Group>
        <input
          ref={input}
          id={inputId}
          type="file"
          multiple
          hidden
          // Non-standard but universally supported; React's types do not
          // declare it, hence the cast.
          {...({ webkitdirectory: "" } as Record<string, string>)}
          disabled={busy}
          onChange={(event) => {
            void handleFiles(event.target.files);
          }}
        />
        {status === "idle" ? null : (
          <div
            aria-hidden="true"
            className="fr:h-1 fr:overflow-hidden fr:rounded-full fr:bg-fill-active"
          >
            <div
              className="fr:h-full fr:bg-text-muted fr:transition-all"
              style={{ width: `${percent}%` }}
            />
          </div>
        )}
      </div>

      {failures.length > 0 ? (
        <div className="fr:flex fr:flex-col fr:gap-2">
          <ErrorCard
            title={`${failures.length + unattempted} file(s) did not upload${
              unattempted > 0
                ? `, ${unattempted} of them were never attempted because the upload stopped early`
                : ""
            }`}
            // When the server said why, say that instead of guessing. The
            // generic advice is wrong for an archive-quota refusal: re-picking
            // is refused identically, and the 100 MB limit is not the cause.
            body={
              mintFailure ??
              "Pick the folder again to retry. Frapp re-sends only what is missing. Files over 100 MB cannot be imported."
            }
          />
          <ul className="fr:m-0 fr:flex fr:max-h-picker-list fr:list-none fr:flex-col fr:gap-0.5 fr:overflow-y-auto fr:px-1 fr:text-meta fr:text-text-muted">
            {failures.slice(0, 20).map((path) => (
              <li key={path} className="fr:truncate">
                {path}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {status === "done" && failures.length === 0 ? (
        <p className={MUTED_CLASS}>
          Uploaded. Next, decide where each Discord channel should land.
        </p>
      ) : null}
    </div>
  );
}
