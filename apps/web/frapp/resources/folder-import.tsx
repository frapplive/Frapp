"use client";

import {
  memo,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type DragEvent,
} from "react";
import {
  DOCUMENT_TYPES_WORDS,
  NO_DOCUMENT_TYPE,
  RESOURCES_WORDS,
  TOP_FOLDER_VALUE,
  UPLOAD_WORDS,
  documentTypeRows,
  mayUploadDocuments,
  putSignedUpload,
  useConfirmDocumentUploads,
  useDocumentTypes,
  useDocuments,
  useFolderNameNow,
  useInvalidateDocuments,
  useRequestDocumentUploadUrls,
  useResourcesData,
  type ResourceDocumentRow,
  type ResourcesData,
} from "@repo/hooks";
import { MAX_UPLOAD_LABEL, acceptAttribute, toastLine } from "@repo/validation";
import { liveAccountGuard } from "@/lib/auth/live-account";
import { useAuthUserId } from "@/lib/auth/use-auth-user-id";
import {
  collectFromDrop,
  collectFromList,
  type CollectedFiles,
} from "@/lib/bulk-upload/collect-files";
import { LEFT_OUT_LABEL } from "@/lib/documents/folder-import";
import { documentTypeOptions } from "@/lib/documents/upload-defaults";
import {
  FolderImport,
  IMPORT_FOLDER_GONE,
  IMPORT_TOP,
  duplicateReasons,
  folderImportFor,
  importFolderNow,
  unsentFiles,
  isIncluded,
  setFolderImport,
  subscribeFolderImport,
  type ImportContext,
  type ImportFolder,
  type ImportRow,
  type ImportView,
} from "@/lib/documents/folder-import-session";
import { reportRateLimitGaveUp } from "@/lib/sentry/query-errors";
import { useChapterStore } from "@/lib/stores/chapter-store";

import { usePaidWriteHold } from "../chat/chapter-modules";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { useAddress } from "../shell/use-address";
import { WaitingForLibrary, useDocumentsOpen } from "./resources-open";
import { useLeaveFiles } from "../ui/use-leave-files";
import { ProgressBar } from "@repo/ui/web/progress";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { TextField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "@repo/ui/web/picker";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { clearFailure, errorToast, toast } from "@repo/ui/web/toast";

/** Import a folder's words, web only: the phone has no folder picker. */
const FOLDER_IMPORT_WORDS = {
  title: UPLOAD_WORDS.importFolder,
  dropHere: "Drop a folder here",
  dropLine: `PDFs, Office files, text, CSV or images, up to ${MAX_UPLOAD_LABEL} each.`,
  chooseFolder: "Choose a folder",
  chooseFiles: "Choose files",
  addMore: "Add more",
  checking: (done: number, total: number) =>
    `Checking ${done.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} files`,
  toImport: (count: number) =>
    count === 1
      ? "1 file to import"
      : `${count.toLocaleString("en-US")} files to import`,
  copiesCount: (count: number) =>
    count === 1
      ? "1 possible copy"
      : `${count.toLocaleString("en-US")} possible copies`,
  leftOutCount: (count: number) => `${count.toLocaleString("en-US")} left out`,
  unreadableCount: (count: number) =>
    `${count.toLocaleString("en-US")} couldn't be read`,
  import: (count: number) =>
    count === 1
      ? "Import 1 file"
      : `Import ${count.toLocaleString("en-US")} files`,
  nothingToImport: "Tick the files to import",
  stillChecking: "Still checking the files",
  leftOut: "Left out",
  copies: "Possible copies",
  copiesLine: "Left out unless you tick them.",
  sameInImport: "The same file is already in this import",
  looksLike: (title: string) => `Looks like “${title}” in Resources`,
  noTypeSuggested: "No type suggested",
  newFolder: "New folder",
  moveTo: (folder: string) => `Move ${folder} to`,
  unfiled: "the files with no folder",
  importFile: (path: string) => `Import ${path}`,
  titleFor: (path: string) => `Title for ${path}`,
  typeFor: (path: string) => `Type for ${path}`,
  importing: (done: number, total: number) =>
    `Importing ${done.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`,
  imported: (done: number, total: number) =>
    `Imported ${done.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${total === 1 ? "file" : "files"}`,
  progress: "Import progress",
  keepOpen: "Keep this tab open until it finishes.",
  didntImport: "Didn't import",
  tryAgain: "Try again",
  tryAllAgain: "Try all again",
  done: "Done",
  discard: "Start over",
  switched: "You switched chapters or accounts, so this one wasn't imported.",
  didntUpload: "The file didn't upload.",
} as const;

const W = FOLDER_IMPORT_WORDS;

/**
 * Import a folder in the new look (#7900 row 6; `chapter-docs.md` § Folder
 * import): today's `components/documents/folder-import-panel.tsx` as a pane
 * over Resources at `?panel=import`, the address today's panel opens at. A
 * dropped or picked folder is checked on this device and shown before
 * anything uploads: what's left out and why, the likely copies (unticked),
 * and the rest grouped by the folder each will land in, each file with its
 * title and type to change. Import then uploads and files them, with Try
 * again for any that fail.
 *
 * The behaviour is today's, shared through `lib/documents/folder-import*`:
 * the import outlives the pane (`setFolderImport`), so a page that takes its
 * place, or leaving Resources mid-import, keeps its uploads and its review.
 * Only its X drops a review, and asks first. Web only: the phone has no
 * folder picker. Comparable apps: Google Drive's and Dropbox's folder
 * upload, and Box's and M-Files' review of suggested metadata in sets.
 */
export function ImportRecord() {
  return useDocumentsOpen() ? (
    <OpenImport />
  ) : (
    <OpeningForm heading={W.title} />
  );
}

function OpenImport() {
  const { finish } = useAddress();
  const data = useResourcesData();
  const opens = mayUploadDocuments(data.viewer);
  useLeaveUnopened(!opens);
  return data.index && opens ? (
    <FolderImportPane data={data} onDone={() => finish()} />
  ) : (
    <WaitingForLibrary heading={W.title} data={data} />
  );
}

function FolderImportPane({
  data,
  onDone,
}: {
  data: ResourcesData;
  onDone: () => void;
}) {
  // It looks for copies among every file, so it opens once they are all here.
  const every = useDocuments({ minutes: true });
  if (every.data) {
    return (
      <FolderImportForm data={data} library={every.data} onDone={onDone} />
    );
  }
  return (
    <Pane
      aria-label={W.title}
      // A folder dropped this soon isn't taken, nor opened by the browser.
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => event.preventDefault()}
    >
      <PaneHeader title={W.title} compact />
      <PaneBody>
        {every.isError ? (
          <ErrorCard
            title={RESOURCES_WORDS.cantLoadFiles}
            error={every.error}
            retrying={every.isFetching}
            onRetry={() => void every.refetch()}
          />
        ) : (
          <DropArea unmet={RESOURCES_WORDS.loading} />
        )}
      </PaneBody>
    </Pane>
  );
}

