"use client";

import { Plus, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import {
  RESOURCES_WORDS,
  UPLOAD_WORDS,
  folderChoice,
  uploadFolderChoices,
  useAddGoogleDriveLink,
  useConfirmDocumentUpload,
  useGoogleDriveLinkInfo,
  useRequestDocumentUploadUrl,
  useResourceUploadQueue,
  type ResourcesData,
  type UploadRow,
  type UploadRowState,
} from "@repo/hooks";
import {
  inspectDocumentFile,
  putDocumentFile,
} from "@repo/hooks/document-file-upload";
import { errorCopy } from "@repo/hooks/error-copy";
import { localIsoDate } from "@repo/formatting";
import type { StatusSymbolName } from "@repo/validation";
import { toastLine } from "../root/toast-bridge";
import { Button } from "../ui/button";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";
import { FileLead } from "./resource-rows";

/** Each row's state as the kit's status symbol (rulebook § 5). */
export const UPLOAD_STATUS: Record<UploadRowState, StatusSymbolName> = {
  waiting: "waiting",
  sending: "waiting",
  filed: "done",
  refused: "absent",
};

/** The top of Documents, as the picker keys it. */
const TOP = "\u0000top";

/**
 * Upload and Upload here (3C6, #7298): the Resources pane turns into the
 * upload, a row per file saying how far it got (Delphi's and AirOps' uploads
 * on Mobbin), the folder preset to where the member stood, and a Google
 * Drive file added by its link under it. Back returns to that place; the
 * upload goes on while the rows show.
 *
 * Every file goes through the shared allowlist before a link is asked for
 * (`@repo/hooks/document-file-upload`), then the same signed link and
 * confirm a single upload makes, so a refusal is the API's own words on its
 * row.
 */
export function ResourceUploadPane({
  data,
  folder: preset,
  onBack,
}: {
  data: ResourcesData;
  /** The folder it opens on, by its full name; null for the top. */
  folder: string | null;
  onBack: () => void;
}) {
  const choices = uploadFolderChoices(
    data.folderRows ?? [],
    data.viewer,
    RESOURCES_WORDS.top,
  );
  const [folder, setFolder] = useState<string | null>(() =>
    choices.some((choice) => choice.name === preset)
      ? preset
      : (choices[0]?.name ?? null),
  );
  const requestUrl = useRequestDocumentUploadUrl();
  const confirm = useConfirmDocumentUpload();
  const queue = useResourceUploadQueue<File>(async (file, into) => {
    const inspected = inspectDocumentFile(file);
    if (!inspected.ok) return inspected.description;
    try {
      const storagePath = await putDocumentFile(file, inspected.contentType, () =>
        requestUrl.mutateAsync({
          filename: file.name,
          content_type: inspected.contentType,
          size_bytes: file.size,
        }),
      );
      await confirm.mutateAsync({
        storage_path: storagePath,
        title: file.name,
        content_type: inspected.contentType,
        byte_size: file.size,
        effective_date: localIsoDate(new Date()),
        ...(into ? { folder: into } : {}),
      });
      return null;
    } catch (error) {
      return errorCopy(error, undefined, { serverWritesForMembers: true });
    }
  });
  const input = useRef<HTMLInputElement>(null);
  const where = folderChoice(folder, RESOURCES_WORDS.top);

  const add = (files: FileList | null) => {
    if (!files) return;
    queue.add(
      [...files].map((file) => {
        const inspected = inspectDocumentFile(file);
        return {
          name: file.name,
          file,
          refusal: inspected.ok ? null : inspected.description,
        };
      }),
    );
  };

  const send = async () => {
    if (queue.summary.finished) {
      onBack();
      return;
    }
    await queue.start(folder);
  };
  // The toast once every row has been tried, then the main button is Done.
  const [said, setSaid] = useState<string | null>(null);
  if (queue.summary.line && queue.summary.line !== said && !queue.sending) {
    setSaid(queue.summary.line);
    toast({ line: queue.summary.line });
  }

  const unmet =
    queue.summary.waiting === 0 && !queue.summary.finished
      ? UPLOAD_WORDS.noFiles
      : null;
  return (
    <Pane aria-label={UPLOAD_WORDS.title}>
      <PaneHeader
        title={UPLOAD_WORDS.title}
        back={{ to: RESOURCES_WORDS.documents, onBack }}
        compact
        action={
          <Button
            variant="main"
            size="small"
            unmet={unmet}
            pending={queue.sending}
            onClick={() => void send()}
          >
            {queue.summary.finished
              ? UPLOAD_WORDS.done
              : UPLOAD_WORDS.send(Math.max(queue.summary.waiting, 1))}
          </Button>
        }
      />
      <PaneBody className="fr:gap-4">
        <h2 className="fr:m-0 fr:text-title fr:font-semibold">
          {folder ? UPLOAD_WORDS.uploadHere(where.label) : UPLOAD_WORDS.title}
        </h2>
        <Group>
          <div className="fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:px-4 fr:py-2">
            <span className="fr:text-label fr:text-text-muted">
              {UPLOAD_WORDS.folder}
            </span>
            <Picker
              label={UPLOAD_WORDS.folder}
              value={folder ?? TOP}
              disabled={queue.sending}
              align="end"
              options={choices.map((choice) => ({
                value: choice.name ?? TOP,
                label: choice.label,
                detail: choice.path ?? undefined,
              }))}
              onChange={(value) => setFolder(value === TOP ? null : value)}
            />
          </div>
        </Group>
        <Group>
          {queue.rows.map((row) => (
            <UploadFileRow
              key={row.key}
              row={row}
              onRemove={() => queue.remove(row.key)}
            />
          ))}
          <div className="fr:border-t fr:border-line fr:px-2 fr:py-1.5 fr:first:border-t-0">
            <Button size="small" onClick={() => input.current?.click()}>
              <Plus aria-hidden="true" />
              {UPLOAD_WORDS.addFiles}
            </Button>
          </div>
        </Group>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            add(event.target.files);
            event.target.value = "";
          }}
        />
        <DriveLinkField folder={folder} />
      </PaneBody>
    </Pane>
  );
}

