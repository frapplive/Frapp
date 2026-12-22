"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  DOCUMENT_TYPES_WORDS,
  NO_DOCUMENT_TYPE,
  RESOURCES_WORDS,
  TOP_FOLDER_VALUE,
  documentTypeChoices,
  documentTypeRows,
  UPLOAD_ROW_STATUS,
  UPLOAD_WORDS,
  folderChoice,
  placeNamer,
  uploadFolderChoices,
  useAddGoogleDriveLink,
  useConfirmDocumentUpload,
  useDocumentTypes,
  useGoogleDriveLinkInfo,
  useRequestDocumentUploadUrl,
  useResourceUploadQueue,
  type ResourcesData,
  type UploadRow,
} from "@repo/hooks";
import {
  inspectDocumentFile,
  putDocumentFile,
  titleFromFilename,
} from "@repo/hooks/document-file-upload";
import { errorCopy } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import { localIsoDate } from "@repo/formatting";
import { CONTROL_WORDS, acceptAttribute } from "@repo/validation";
import { Button } from "../ui/button";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { FileLead } from "./resource-rows";

/**
 * Upload and Upload here (3C6, #7298): the Resources pane turns into the
 * upload, a row per file saying how far it got (Delphi's and AirOps' uploads
 * on Mobbin), the folder preset to where the member stood, the type every
 * file is filed under (#7900), and a Google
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
  onImportFolder,
}: {
  data: ResourcesData;
  /** The folder it opens on, by its full name; null for the top. */
  folder: string | null;
  onBack: () => void;
  /**
   * Opens Import a folder (#7900 row 6), for whoever may upload documents;
   * unset for one who may only add to a folder they can edit.
   */
  onImportFolder?: () => void;
}) {
  const named = data.index ? placeNamer(data.index) : undefined;
  const choices = uploadFolderChoices(
    data.folderRows ?? [],
    data.viewer,
    RESOURCES_WORDS.top,
    named,
  );
  const [folder, setFolder] = useState<string | null>(() =>
    choices.some((choice) => choice.name === preset)
      ? preset
      : (choices[0]?.name ?? null),
  );
  // The chapter's type, picked for every file this run sends (#7900 row 5);
  // the list is kept in Settings › Resources › Document types.
  const types = documentTypeRows(useDocumentTypes().data);
  const [documentType, setDocumentType] = useState<string | null>(null);
  const requestUrl = useRequestDocumentUploadUrl();
  const confirm = useConfirmDocumentUpload();
  const queue = useResourceUploadQueue<File>(async (file, into) => {
    const inspected = inspectDocumentFile(file);
    if (!inspected.ok) return inspected.description;
    try {
      const storagePath = await putDocumentFile(
        file,
        inspected.contentType,
        () =>
          requestUrl.mutateAsync({
            filename: file.name,
            content_type: inspected.contentType,
            size_bytes: file.size,
          }),
      );
      await confirm.mutateAsync({
        storage_path: storagePath,
        title: titleFromFilename(file.name),
        content_type: inspected.contentType,
        byte_size: file.size,
        effective_date: localIsoDate(new Date()),
        ...(into ? { folder: into } : {}),
        ...(documentType ? { document_type: documentType } : {}),
      });
      return null;
    } catch (error) {
      return errorCopy(error, undefined, { serverWritesForMembers: true });
    }
  });
  const input = useRef<HTMLInputElement>(null);
  const where = folderChoice(folder, RESOURCES_WORDS.top, named);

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

  // Once every row has been tried, the main button is Done; the run's line
  // is said once, when it ends.
  const send = async (retry = false) => {
    if (queue.summary.finished && !retry) {
      onBack();
      return;
    }
    const line = await queue.start(folder, { retry });
    if (line) toast({ line, track: "resource-upload: line" });
  };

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
            track="resource-upload: done"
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
              value={folder ?? TOP_FOLDER_VALUE}
              disabled={queue.sending}
              align="end"
              options={choices.map((choice) => ({
                value: choice.name ?? TOP_FOLDER_VALUE,
                label: choice.label,
                detail: choice.path ?? undefined,
              }))}
              onChange={(value) =>
                setFolder(value === TOP_FOLDER_VALUE ? null : value)
              }
            />
          </div>
          {types.length > 0 ? (
            <div className="fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:border-t fr:border-line fr:px-4 fr:py-2">
              <span className="fr:text-label fr:text-text-muted">
                {DOCUMENT_TYPES_WORDS.type}
              </span>
              <Picker
                label={DOCUMENT_TYPES_WORDS.type}
                value={documentType ?? NO_DOCUMENT_TYPE}
                disabled={queue.sending}
                align="end"
                options={documentTypeChoices(types)}
                onChange={(value) =>
                  setDocumentType(value === NO_DOCUMENT_TYPE ? null : value)
                }
              />
            </div>
          ) : null}
        </Group>
        <Group>
          {queue.rows.map((row) => (
            <UploadFileRow
              key={row.key}
              row={row}
              onRemove={() => queue.remove(row.key)}
            />
          ))}
          <div className="fr:flex fr:gap-2 fr:border-t fr:border-line fr:px-2 fr:py-1.5 fr:first:border-t-0">
            <Button size="small" onClick={() => input.current?.click()}>
              <S.plus aria-hidden="true" />
              {UPLOAD_WORDS.addFiles}
            </Button>
            {onImportFolder ? (
              <Button size="small" onClick={onImportFolder}>
                <S.upFolder aria-hidden="true" />
                {UPLOAD_WORDS.importFolder}
              </Button>
            ) : null}
            {queue.summary.finished && queue.summary.retryable > 0 ? (
              <Button
                size="small"
                pending={queue.sending}
                onClick={() => void send(true)}
              >
                {UPLOAD_WORDS.tryAgain}
              </Button>
            ) : null}
          </div>
        </Group>
        <input
          ref={input}
          type="file"
          multiple
          accept={acceptAttribute("document")}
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
        lead={
          <FileLead doc={{ title: row.name, content_type: row.file.type }} />
        }
        title={row.name}
        meta={row.reason ?? UPLOAD_WORDS.states[row.state]}
        trailing={
          <>
            <StatusSymbol
              status={UPLOAD_ROW_STATUS[row.state]}
              word={UPLOAD_WORDS.states[row.state]}
            />
            {row.state === "waiting" || row.state === "refused" ? (
              <IconButton
                size="small"
                label={UPLOAD_WORDS.remove(row.name)}
                word={CONTROL_WORDS.remove}
                onClick={onRemove}
              >
                <S.close aria-hidden="true" />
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
  const problem = useFieldFailure();

  const add = () => {
    const trimmed = link.trim();
    if (!trimmed || addLink.isPending) return;
    problem.clear();
    addLink.mutate(
      { link: trimmed, folder },
      {
        onSuccess: (doc) => {
          setLink("");
          toast({
            line: UPLOAD_WORDS.driveLinkAdded(doc.title),
            track: "resource-upload: drive link added",
          });
        },
        onError: (error) =>
          problem.say(
            error,
            errorCopy(error, UPLOAD_WORDS.cantAddLink, {
              serverWritesForMembers: true,
            }),
            UPLOAD_WORDS.cantAddLink,
          ),
      },
    );
  };
  useFailureToast(problem.failure, {
    track: "resource-upload: drive link not added",
    retry: add,
  });

  if (!info.data?.available) return null;
  const email = info.data.service_account_email;

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        add();
      }}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <Field label={UPLOAD_WORDS.driveLink} error={problem.error}>
        <div className="fr:flex fr:gap-2">
          <TextField
            size="base"
            value={link}
            placeholder={UPLOAD_WORDS.driveLinkPlaceholder}
            onChange={(event) => {
              setLink(event.target.value);
              problem.clear();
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