/** Where a folder is dropped or picked, `unmet` until one can be. */
function DropArea({
  unmet,
  onFolder,
  onFiles,
}: {
  unmet: string | null;
  onFolder?: () => void;
  onFiles?: () => void;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:items-center fr:gap-3 fr:pt-16 fr:text-center">
      <h2 className="fr:m-0 fr:text-display">{W.dropHere}</h2>
      <p className="fr:m-0 fr:text-label fr:text-text-muted">{W.dropLine}</p>
      <div className="fr:flex fr:flex-wrap fr:justify-center fr:gap-2">
        <Button
          label={W.chooseFolder}
          symbol="upFolder"
          variant="main"
          unmet={unmet}
          onClick={onFolder}
        />
        <Button label={W.chooseFiles} unmet={unmet} onClick={onFiles} />
      </div>
    </div>
  );
}

/** Files that didn't import, taken down as they are sent again. */
const NOT_IMPORTED = "folder-import: not imported";

/** What an import came to, said as it ends: the member may have left it. */
function sayImported(run: FolderImport) {
  const { items } = run.getSnapshot().queue;
  // Let go of with its chapter or its account.
  if (items.length === 0) return;
  const done = items.filter((item) => item.status === "done").length;
  const line = W.imported(done, items.length);
  if (done === items.length) {
    toast({ line, track: "folder-import: imported" });
    return;
  }
  const gone = items.some((item) => item.error === IMPORT_FOLDER_GONE);
  errorToast({
    line: gone ? toastLine(line, IMPORT_FOLDER_GONE) : line,
    track: NOT_IMPORTED,
    retry: () => importAgain(run),
  });
}

/** Tries the file `id` again, or every one that didn't import. */
function importAgain(run: FolderImport, id?: string) {
  clearFailure(NOT_IMPORTED);
  if (id === undefined) run.retryFailed();
  else run.retry(id);
}

