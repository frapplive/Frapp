"use client";

import { useState, type ReactNode } from "react";
import {
  FILE_KIND_WORD,
  RESOURCES_WORDS,
  minutesPlaceName,
  movableFiles,
  placeAudience,
  resourceAudienceOpen,
  mayUploadHere,
  resourcePath,
  type ResourceDocumentRow,
  type PlaceFiles,
  type ResourcesData,
  type ResourcesPlace,
} from "@repo/hooks";
import { fileKind } from "@repo/hooks/document-library";
import { moreLabel } from "@repo/validation";
import { PLACE_PATHS } from "../shell/pages";
import { cn } from "../ui/cn";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Group } from "@repo/ui/web/group";
import { useHoldContent } from "@repo/ui/web/hold-content";
import { Row } from "@repo/ui/web/row";
import { LinkButton } from "@repo/ui/web/link-button";
import type { useResourceMenu } from "./resource-menu";
import { placePath, uploadPath } from "./resource-paths";
import {
  AudienceMark,
  ResourceFileRow,
  ResourceFolderRow,
} from "./resource-rows";
import { fileBars, ResourcesFileBars } from "./resources-bars";
import { Link, useRouter } from "@repo/ui/web/page-move";

/**
 * Where a page inside Resources is: "Resources / Finance / Receipts", each
 * step a link back to it and the place itself last. A path too long for one
 * line goes on to the next, as the phone's does, so the place's own name
 * always shows. What is said or done about the whole of it is at the end.
 */
