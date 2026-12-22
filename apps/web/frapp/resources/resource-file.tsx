"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  RESOURCES_WORDS,
  RESOURCE_MENU_LABELS,
  placeFromAddress,
  resourcePlaceOf,
  selectDownloadUrl,
  useDocument,
  type ResourceDocumentRow,
  type ResourcesData,
  type ResourcesIndex,
} from "@repo/hooks";
import { driveLink, isDriveCopy } from "@repo/hooks/document-library";
import {
  CONTROL_WORDS,
  WEB_ADDRESS_PARAMS,
  backLabel,
  closeLabel,
  moreLabel,
} from "@repo/validation";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useLeadOn, useOpenedFrom } from "../shell/place-address";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { MoreMenu } from "../ui/menu";
import { Pane } from "../ui/pane";
import { Popover } from "../ui/popover";
import { pressAttributes } from "../ui/press-name";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { FileFacts } from "./file-facts";
import { FileSkeleton, ImageFile, PdfFile } from "./file-view";
import { previewKind, previewLabel } from "@repo/hooks/preview-kind";
import { S } from "../ui/symbol";
import { BACKWORK_VIEW } from "./backwork/backwork-paths";
import type { useResourceMenu } from "./resource-menu";
import { folderPath } from "./resource-paths";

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
  return place?.label ?? RESOURCES_WORDS.documents;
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
 * as a page (`chapter-docs.md` § Two links). A file that can't be previewed
 * (a Sheet, a Word file) says so, with Open in Google Drive as its main
 * button on a Drive copy and Download beside it. A meeting's minutes are no
 * file: their address opens the meeting.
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
  const doc = index?.documents.find((row) => row.id === id) ?? null;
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
  // search over the top of Documents included, or a chat; its own folder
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
          to: place?.label ?? RESOURCES_WORDS.documents,
          onBack: () =>
            router.push(folderPath(place?.folder?.name ?? place?.key ?? null)),
        };
  const close = page.closes ? () => router.push(CHAT_PATH) : undefined;

  let body;
  if (data.failed) {
    body = (
      <div className="fr:px-pane-pad fr:pt-4">
        <ErrorCard
          title={RESOURCES_WORDS.cantLoad}
          error={data.error}
          retrying={data.retrying}
          onRetry={data.retry}
        />
      </div>
    );
  } else if (!index || minutes) {
    body = <FileSkeleton />;
  } else if (!doc) {
    body = (
      <EmptyLine
        className="fr:px-pane-pad"
        action={
          <LinkButton onClick={() => router.push(folderPath(null))}>
            {RESOURCES_WORDS.backToDocuments}
          </LinkButton>
        }
      >
        {RESOURCES_WORDS.noSuchFile}
      </EmptyLine>
    );
  } else {
    // Keyed by the file, so opening another (Back, Find, a link) starts its
    // own viewer rather than keeping the last one's pages and zoom.
    body = (
      <FilePreview
        key={doc.id}
        doc={doc}
        onDownload={() => menu.download(doc)}
      />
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
          track="resource-file: back label"
          label={backLabel(back.to)}
          onClick={back.onBack}
        >
          <S.back aria-hidden="true" />
        </IconButton>
        <h1 className="fr:m-0 fr:flex fr:min-w-16 fr:flex-1 fr:text-title">
          {doc && index && !minutes ? (
            <FileTitle key={doc.id} doc={doc} index={index} />
          ) : (
            <span className="fr:min-w-0 fr:truncate">{title}</span>
          )}
        </h1>
        <MoreMenu label={moreLabel(title)} entries={entries} />
        {close ? (
          <IconButton
            label={closeLabel(page.title)}
            word={CONTROL_WORDS.close}
            onClick={close}
          >
            <S.close aria-hidden="true" />
          </IconButton>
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
  index: ResourcesIndex;
}) {
  const [open, setOpen] = useState(false);
  const Mark = isDriveCopy(doc) ? S.drive : S.document;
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
          className={cn(
            "fr:flex fr:h-control-small fr:max-w-full fr:min-w-0 fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-button fr:border-0 fr:bg-fill-hover fr:px-3 fr:text-title fr:text-text fr:transition-colors fr:hover:bg-fill-active fr:data-[state=open]:bg-fill-active",
            FOCUS_CLASS,
          )}
        >
          <Mark
            role={isDriveCopy(doc) ? "img" : undefined}
            aria-label={
              isDriveCopy(doc) ? RESOURCES_WORDS.fromDriveMark : undefined
            }
            aria-hidden={isDriveCopy(doc) ? undefined : true}
            className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
          />
          <span className="fr:min-w-0 fr:truncate">{doc.title}</span>
          <S.expand
            aria-hidden="true"
            className="fr:size-icon-small fr:shrink-0 fr:text-text-faint"
          />
        </button>
      }
    >
      <FileFacts doc={doc} index={index} onLeave={() => setOpen(false)} />
    </Popover>
  );
}

/**
 * The file itself: drawn, or the notice for a kind the viewer doesn't draw.
 * Only a file that previews asks for its links; one that doesn't asks for
 * nothing until Download is pressed.
 */
function FilePreview({
  doc,
  onDownload,
}: {
  doc: ResourceDocumentRow;
  onDownload: () => void;
}) {
  const kind = previewKind(doc);
  // `GET /v1/documents/{id}` refetches on focus once stale, minting a new
  // link; a photo or a PDF already open keeps what it has, and reads the
  // newer link only if its own failed.
  const query = useDocument(doc.id, { enabled: kind !== "none" });
  const url = selectDownloadUrl(query.data);
  // Bumped once a retry's refetch has landed, so the remounted file reads
  // the fresh link rather than the one that failed.
  const [attempt, setAttempt] = useState(0);
  const restart = useCallback(() => setAttempt((n) => n + 1), []);
  const { refetch } = query;
  const retry = () => {
    void refetch().then(restart);
  };

  if (kind === "none") {
    const drive = driveLink(doc);
    return (
      <div className="fr:flex fr:flex-1 fr:flex-col fr:items-center fr:justify-center fr:gap-1.5 fr:px-pane-pad fr:pb-16 fr:text-center">
        {drive ? (
          <S.drive
            aria-hidden="true"
            className="fr:mb-2 fr:size-icon-large fr:text-text-faint"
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
        <div className="fr:mt-3 fr:flex fr:flex-wrap fr:items-center fr:justify-center fr:gap-2">
          {drive ? (
            <>
              <Button asChild variant="main">
                <a href={drive} target="_blank" rel="noopener noreferrer">
                  {RESOURCE_MENU_LABELS["open-in-drive"]}
                </a>
              </Button>
              <Button onClick={onDownload}>
                {RESOURCE_MENU_LABELS.download}
              </Button>
            </>
          ) : (
            <Button variant="main" onClick={onDownload}>
              {RESOURCE_MENU_LABELS.download}
            </Button>
          )}
        </div>
      </div>
    );
  }
  if (query.isError && !url) {
    return (
      <div className="fr:px-pane-pad fr:pt-4">
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          error={query.error}
          retrying={query.isFetching}
          onRetry={retry}
        />
      </div>
    );
  }
  if (!url) return <FileSkeleton />;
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
    />
  );
}