function FolderImportForm({
  data,
  library,
  onDone,
}: {
  data: ResourcesData;
  /** Every file, to find the likely copies by. */
  library: readonly ResourceDocumentRow[];
  onDone: () => void;
}) {
  const { hold } = usePaidWriteHold();
  const requestUrls = useRequestDocumentUploadUrls();
  const confirmUploads = useConfirmDocumentUploads();
  const folderNameNow = useFolderNameNow();
  const invalidate = useInvalidateDocuments();
  const chapterId = useChapterStore((s) => s.activeChapterId);
  const userId = useAuthUserId();
  const typesQuery = useDocumentTypes();

  // The latest mutations, read when a batch goes out rather than when the
  // import was made.
  const live = useRef({
    requestUrls,
    confirmUploads,
    folderNameNow,
    chapterId,
  });
  useLayoutEffect(() => {
    live.current = { requestUrls, confirmUploads, folderNameNow, chapterId };
  });

  const context = useMemo<ImportContext>(
    () => ({
      // The chapter's list once it reads; until then, or if it can't be
      // read, the starting types plus the ones the library uses, as today's
      // Documents does (chapter-docs.md § Document types).
      typeOptions: typesQuery.isSuccess
        ? documentTypeRows(typesQuery.data).map((type) => type.name)
        : documentTypeOptions(library.map((doc) => doc.document_type)),
      folders: data.folderRows ?? [],
      documents: library.flatMap((doc) =>
        typeof doc.storage_path === "string"
          ? [
              {
                title: doc.title,
                storage_path: doc.storage_path,
                byte_size: doc.byte_size ?? null,
                document_type: doc.document_type ?? null,
                folder: doc.folder ?? null,
              },
            ]
          : [],
      ),
    }),
    [typesQuery.isSuccess, typesQuery.data, data.folderRows, library],
  );

  const run = useSyncExternalStore(
    subscribeFolderImport,
    () => folderImportFor(chapterId),
    () => null,
  );
  const view = useSyncExternalStore(
    run?.subscribe ?? noSubscribe,
    run?.getSnapshot ?? emptyView,
    run?.getSnapshot ?? emptyView,
  );

  function start(collected: CollectedFiles) {
    if (hold) return;
    const startedIn = live.current.chapterId;
    const startedBy = userId;
    // Read now, not from this render: two drops in quick succession join
    // one import rather than the second replacing the first.
    const next: FolderImport =
      folderImportFor(startedIn) ??
      new FolderImport({
        mint: async (files) =>
          (await live.current.requestUrls.mutateAsync({ files })).tickets,
        put: ({ url, file, contentType, signal, timeoutMs }) =>
          putSignedUpload({
            signedUrl: url,
            body: file,
            contentType,
            signal,
            timeoutMs,
            upsert: true,
            describeRejection: () => W.didntUpload,
          }),
        confirm: async (documents) =>
          (await live.current.confirmUploads.mutateAsync({ documents }))
            .results,
        folderNameNow: (id) => live.current.folderNameNow(id),
        // Nothing files once the chapter or the signed-in account has
        // changed since the import began.
        assertChapter: liveAccountGuard({
          userId: startedBy,
          chapterId: startedIn,
          message: W.switched,
        }),
        onRateLimitGaveUp: () => reportRateLimitGaveUp("documents"),
        onSettled: () => {
          invalidate();
          sayImported(next);
        },
      });
    next.add(collected.files, context, collected.unreadable.length);
    setFolderImport(startedIn, next);
  }

  const pending = view.queue.items.filter(
    (it) => it.status === "waiting" || it.status === "finishing",
  ).length;
  const empty = view.rows.length === 0 && view.leftOut.length === 0;
  const unsent = pending === 0 && unsentFiles(view) > 0;
  const drop = () => {
    if (!run || pending > 0) return;
    clearFailure(NOT_IMPORTED);
    setFolderImport(chapterId, null);
  };

  // Left once every file is in, however it is left: it goes. One uploading
  // stays, and so does one with files to try again.
  const onLeft = useEffectEvent(() => {
    if (view.applied && !unsent) drop();
  });
  useEffect(() => () => onLeft(), []);
  const leaving = useLeaveFiles({
    unsent,
    sending: pending > 0,
    onDrop: drop,
  });

  const pickFolder = useRef<HTMLInputElement>(null);
  const pickFiles = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // `webkitdirectory` isn't in React's attribute types.
    pickFolder.current?.setAttribute("webkitdirectory", "");
  }, []);
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    if (hold || view.applied) return;
    // `collectFromDrop` takes the entries before its first await, while the
    // browser still holds them.
    void collectFromDrop(event.dataTransfer.items).then(start);
  };
  /** Takes everything; the check after it says what Documents can't take. */
  const picked = (list: FileList | null) => {
    if (list) start(collectFromList(list));
  };

  const review = useReview(view, context.folders);
  let action = null;
  if (view.applied) {
    action = (
      <Button
        label={W.done}
        variant="main"
        size="small"
        onClick={() => {
          drop();
          onDone();
        }}
      />
    );
  } else if (!empty && run) {
    action = (
      <Button
        label={W.import(review.toImport)}
        track="folder-import: import"
        variant="main"
        size="small"
        unmet={
          hold ??
          (review.checking > 0
            ? W.stillChecking
            : review.toImport === 0
              ? W.nothingToImport
              : null)
        }
        onClick={() => run.apply(context.folders)}
      />
    );
  }

  return (
    <Pane
      aria-label={W.title}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <PaneHeader
        title={W.title}
        compact
        onLeave={leaving.onLeave}
        action={action}
      />
      <PaneBody className="fr:gap-4">
        {empty ? (
          <DropArea
            unmet={hold}
            onFolder={() => pickFolder.current?.click()}
            onFiles={() => pickFiles.current?.click()}
          />
        ) : view.applied && run ? (
          <ImportProgress view={view} run={run} />
        ) : run ? (
          <ImportReview
            view={view}
            run={run}
            review={review}
            folders={context.folders}
            typeNames={context.typeOptions}
            onAddMore={() => pickFiles.current?.click()}
            onStartOver={drop}
            hold={hold}
          />
        ) : null}
        <input
          ref={pickFolder}
          type="file"
          multiple
          hidden
          data-testid="folder-import-folder"
          onChange={(event) => {
            picked(event.target.files);
            event.target.value = "";
          }}
        />
        <input
          ref={pickFiles}
          type="file"
          multiple
          hidden
          accept={acceptAttribute("document")}
          data-testid="folder-import-files"
          onChange={(event) => {
            picked(event.target.files);
            event.target.value = "";
          }}
        />
      </PaneBody>
      {leaving.dialog}
    </Pane>
  );
}

