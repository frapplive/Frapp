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
  mayUploadDocuments,
  placeFromAddress,
  placeNamer,
  uploadFolderChoices,
  useAddGoogleDriveLink,
  useConfirmDocumentUpload,
  useDocumentTypes,
  useGoogleDriveLinkInfo,
  useRequestDocumentUploadUrl,
  useResourceUploadQueue,
  useResourcesData,
  type ResourcesData,
  type UploadRow,
} from "@repo/hooks";
import {
  inspectDocumentFile,
  putDocumentFile,
  titleFromFilename,
} from "@repo/hooks/document-file-upload";
import { fileKind } from "@repo/hooks/document-library";
import { errorCopy } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import { useKeptView } from "@repo/hooks/kept-view";
import { localIsoDate } from "@repo/formatting";
import {
  CONTROL_WORDS,
  WEB_ADDRESS_PARAMS,
  acceptAttribute,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { clearFailure, errorToast, toast } from "@repo/ui/web/toast";
import { DraftRestored } from "@repo/ui/web/unsaved-guard";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { useAddress } from "../shell/use-address";
import { importPath } from "./resource-paths";
import { FileLead } from "./resource-rows";
import { WaitingForLibrary, useDocumentsOpen } from "./resources-open";
import { useLeaveFiles } from "../ui/use-leave-files";
import { useRouter, useSearchParams } from "@repo/ui/web/page-move";

const P = WEB_ADDRESS_PARAMS.documents;

/**
 * Files that didn't go up. Taken down as they are sent again, and as the
 * folder or the type changes: its Try again sends them as they were set when
 * they failed, and the form's own as they are set.
 */
const NOT_UPLOADED = "resource-upload: not uploaded";

/**
 * Upload at its address (`uploadPath`), for whoever may add a file anywhere:
 * Upload documents, or Can edit in a folder.
 */
export function UploadRecord() {
  return useDocumentsOpen() ? (
    <OpenUpload />
  ) : (
    <OpeningForm heading={UPLOAD_WORDS.title} />
  );
}

function OpenUpload() {
  const router = useRouter();
  const params = useSearchParams();
  const { finish } = useAddress();
  const { chatOnly } = usePaidWriteHold();
  const data = useResourcesData();
  const uploads = mayUploadDocuments(data.viewer);
  const opens =
    uploads ||
    (!chatOnly && (data.folderRows ?? []).some((row) => row.my_can_add));
  useLeaveUnopened(data.index !== null && !opens);
  if (!data.index || !opens) {
    return <WaitingForLibrary heading={UPLOAD_WORDS.title} data={data} />;
  }
  const place = params.get(P.folder);
  const folder =
    placeFromAddress(data.index, place, params.get(P.type))?.folder?.name ??
    null;
  return (
    <ResourceUploadPane
      key={place}
      data={data}
      folder={folder}
      place={place ?? ""}
      onDone={() => finish()}
      onImportFolder={
        uploads ? () => router.replace(importPath(folder ?? place)) : undefined
      }
    />
  );
}

/** What is set for the files, and a Drive link not added yet. */
type UploadSettings = {
  folder: string | null;
  documentType: string | null;
  link: string;
};

/**
 * Upload and Upload here (3C6, #7298): a row per file saying how far it got (Delphi's and AirOps' uploads
 * on Mobbin), the folder preset to where the member stood, the type every
 * file is filed under (#7900), and a Google
 * Drive file added by its link under it. It stands beside the list, where the
 * files land.
 *
 * What was picked and how far it got is kept while the app is open, per
 * place it was opened from, so a page that takes this pane loses none of it.
 *
 * Every file goes through the shared allowlist before a link is asked for
 * (`@repo/hooks/document-file-upload`), then the same signed link and
 * confirm a single upload makes, so a refusal is the API's own words on its
 * row.
 */
function ResourceUploadPane({
  data,
  folder: preset,
  place,
  onDone,
  onImportFolder,
}: {
  data: ResourcesData;
  /** The folder it opens on, by its full name; null for the top. */
  folder: string | null;
  /** The place its address names, which its files are kept for. */
  place: string;
  onDone: () => void;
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
  const offers = (name: string | null) =>
    choices.some((choice) => choice.name === name);
  const fresh: UploadSettings = {
    folder: offers(preset) ? preset : (choices[0]?.name ?? null),
    documentType: null,
    link: "",
  };
  const [kept, setKept] = useKeptView<UploadSettings | null>(
    `upload:${place}`,
    null,
  );
  const { documentType, link } = kept ?? fresh;
  const folder = kept && offers(kept.folder) ? kept.folder : fresh.folder;
  const set = (change: Partial<UploadSettings>) =>
    setKept((now) => ({ ...(now ?? fresh), ...change }));
  // The chapter's type, picked for every file this run sends (#7900 row 5);
  // the list is kept in Settings › Resources › Document types.
  const types = documentTypeRows(useDocumentTypes().data);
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
  }, place);
  const unsent = !queue.sending && (queue.unsent || link.trim() !== "");
  const [restored, setRestored] = useState(unsent);
  const drop = () => {
    setRestored(false);
    queue.clear();
    setKept(null);
  };
  const leaving = useLeaveFiles({
    unsent,
    sending: queue.sending,
    onDrop: drop,
  });
  const input = useRef<HTMLInputElement>(null);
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

  // Once every row has been tried, the main button is Done. What came of a
  // run is said as it ends, as the member may have left this pane by then.
  const send = async (retry = false) => {
    if (queue.summary.finished && !retry) {
      drop();
      onDone();
      return;
    }
    setRestored(false);
    clearFailure(NOT_UPLOADED);
    const run = await queue.start(folder, { retry });
    if (run?.failed) {
      errorToast({
        line: run.line,
        track: NOT_UPLOADED,
        retry: () => void send(true),
      });
    } else if (run) {
      toast({ line: run.line, track: "resource-upload: line" });
    }
  };

  return (
    <Pane aria-label={UPLOAD_WORDS.title}>
      <PaneHeader
        // Not the folder too: its own row says it, and the two are cut here.
        title={UPLOAD_WORDS.title}
        compact
        onLeave={leaving.onLeave}
        action={
          <Button
            label={queue.summary.button}
            track="resource-upload: done"
            variant="main"
            size="small"
            unmet={queue.summary.unmet}
            pending={queue.sending}
            onClick={() => void send()}
          />
        }
      />
      <PaneBody className="fr:gap-4">
        {restored && unsent ? <DraftRestored onDiscard={drop} /> : null}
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
              onChange={(value) => {
                clearFailure(NOT_UPLOADED);
                set({ folder: value === TOP_FOLDER_VALUE ? null : value });
              }}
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
                onChange={(value) => {
                  clearFailure(NOT_UPLOADED);
                  set({
                    documentType: value === NO_DOCUMENT_TYPE ? null : value,
                  });
                }}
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
          <div className="fr:flex fr:flex-wrap fr:gap-2 fr:border-t fr:border-line fr:px-2 fr:py-1.5 fr:first:border-t-0">
            <Button
              label={UPLOAD_WORDS.addFiles}
              symbol="plus"
              size="small"
              onClick={() => input.current?.click()}
            />
            {onImportFolder ? (
              <Button
                label={UPLOAD_WORDS.importFolder}
                symbol="upFolder"
                size="small"
                onClick={onImportFolder}
              />
            ) : null}
            {queue.summary.finished && queue.summary.retryable > 0 ? (
              <Button
                label={UPLOAD_WORDS.tryAgain}
                size="small"
                pending={queue.sending}
                onClick={() => void send(true)}
              />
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
        <DriveLinkField
          folder={folder}
          link={link}
          onLink={(next) => set({ link: next })}
        />
      </PaneBody>
      {leaving.dialog}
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
        lead={<FileLead kind={fileKind({ content_type: row.file.type })} />}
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
                symbol="close"
                size="small"
                label={UPLOAD_WORDS.remove(row.name)}
                word={CONTROL_WORDS.remove}
                onClick={onRemove}
              />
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
function DriveLinkField({
  folder,
  link,
  onLink,
}: {
  folder: string | null;
  link: string;
  onLink: (link: string) => void;
}) {
  const info = useGoogleDriveLinkInfo();
  const addLink = useAddGoogleDriveLink();
  const problem = useFieldFailure();

  // Awaited, not told by callbacks: those go with the pane, and a link that
  // was added would be offered again.
  const add = async () => {
    const trimmed = link.trim();
    if (!trimmed || addLink.isPending) return;
    problem.clear();
    try {
      const doc = await addLink.mutateAsync({ link: trimmed, folder });
      onLink("");
      toast({
        line: UPLOAD_WORDS.driveLinkAdded(doc.title),
        track: "resource-upload: drive link added",
      });
    } catch (error) {
      problem.say(
        error,
        errorCopy(error, UPLOAD_WORDS.cantAddLink, {
          serverWritesForMembers: true,
        }),
        UPLOAD_WORDS.cantAddLink,
      );
    }
  };
  useFailureToast(problem.failure, {
    track: "resource-upload: drive link not added",
    retry: () => void add(),
  });

  if (!info.data?.available) return null;
  const email = info.data.service_account_email;

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void add();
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
              onLink(event.target.value);
              problem.clear();
            }}
          />
          <Button
            label={UPLOAD_WORDS.driveLinkAdd}
            type="submit"
            size="base"
            pending={addLink.isPending}
            unmet={link.trim() ? null : UPLOAD_WORDS.driveLinkPlaceholder}
          />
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
