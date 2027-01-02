"use client";

import {
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  FILE_KIND_WORD,
  RESOURCES_WORDS,
  useResourceFile,
  useResourcesData,
  type ResourceDocumentRow,
  type ResourcesIndex,
} from "@repo/hooks";
import { driveLink } from "@repo/hooks/document-library";
import { useFileLink } from "@repo/hooks/file-link";
import {
  LOADING_WORDS,
  WEB_ADDRESS_PARAMS,
  isDriveCopy,
} from "@repo/validation";
import { useAddress } from "../shell/use-address";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Popover } from "@repo/ui/web/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { FileFacts } from "./file-facts";
import { useFileFrom } from "./file-from";
import { FilePreview } from "./file-preview";
import { FileSkeleton } from "./file-view";
import { SkeletonLine } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { useDocumentsOpen } from "./resources-open";
import { useResourceMenu } from "./resource-menu";
import { folderPath } from "./resource-paths";
import { useRouter, useSearchParams } from "@repo/ui/web/page-move";

/**
 * A file opened (3C7, #7299; board R4File), at `/documents?document=<id>`,
 * over the page it was pressed on. Its header holds the name in a pill that
 * opens what Details says (its event or folder, who added it, who can see
 * it) and More (the file's one menu, with Download and Open in Google
 * Drive); a control floats over the file with the page, the zoom and Fit to
 * width (`file-view.tsx`).
 *
 * A Word, Excel or PowerPoint file is drawn as its PDF copy. A file that
 * can't be previewed says so, with Open in Google Drive as its main button on
 * a Drive copy and Download beside it. A meeting's minutes are no file: their
 * address goes on to them.
 */
export function FileRecord() {
  const id = useSearchParams().get(WEB_ADDRESS_PARAMS.documents.document);
  const opens = useDocumentsOpen();
  return opens && id ? (
    <ResourceFile id={id} />
  ) : (
    <FilePane {...NOT_READ_YET}>
      <FileSkeleton />
    </FilePane>
  );
}

/**
 * The header until the file's name is here. The arrow beside it goes to
 * wherever the file was opened from, so no other page is named in it.
 */
const NOT_READ_YET = {
  title: LOADING_WORDS.label,
  titleMark: <SkeletonLine width="short" />,
};

/** A viewer's pane: its name over the file, and a line between the two. */
export function FilePane({
  title,
  children,
  ...header
}: Pick<ComponentProps<typeof PaneHeader>, "title" | "titleMark" | "more"> & {
  children: ReactNode;
}) {
  return (
    <Pane aria-label={title}>
      <PaneHeader
        title={title}
        compact
        className="fr:border-b fr:border-line"
        {...header}
      />
      {children}
    </Pane>
  );
}

function ResourceFile({ id }: { id: string }) {
  const router = useRouter();
  const { finish } = useAddress();
  const data = useResourcesData();
  const { index } = data;
  const menu = useResourceMenu(data, {
    onDeletedFile: (doc) => {
      if (doc.id === id) finish();
    },
  });
  const { doc, waiting, failed } = useResourceFile(id, index, {
    opening: true,
  });
  const minutes = doc?.meeting_id ?? null;
  // Minutes are no file: their address opens them where Resources' rows
  // do, once the minutes read says where that is.
  const minutesHref =
    doc && minutes && menu.minutesSettled ? menu.fileHref(doc) : null;
  useEffect(() => {
    if (minutesHref) router.replace(minutesHref);
  }, [minutesHref, router]);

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
  const reading = !index || minutes !== null || waiting;
  if (doc && !minutes) {
    body = (
      <>
        {listFailed}
        <DocumentPreview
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
  } else if (reading) {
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
              onClick={() => router.replace(folderPath(null))}
            />
          }
          flush
        />
      </div>
    );
  }

  return (
    <FilePane
      {...(doc && !minutes
        ? {
            title: doc.title,
            titleMark: <FileTitle doc={doc} index={index} />,
          }
        : reading && !listFailed
          ? NOT_READ_YET
          : { title: FILE_KIND_WORD.other })}
      more={
        doc && index && !minutes
          ? menu.fileEntries(index, doc, { opened: true })
          : undefined
      }
    >
      {body}
      {menu.dialogs}
    </FilePane>
  );
}

function DocumentPreview({
  doc,
  ...presses
}: {
  doc: ResourceDocumentRow;
} & Pick<ComponentProps<typeof FilePreview>, "onDownload" | "onOpenInDrive">) {
  return (
    <FilePreview
      file={doc}
      link={useFileLink(doc)}
      drive={driveLink(doc)}
      from={useFileFrom(doc.id)}
      {...presses}
    />
  );
}

/**
 * The open file's name in a pill, as a channel's is on the phone:
 * pressed, it says what Details does.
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