const noSubscribe = () => () => undefined;
const EMPTY_VIEW: ImportView = {
  rows: [],
  leftOut: [],
  unreadable: 0,
  queue: { items: [] },
  applied: false,
};
const emptyView = () => EMPTY_VIEW;

/** The review's counts and groups, worked out once per view. */
function useReview(view: ImportView, folders: ImportContext["folders"]) {
  return useMemo(() => {
    const duplicates = duplicateReasons(view.rows, view.queue);
    const status = new Map(view.queue.items.map((it) => [it.id, it]));
    const checking = view.rows.filter((row) => {
      const s = status.get(row.id)?.status;
      return s === "queued" || s === "preparing";
    }).length;
    const unreadable =
      view.unreadable +
      view.rows.filter((row) => status.get(row.id)?.status === "failed").length;
    const copies = view.rows.filter((row) => duplicates.has(row.id));
    const rest = view.rows.filter((row) => !duplicates.has(row.id));
    const toImport = view.rows.filter(
      (row) =>
        status.get(row.id)?.status === "ready" &&
        isIncluded(row, duplicates.get(row.id)),
    ).length;
    const byFolder = new Map<string, ReviewGroup>();
    for (const row of rest) {
      const { into, gone } = importFolderNow(row.folder, folders);
      // Files whose folder has gone stay a group of their own under its name,
      // so they can be moved together.
      const name = gone ? row.folder.name : into.name;
      const key = gone ? `gone:${row.folder.id}` : pickOf(into);
      const group = byFolder.get(key) ?? { key, name, into, gone, rows: [] };
      group.rows.push(row);
      byFolder.set(key, group);
    }
    // Named folders A to Z, then the files with none.
    const groups = [...byFolder.values()].sort((a, b) =>
      a.name === "" ? 1 : b.name === "" ? -1 : a.name.localeCompare(b.name),
    );
    return {
      duplicates,
      status,
      checking,
      unreadable,
      copies,
      groups,
      toImport,
    };
  }, [view, folders]);
}

/** Files that go to one folder, under its name. */
type ReviewGroup = {
  key: string;
  /** `""` for the files with none. */
  name: string;
  /** Where they go now: the top, once the folder has `gone`. */
  into: ImportFolder;
  gone: boolean;
  rows: ImportRow[];
};