export function ResourcesPath({
  steps = [],
  here,
  children,
}: {
  /** What is between Resources and here, outermost first. */
  steps?: readonly { label: string; href: string }[];
  here: string;
  children?: ReactNode;
}) {
  const above = [
    { label: RESOURCES_WORDS.resources, href: PLACE_PATHS.resources },
    ...steps,
  ];
  return (
    <div className="fr:flex fr:min-h-control fr:shrink-0 fr:flex-wrap fr:items-center fr:gap-x-3 fr:gap-y-1">
      <nav
        aria-label={RESOURCES_WORDS.resources}
        className="fr:max-w-full fr:min-w-0 fr:grow"
      >
        <ol className="fr:m-0 fr:flex fr:min-w-0 fr:list-none fr:flex-wrap fr:items-center fr:gap-x-2 fr:gap-y-1 fr:p-0 fr:text-label">
          {above.map(({ label, href }) => (
            <li key={href} className="fr:flex fr:min-w-0 fr:gap-2">
              <Link
                href={href}
                className={cn(
                  "fr:truncate fr:rounded-chip fr:font-semibold fr:text-accent-text fr:no-underline fr:hover:underline",
                  FOCUS_CLASS,
                )}
              >
                {label}
              </Link>
              <span aria-hidden="true" className="fr:text-text-faint">
                /
              </span>
            </li>
          ))}
          <li className="fr:flex fr:min-w-0">
            <span
              aria-current="page"
              className="fr:truncate fr:font-semibold fr:text-text"
            >
              {here}
            </span>
          </li>
        </ol>
      </nav>
      {children ? (
        <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The head of a folder (R4Folder): the path, who sees it said once, and the
 * folder's own menu, where Who can see and edit opens (3C9, #7301). Its
 * menu also offers Select when some file here can be moved, for a Move of
 * several (3C6, #7298), as Google Drive's and Dropbox's lists select. It
 * stays while a search in the folder is showing, so the place is never
 * lost.
 */
export function ResourcesPlaceHead({
  place,
  data,
  menu,
  onSelect,
}: {
  place: ResourcesPlace;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** Turns select mode on in this place. */
  onSelect?: () => void;
}) {
  const audience = placeAudience(place, data.audience);
  const entries: MenuEntry[] = [...menu.folderEntries(place)];
  if (onSelect && movableFiles(place, data).length > 1) {
    entries.push("separator", {
      label: RESOURCES_WORDS.select,
      icon: "select",
      onSelect,
    });
  }
  return (
    <ResourcesPath
      steps={resourcePath(place)
        .slice(0, -1)
        .map((at) => ({ label: minutesPlaceName(at), href: placePath(at) }))}
      here={minutesPlaceName(place)}
    >
      {audience ? (
        <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-1 fr:text-meta fr:text-text-muted">
          {place.folder ? (
            <AudienceMark
              open={resourceAudienceOpen(place.folder.who_can_see)}
            />
          ) : null}
          <span className="fr:truncate">{audience}</span>
        </span>
      ) : null}
      <MoreMenu
        size="small"
        label={moreLabel(minutesPlaceName(place))}
        entries={entries}
      />
    </ResourcesPath>
  );
}

/** What a folder holds: its folders, then its files. */
export function ResourcesPlaceList({
  place,
  files,
  data,
  menu,
  selecting = false,
  onDoneSelecting,
}: {
  place: ResourcesPlace;
  /** What is still to come of its files, and whether they didn't load. */
  files: Pick<PlaceFiles, "waiting" | "failed">;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** Select mode: each movable file takes a tick, and Move moves them. */
  selecting?: boolean;
  onDoneSelecting?: () => void;
}) {
  const router = useRouter();
  const index = data.index!;
  const { waiting, failed } = files;
  // A folder's content is not there while bars stand in for its files.
  useHoldContent(waiting > 0);
  if (selecting && place.whole) {
    return (
      <SelectedFiles
        files={movableFiles(place, data)}
        menu={menu}
        onDone={() => onDoneSelecting?.()}
      />
    );
  }
  const inside = place.folders.map((folder) => (
    <ResourceFolderRow
      key={folder.key}
      place={folder}
      audience={data.audience}
      showAudience={false}
      entries={menu.folderEntries(folder)}
    />
  ));
  if (failed) {
    return (
      <>
        {inside.length > 0 ? <Group>{inside}</Group> : null}
        <ErrorCard
          title={RESOURCES_WORDS.cantLoadFiles}
          error={failed.error}
          retrying={failed.retrying}
          onRetry={failed.retry}
        />
      </>
    );
  }
  if (waiting > 0) {
    return inside.length > 0 ? (
      <Group>
        {inside}
        {fileBars(waiting)}
      </Group>
    ) : (
      <ResourcesFileBars count={waiting} />
    );
  }
  if (inside.length === 0 && place.files.length === 0) {
    return (
      <EmptyPlace
        place="folder"
        onAdd={
          mayUploadHere(place, data.viewer)
            ? () => router.push(uploadPath(place.folder?.name ?? null))
            : undefined
        }
      />
    );
  }
  return (
    <Group>
      {inside}
      {place.files.map((doc) => (
        <ResourceFileRow
          key={doc.id}
          doc={doc}
          showDrive
          entries={menu.fileEntries(index, doc)}
          onOpen={() => menu.openFile(doc)}
        />
      ))}
    </Group>
  );
}

/**
 * A folder's files in select mode (3C6, #7298): a tick on each file this
 * member may move, and over them how many are ticked, Move and Done.
 */
function SelectedFiles({
  files,
  menu,
  onDone,
}: {
  files: readonly ResourceDocumentRow[];
  menu: ReturnType<typeof useResourceMenu>;
  onDone: () => void;
}) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const chosen = files.filter((doc) => picked.has(doc.id));
  return (
    <>
      <div className="fr:flex fr:min-h-control fr:shrink-0 fr:items-center fr:gap-3">
        <span className="fr:flex-1 fr:text-label fr:font-semibold">
          {RESOURCES_WORDS.selected(chosen.length)}
        </span>
        <Button
          label={RESOURCES_WORDS.moveMany(chosen.length)}
          track="resources-place: move many"
          size="small"
          variant="main"
          unmet={chosen.length > 0 ? null : RESOURCES_WORDS.select}
          onClick={() => menu.moveFiles(chosen, onDone)}
        />
        <LinkButton label={RESOURCES_WORDS.doneSelecting} onClick={onDone} />
      </div>
      <Group>
        {files.map((doc) => (
          <div
            key={doc.id}
            className="fr:border-t fr:border-line fr:first:border-t-0"
          >
            <Row
              lead={
                <Checkbox
                  checked={picked.has(doc.id)}
                  onCheckedChange={(on) =>
                    setPicked((current) => {
                      const next = new Set(current);
                      if (on) next.add(doc.id);
                      else next.delete(doc.id);
                      return next;
                    })
                  }
                >
                  <span className="fr:sr-only">
                    {RESOURCES_WORDS.selectFile(doc.title)}
                  </span>
                </Checkbox>
              }
              title={doc.title}
              meta={FILE_KIND_WORD[fileKind(doc)]}
            />
          </div>
        ))}
      </Group>
    </>
  );
}