function UploadFileRow({
  row,
  onRemove,
}: {
  row: UploadRow<File>;
  onRemove: () => void;
}) {
  return (
    <div className="fr:border-t fr:border-line fr:first:border-t-0">
      <Row
        lead={<FileLead doc={{ title: row.name, content_type: row.file.type }} />}
        title={row.name}
        meta={row.reason ?? UPLOAD_WORDS.states[row.state]}
        trailing={
          <>
            <StatusSymbol
              status={UPLOAD_STATUS[row.state]}
              word={UPLOAD_WORDS.states[row.state]}
            />
            {row.state === "waiting" || row.state === "refused" ? (
              <IconButton
                size="small"
                label={UPLOAD_WORDS.remove(row.name)}
                onClick={onRemove}
              >
                <X aria-hidden="true" />
              </IconButton>
            ) : null}
          </>
        }
      />
    </div>
  );
}

/**
 * A Google Drive file by its link (`chapter-docs.md` § Google Drive file by
 * link): Frapp copies it in now and keeps it matching Drive. Shown only
 * where the server offers Drive.
 */
function DriveLinkField({ folder }: { folder: string | null }) {
  const info = useGoogleDriveLinkInfo();
  const addLink = useAddGoogleDriveLink();
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!info.data?.available) return null;
  const email = info.data.service_account_email;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = link.trim();
    if (!trimmed) return;
    addLink.mutate(
      { link: trimmed, folder },
      {
        onSuccess: (doc) => {
          setLink("");
          setError(null);
          toast({ line: UPLOAD_WORDS.driveLinkAdded(doc.title) });
        },
        onError: (failure) => setError(errorCopy(failure, undefined, { serverWritesForMembers: true })),
      },
    );
  };

  return (
    <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-2">
      <Field label={UPLOAD_WORDS.driveLink} error={error}>
        <div className="fr:flex fr:gap-2">
          <TextField
            size="base"
            value={link}
            placeholder={UPLOAD_WORDS.driveLinkPlaceholder}
            onChange={(event) => {
              setLink(event.target.value);
              setError(null);
            }}
          />
          <Button
            type="submit"
            size="base"
            pending={addLink.isPending}
            unmet={link.trim() ? null : UPLOAD_WORDS.driveLinkPlaceholder}
          >
            {UPLOAD_WORDS.driveLinkAdd}
          </Button>
        </div>
      </Field>
      {email ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {UPLOAD_WORDS.driveLinkShare(email)}
        </p>
      ) : null}
    </form>
  );
}

/** Says a refusal in a toast, under what was being done. */
export function refusalToast(title: string, error: unknown) {
  toast({ line: toastLine(title, errorCopy(error, undefined, { serverWritesForMembers: true })) });
}