/** A folder as its picker's value. */
const pickOf = ({ id, name }: ImportFolder) => id ?? (name || TOP_FOLDER_VALUE);

type Review = ReturnType<typeof useReview>;

function ImportReview({
  view,
  run,
  review,
  folders,
  typeNames,
  onAddMore,
  onStartOver,
  hold,
}: {
  view: ImportView;
  run: FolderImport;
  review: Review;
  folders: ImportContext["folders"];
  typeNames: readonly string[];
  onAddMore: () => void;
  onStartOver: () => void;
  hold: string | null;
}) {
  const allFolders = useMemo(() => {
    const all = new Map<string, ImportFolder>();
    for (const folder of folders) all.set(pickOf(folder), folder);
    for (const row of view.rows) {
      const { into } = importFolderNow(row.folder, folders);
      if (into.name) all.set(pickOf(into), into);
    }
    return [...all.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [folders, view.rows]);
  const parts = [
    review.checking > 0
      ? W.checking(view.rows.length - review.checking, view.rows.length)
      : W.toImport(review.toImport),
    review.copies.length > 0 ? W.copiesCount(review.copies.length) : null,
    view.leftOut.length > 0 ? W.leftOutCount(view.leftOut.length) : null,
    review.unreadable > 0 ? W.unreadableCount(review.unreadable) : null,
  ].filter(Boolean);
  const row = (importRow: ImportRow, note?: string) => (
    <ImportFileRow
      key={importRow.id}
      row={importRow}
      included={isIncluded(importRow, review.duplicates.get(importRow.id))}
      note={note}
      run={run}
      typeNames={typeNames}
      ready={review.status.get(importRow.id)?.status === "ready"}
    />
  );

  return (
    <>
      <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-between fr:gap-3">
        <p
          className="fr:m-0 fr:text-label fr:text-text-muted"
          aria-live="polite"
        >
          {parts.join(", ")}
        </p>
        <div className="fr:flex fr:gap-4">
          <LinkButton
            label={W.addMore}
            disabled={Boolean(hold)}
            onClick={onAddMore}
          />
          <LinkButton label={W.discard} onClick={onStartOver} />
        </div>
      </div>

      {view.leftOut.length > 0 ? (
        <section
          className="fr:flex fr:flex-col fr:gap-1"
          aria-label={W.leftOut}
        >
          <SectionHeader title={W.leftOut} count={view.leftOut.length} />
          <Group>
            {view.leftOut.map((item) => (
              <Row
                key={item.path}
                title={item.path}
                meta={LEFT_OUT_LABEL[item.reason]}
                trailing={<StatusSymbol status="absent" word={W.leftOut} />}
              />
            ))}
          </Group>
        </section>
      ) : null}

      {review.copies.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-1" aria-label={W.copies}>
          <SectionHeader title={W.copies} count={W.copiesLine} />
          <Group>
            {review.copies.map((copy) =>
              row(
                copy,
                review.duplicates.get(copy.id) === "in-import"
                  ? W.sameInImport
                  : W.looksLike(copy.inLibrary ?? ""),
              ),
            )}
          </Group>
        </section>
      ) : null}

      {review.groups.map(({ key, name: folder, into, gone, rows }) => {
        const name = folder || RESOURCES_WORDS.top;
        return (
          <section
            key={key}
            className="fr:flex fr:flex-col fr:gap-1"
            aria-label={name}
          >
            <SectionHeader
              title={name}
              count={
                into.name && into.id === null
                  ? `${rows.length} · ${W.newFolder}`
                  : rows.length
              }
              action={
                <Picker
                  label={W.moveTo(folder || W.unfiled)}
                  value={pickOf(into)}
                  align="end"
                  options={[
                    { value: TOP_FOLDER_VALUE, label: RESOURCES_WORDS.top },
                    ...allFolders.map((option) => ({
                      value: pickOf(option),
                      label: option.name,
                    })),
                  ]}
                  onChange={(value) =>
                    run.moveGroup(
                      rows.map(({ id }) => id),
                      allFolders.find((to) => pickOf(to) === value) ??
                        IMPORT_TOP,
                    )
                  }
                />
              }
            />
            {gone ? (
              <p
                role="status"
                className="fr:m-0 fr:text-label fr:text-text-muted"
              >
                {IMPORT_FOLDER_GONE}
              </p>
            ) : null}
            <Group>
              {rows.map((importRow) =>
                row(
                  importRow,
                  importRow.suggestion.typeUnknown &&
                    importRow.documentType === ""
                    ? W.noTypeSuggested
                    : undefined,
                ),
              )}
            </Group>
          </section>
        );
      })}
    </>
  );
}

/*
  Memoised: an edit replaces only its own row object, and a queue update
  changes only the rows whose status moved, so a folder of hundreds of files
  re-renders a row, not the list, per keystroke.
*/
const ImportFileRow = memo(function ImportFileRow({
  row,
  included,
  note,
  run,
  typeNames,
  ready,
}: {
  row: ImportRow;
  included: boolean;
  note?: string;
  run: FolderImport;
  typeNames: readonly string[];
  ready: boolean;
}) {
  // A type the path suggested that the chapter doesn't have yet stays
  // offered: filing it adds it to the list, as today's import does.
  const names =
    row.documentType && !typeNames.includes(row.documentType)
      ? [...typeNames, row.documentType]
      : typeNames;
  return (
    <div className="fr:@container fr:flex fr:items-start fr:gap-3 fr:border-t fr:border-line fr:px-control-inset fr:py-2 fr:first:border-t-0">
      <div className="fr:pt-2">
        <Checkbox
          checked={included}
          disabled={!ready}
          onCheckedChange={(checked) =>
            run.update(row.id, { include: Boolean(checked) })
          }
        >
          <span className="fr:sr-only">{W.importFile(row.path)}</span>
        </Checkbox>
      </div>
      <div
        className={
          included
            ? "fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-1"
            : "fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-1 fr:opacity-disabled"
        }
      >
        {/* The type under the title where beside it the title was cut. */}
        <div className="fr:flex fr:min-w-0 fr:gap-2 fr:@max-property-fold:flex-col fr:@max-property-fold:items-start">
          <div className="fr:w-full fr:min-w-0 fr:flex-1">
            <TextField
              size="base"
              aria-label={W.titleFor(row.path)}
              value={row.title}
              maxLength={255}
              onChange={(event) =>
                run.update(row.id, { title: event.target.value })
              }
            />
          </div>
          <Picker
            label={W.typeFor(row.path)}
            value={row.documentType || NO_DOCUMENT_TYPE}
            align="end"
            options={[
              { value: NO_DOCUMENT_TYPE, label: DOCUMENT_TYPES_WORDS.noType },
              ...names.map((name) => ({ value: name, label: name })),
            ]}
            onChange={(value) =>
              run.update(row.id, {
                documentType: value === NO_DOCUMENT_TYPE ? "" : value,
              })
            }
          />
        </div>
        <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
          {note ? `${row.path} · ${note}` : row.path}
        </p>
      </div>
    </div>
  );
});

function ImportProgress({
  view,
  run,
}: {
  view: ImportView;
  run: FolderImport;
}) {
  const items = view.queue.items;
  const done = items.filter((it) => it.status === "done").length;
  const failed = items.filter((it) => it.status === "failed");
  const total = items.length;
  const finished = done + failed.length === total;
  const pathOf = new Map(view.rows.map((row) => [row.id, row.path]));
  return (
    <>
      <div className="fr:flex fr:flex-col fr:gap-2">
        <p className="fr:m-0 fr:text-label fr:font-semibold" aria-live="polite">
          {finished ? W.imported(done, total) : W.importing(done, total)}
        </p>
        <div
          role="progressbar"
          aria-label={W.progress}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
        >
          <ProgressBar share={total ? done / total : 0} />
        </div>
        {!finished ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">{W.keepOpen}</p>
        ) : null}
      </div>
      {failed.length > 0 ? (
        <section
          className="fr:flex fr:flex-col fr:gap-1"
          aria-label={W.didntImport}
        >
          <SectionHeader
            title={W.didntImport}
            count={failed.length}
            action={
              failed.length > 1 ? (
                <LinkButton
                  label={W.tryAllAgain}
                  onClick={() => importAgain(run)}
                />
              ) : undefined
            }
          />
          <Group>
            {failed.map((item) => (
              <Row
                key={item.id}
                title={pathOf.get(item.id) ?? item.file.name}
                meta={item.error ?? undefined}
                trailing={
                  <IconButton
                    symbol="retry"
                    size="small"
                    label={`${W.tryAgain}: ${pathOf.get(item.id) ?? item.file.name}`}
                    word={W.tryAgain}
                    onClick={() => importAgain(run, item.id)}
                  />
                }
              />
            ))}
          </Group>
        </section>
      ) : null}
    </>
  );
}
