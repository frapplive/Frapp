"use client";

import { useCallback, useEffect, useState } from "react";
import {
  RESOURCES_WORDS,
  RESOURCE_MENU_LABELS,
  placeFromAddress,
  resourcePlaceOf,
  useResourceFile,
  type ResourceDocumentRow,
  type ResourcesData,
  type ResourcesIndex,
} from "@repo/hooks";
import { driveLink } from "@repo/hooks/document-library";
import { useFileLink } from "@repo/hooks/file-link";
import { useLinkRecord, type FileFrom } from "@repo/hooks/file-opened";
import {
  CONTROL_WORDS,
  WEB_ADDRESS_PARAMS,
  backLabel,
  closeLabel,
  moreLabel,
  fileExtension,
  isDriveCopy,
} from "@repo/validation";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import {
  FOUND_FILE_KEY,
  useLeadOn,
  useOpenedFrom,
} from "../shell/place-address";
import { useKeptMemory } from "@repo/hooks/kept-view";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { loadPdfJs } from "../ui/pdf";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu } from "@repo/ui/web/menu";
import { Pane } from "../ui/pane";
import { Popover } from "@repo/ui/web/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { FileFacts } from "./file-facts";
import { FileSkeleton, ImageFile, PdfFile } from "./file-view";
import { previewLabel } from "@repo/hooks/preview-kind";
import { Symbol } from "@repo/ui/web/symbol";
import { BACKWORK_VIEW } from "./backwork/backwork-paths";
import type { useResourceMenu } from "./resource-menu";
import { folderPath } from "./resource-paths";
import { useRouter } from "@repo/ui/web/page-move";

type ResourceMenu = ReturnType<typeof useResourceMenu>;

/**
 * The name of the place in Documents an address stands in, or `undefined`
 * for Backwork and for a folder that is gone.
 */
function placeLabelAt(
  index: ResourcesIndex,
  address: string,
): string | undefined {
  const params = new URLSearchParams(address.split("?")[1] ?? "");
  const { folder, type, view } = WEB_ADDRESS_PARAMS.documents;
  if (params.get(view) === BACKWORK_VIEW) return undefined;
  const place = placeFromAddress(index, params.get(folder), params.get(type));
  if (place === null) return undefined;
  return place?.label ?? RESOURCES_WORDS.resources;
}

/**
 * A file opened (3C7, #7299; boards R4File, R4FileWide), at
 * `/documents?document=<id>`, so a shared link, a reload and Back all land
 * on it. The file takes the whole pane: one 56 row holds Back to where it
 * was opened from, the name in a pill that opens what Details says (its
 * event or folder, who added it, who can see it), More (the file's one menu,
 * with Download and Open in Google Drive) and Close; a control floats over
 * the file with the page, the zoom, Fit to width and Full width
 * (`file-view.tsx`).
 *
 * PDFs and photos are drawn in the browser from their bytes, never loaded
 * as a page (`chapter-docs.md` § Two links), and a Word, Excel or PowerPoint
 * file as its PDF copy is. A file that can't be previewed says so, with Open
 * in Google Drive as its main button on a Drive copy and Download beside it. A
 * meeting's minutes are no file: their address opens the meeting.
 */
export function ResourceFile({
  id,
  data,
  menu,
}: {
  id: string;
  data: ResourcesData;
  menu: ResourceMenu;
}) {
  const router = useRouter();
  const page = shellPage(PLACE_PATHS.resources);
  const index = data.index;
  const { doc, waiting, failed } = useResourceFile(id, index, {
    opening: true,
  });
  const minutes = doc?.meeting_id ?? null;
  // Minutes are no file: their address opens them where Resources' rows
  // do, once the minutes read says where that is.
  const minutesHref =
    doc && minutes && menu.minutesSettled ? menu.fileHref(doc) : null;
  const leadOn = useLeadOn();
  useEffect(() => {
    if (minutesHref) router.replace(leadOn(minutesHref));
  }, [minutesHref, router, leadOn]);

  // Back to where it was opened from (#8644): the place in Resources, a
  // search over the top of Resources included, or a chat; its own folder
  // when a link opened it.
  const from = useOpenedFrom();
  const openedOver =
    from?.path === PLACE_PATHS.resources
      ? index && placeLabelAt(index, from.address)
      : from?.title;
  const place = index && doc ? resourcePlaceOf(index, doc) : null;
  const back =
    from && openedOver
      ? { to: openedOver, onBack: from.goBack }
      : {
          to: place?.label ?? RESOURCES_WORDS.resources,
          onBack: () =>
            router.push(folderPath(place?.folder?.name ?? place?.key ?? null)),
        };
  const close = page.closes ? () => router.push(CHAT_PATH) : undefined;

  // Over a file drawn from its own read too: its menu and Details need the
  // list, so Try again stays in reach.
  const listFailed = data.failed ? (
    <div className="fr:px-pane-pad fr:pt-4">
      <ErrorCard
        title={RESOURCES_WORDS.cantLoad}
        error={data.error}
        retrying={data.retrying}
        onRetry={data.retry}
      />
    </div>
  ) : null;

  let body;
  if (doc && !minutes) {
    // Keyed by the file, so opening another (Back, Find, a link) starts its
    // own viewer rather than keeping the last one's pages and zoom.
    body = (
      <>
        {listFailed}
        <FilePreview
          key={doc.id}
          doc={doc}
          onDownload={() => menu.download(doc)}
          onOpenInDrive={
            menu.asksForGoogle(doc) ? () => menu.openInDrive(doc) : null
          }
        />
      </>
    );
  } else if (listFailed) {
    body = listFailed;
  } else if (!index || minutes || waiting) {
    body = <FileSkeleton />;
  } else if (failed) {
    body = (
      <div className="fr:px-pane-pad fr:pt-4">
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          error={failed.error}
          retrying={failed.retrying}
          onRetry={failed.retry}
        />
      </div>
    );
  } else {
    body = (
      <div className="fr:px-pane-pad">
        <EmptyLine
          line={RESOURCES_WORDS.noSuchFile}
          action={
            <LinkButton
              label={RESOURCES_WORDS.backToResources}
              onClick={() => router.push(folderPath(null))}
            />
          }
          flush
        />
      </div>
    );
  }

  const title = doc?.title ?? page.title;
  const entries =
    doc && index && !minutes
      ? menu.fileEntries(index, doc, { opened: true })
      : [];

  return (
    <Pane aria-label={title}>
      <header className="fr:flex fr:h-pane-header-compact fr:shrink-0 fr:items-center fr:gap-2.5 fr:border-b fr:border-line fr:pr-4 fr:pl-2">
        <IconButton
          symbol="back"
          track="resource-file: back label"
          label={backLabel(back.to)}
          onClick={back.onBack}
        />
        <h1 className="fr:m-0 fr:flex fr:min-w-16 fr:flex-1 fr:text-title">
          {doc && !minutes ? (
            <FileTitle key={doc.id} doc={doc} index={index} />
          ) : (
            <span className="fr:min-w-0 fr:truncate">{title}</span>
          )}
        </h1>
        <MoreMenu label={moreLabel(title)} entries={entries} />
        {close ? (
          <IconButton
            symbol="close"
            label={closeLabel(page.title)}
            word={CONTROL_WORDS.close}
            onClick={close}
          />
        ) : null}
      </header>
      {body}
      {menu.dialogs}
    </Pane>
  );
}

/**
 * The open file's name in a pill, as a channel's is on the phone (Paul,
 * 2026-12-21): pressed, it says what Details does.
 */
function FileTitle({
  doc,
  index,
}: {
  doc: ResourceDocumentRow;
  /** Null until the list is in: the name shows, and Details waits for it. */
  index: ResourcesIndex | null;
}) {
  const [open, setOpen] = useState(false);
  const mark = isDriveCopy(doc) ? "drive" : "document";
  return (
    <Popover
      track="resource-file: title"
      label={RESOURCES_WORDS.details}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button
          {...pressAttributes("File title")}
          type="button"
          disabled={!index}
          className={cn(
            "fr:flex fr:h-control-small fr:max-w-full fr:min-w-0 fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-button fr:border-0 fr:bg-fill-hover fr:px-3 fr:text-title fr:text-text fr:transition-colors fr:enabled:hover:bg-fill-active fr:disabled:cursor-default fr:data-[state=open]:bg-fill-active",
            FOCUS_CLASS,
          )}
        >
          <Symbol
            name={mark}
            size="small"
            label={isDriveCopy(doc) ? RESOURCES_WORDS.fromDriveMark : undefined}
            className="fr:text-text-muted"
          />
          <span className="fr:min-w-0 fr:truncate">{doc.title}</span>
          <Symbol name="expand" size="small" className="fr:text-text-faint" />
        </button>
      }
    >
      {index ? (
        <FileFacts doc={doc} index={index} onLeave={() => setOpen(false)} />
      ) : null}
    </Popover>
  );
}

/** Where the open file was opened from, for the record of how that went. */
function useFileFrom(fileId: string): FileFrom {
  const from = useOpenedFrom();
  const { read, write } = useKeptMemory();
  const [found] = useState(() => read(FOUND_FILE_KEY) === fileId);
  useEffect(() => write(FOUND_FILE_KEY, null), [write]);
  if (found) return "find";
  if (from?.path === CHAT_PATH) return "chat";
  if (from?.path === PLACE_PATHS.calendar) return "event";
  if (from?.path !== PLACE_PATHS.resources) return "link";
  const params = new URLSearchParams(from.address.split("?")[1] ?? "");
  return params.get(WEB_ADDRESS_PARAMS.documents.view) === BACKWORK_VIEW
    ? "backwork"
    : "documents";
}

/**
 * The file itself: drawn, or the notice for a kind the viewer doesn't draw.
 * Only a file that previews asks for its links; one that doesn't asks for
 * nothing until Download is pressed.
 */
function FilePreview({
  doc,
  onDownload,
  onOpenInDrive,
}: {
  doc: ResourceDocumentRow;
  onDownload: () => void;
  /** In place of the file's own link, while something has to come first. */
  onOpenInDrive: (() => void) | null;
}) {
  // The link is read again on focus once stale, minting a new one; a photo or
  // a PDF already open keeps what it has, and reads the newer link only if its
  // own failed.
  const link = useFileLink(doc);
  const { as: kind, url, refetch, freshUrl } = link;
  // Bumped once a retry's refetch has landed, so the remounted file reads
  // the fresh link rather than the one that failed.
  const [attempt, setAttempt] = useState(0);
  const restart = useCallback(() => setAttempt((n) => n + 1), []);
  // The reader comes down beside the link and the file, never after them. A
  // failed load is said when the file opens, which asks again.
  useEffect(() => {
    if (kind === "pdf") void loadPdfJs().catch(() => undefined);
  }, [kind]);
  const retry = () => {
    void refetch().then(restart);
  };

  const from = useFileFrom(doc.id);
  const type =
    kind === "pdf" && !link.copied
      ? "pdf"
      : fileExtension(doc.storage_path ?? "");
  const asked = useLinkRecord(link.stands, { from, type });

  const drive = driveLink(doc);
  const own = (
    <div className="fr:mt-3 fr:flex fr:flex-wrap fr:items-center fr:justify-center fr:gap-2">
      {drive ? (
        <>
          {onOpenInDrive ? (
            <Button
              label={RESOURCE_MENU_LABELS["open-in-drive"]}
              variant="main"
              onClick={onOpenInDrive}
            />
          ) : (
            <ButtonLink
              label={RESOURCE_MENU_LABELS["open-in-drive"]}
              href={drive}
              target="_blank"
              rel="noopener noreferrer"
              variant="main"
            />
          )}
          <Button label={RESOURCE_MENU_LABELS.download} onClick={onDownload} />
        </>
      ) : (
        <Button
          label={RESOURCE_MENU_LABELS.download}
          variant="main"
          onClick={onDownload}
        />
      )}
    </div>
  );
  if (kind === "none") {
    return (
      <div className="fr:flex fr:flex-1 fr:flex-col fr:items-center fr:justify-center fr:gap-1.5 fr:px-pane-pad fr:pb-16 fr:text-center">
        {drive ? (
          <Symbol
            name="drive"
            size="large"
            className="fr:mb-2 fr:text-text-faint"
          />
        ) : null}
        <p className="fr:m-0 fr:text-body fr:font-medium fr:text-text">
          {RESOURCES_WORDS.cantPreview(previewLabel(doc))}
        </p>
        {drive ? null : (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {RESOURCES_WORDS.downloadToOpen}
          </p>
        )}
        {own}
      </div>
    );
  }
  if (link.failed) {
    return (
      <div className="fr:px-pane-pad fr:pt-4">
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          error={link.error}
          retrying={link.isFetching}
          onRetry={retry}
        />
        {/* Only its copy failed: the file itself is still to be had. */}
        {link.copied ? own : null}
      </div>
    );
  }
  if (!url) return <FileSkeleton type={type} />;
  if (kind === "image") {
    // Keyed by attempt, so a Try again (or a newer link after a failure)
    // starts over rather than keeping the last link's failure.
    return (
      <ImageFile
        key={attempt}
        url={url}
        title={doc.title}
        onStale={restart}
        onRetry={retry}
        from={from}
        type={type}
      />
    );
  }
  return (
    <PdfFile
      key={attempt}
      url={url}
      title={doc.title}
      // A link pinned from an old cache entry can be past its hour; when the
      // load fails and a newer one has arrived since, try that one.
      onStale={restart}
      onRetry={retry}
      freshUrl={freshUrl}
      from={from}
      type={type}
      since={link.copied ? asked : undefined}
    />
  );
}
