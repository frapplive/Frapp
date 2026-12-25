"use client";

import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import {
  FILE_KIND_WORD,
  RESOURCES_WORDS,
  documentChangedAt,
  movableFiles,
  resourceFolderLine,
  placeAudience,
  resourceAudienceOpen,
  mayUploadHere,
  resourcePath,
  useNowDate,
  type ResourceDocumentRow,
  type ResourcesData,
  type ResourcesPlace,
} from "@repo/hooks";
import { fileKind } from "@repo/hooks/document-library";
import { formatChangedDay } from "@repo/formatting";
import { moreLabel } from "@repo/validation";
import { cn } from "../ui/cn";
import { EmptyPlace } from "../ui/empty-place";
import { FOCUS_CLASS } from "../ui/focus";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { S } from "../ui/symbol";
import type { useResourceMenu } from "./resource-menu";
import { uploadPath } from "./resource-paths";
import {
  AudienceMark,
  FileLead,
  FolderLead,
  DriveMark,
  ResourceRow,
} from "./resource-rows";

/**
 * A folder's row (R4Docs, R4Folder): its name, what it holds, and when
 * something in it last changed. At the first level the line also says who
 * sees it, led by the lock, or the globe on a folder open to the whole
 * chapter (#7891); inside a folder the header says that once, for every row.
 */
export function ResourceFolderRow({
  place,
  audience,
  showAudience = true,
  menu,
  onOpenPlace,
  now,
}: {
  place: ResourcesPlace;
  audience: ResourcesData["audience"];
  showAudience?: boolean;
  menu: ReturnType<typeof useResourceMenu>;
  onOpenPlace: (key: string) => void;
  now: Date;
}) {
  const line = resourceFolderLine(
    place.facts,
    showAudience ? placeAudience(place, audience) : null,
  );
  return (
    <ResourceRow
      entries={menu.folderEntries(place)}
      lead={<FolderLead name={place.label} />}
      title={place.label}
      meta={
        showAudience && place.folder ? (
          <>
            <AudienceMark
              open={resourceAudienceOpen(place.folder.who_can_see)}
              className="fr:mr-1 fr:inline fr:align-text-bottom"
            />
            {line}
          </>
        ) : (
          line
        )
      }
      when={formatChangedDay(place.facts.changedAt, now)}
      arrow
      onOpen={() => onOpenPlace(place.key)}
    />
  );
}

/**
 * The path across the top (R4Folder): "Documents / Committees", each step
 * a link back to it and the place itself last, in plain words.
 */
function PlacePath({
  place,
  onOpenPlace,
}: {
  place: ResourcesPlace;
  onOpenPlace: (key: string | null) => void;
}) {
  const steps = resourcePath(place);
  const link = (label: string, key: string | null) => (
    <button
      type="button"
      onClick={() => onOpenPlace(key)}
      className={cn(
        "fr:shrink-0 fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-label fr:font-semibold fr:text-accent-text fr:hover:underline",
        FOCUS_CLASS,
      )}
    >
      {label}
    </button>
  );
  return (
    <nav
      aria-label={RESOURCES_WORDS.documents}
      className="fr:min-w-0 fr:flex-1"
    >
      <ol className="fr:m-0 fr:flex fr:min-w-0 fr:list-none fr:items-center fr:gap-2 fr:overflow-hidden fr:p-0 fr:text-label">
        <li className="fr:flex fr:shrink-0">
          {link(RESOURCES_WORDS.documents, null)}
        </li>
        {steps.map((step, at) => (
          <Fragment key={step.key}>
            <li aria-hidden="true" className="fr:text-text-faint">
              /
            </li>
            <li className="fr:flex fr:min-w-0">
              {at === steps.length - 1 ? (
                <span
                  aria-current="page"
                  className="fr:truncate fr:font-semibold fr:text-text"
                >
                  {step.label}
                </span>
              ) : (
                link(step.label, step.key)
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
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
  onOpenPlace,
  onSelect,
}: {
  place: ResourcesPlace;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  onOpenPlace: (key: string | null) => void;
  /** Turns select mode on in this place. */
  onSelect?: () => void;
}) {
  const audience = placeAudience(place, data.audience);
  const entries: MenuEntry[] = [...menu.folderEntries(place)];
  if (onSelect && movableFiles(place, data).length > 1) {
    entries.push("separator", {
      label: RESOURCES_WORDS.select,
      icon: <S.select />,
      onSelect,
    });
  }
  return (
    <div className="fr:flex fr:min-h-control fr:shrink-0 fr:items-center fr:gap-3">
      <PlacePath place={place} onOpenPlace={onOpenPlace} />
      {audience ? (
        <span className="fr:flex fr:shrink-0 fr:items-center fr:gap-1 fr:text-meta fr:text-text-muted">
          {place.folder ? (
            <AudienceMark
              open={resourceAudienceOpen(place.folder.who_can_see)}
            />
          ) : null}
          {audience}
        </span>
      ) : null}
      <MoreMenu size="small" label={moreLabel(place.label)} entries={entries} />
    </div>
  );
}

/**
 * What a folder holds (R4Folder, R4Inside's list): its folders, then its
 * files, each file saying its kind and when it changed.
 */
export function ResourcesPlaceList({
  place,
  data,
  menu,
  onOpenPlace,
  selecting = false,
  onDoneSelecting,
}: {
  place: ResourcesPlace;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  onOpenPlace: (key: string | null) => void;
  /** Select mode: each movable file takes a tick, and Move moves them. */
  selecting?: boolean;
  onDoneSelecting?: () => void;
}) {
  const router = useRouter();
  const now = useNowDate();
  const index = data.index!;
  if (selecting) {
    return (
      <SelectedFiles
        files={movableFiles(place, data)}
        menu={menu}
        onDone={() => onDoneSelecting?.()}
      />
    );
  }
  if (place.folders.length === 0 && place.files.length === 0) {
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
      {place.folders.map((inside) => (
        <ResourceFolderRow
          key={inside.key}
          place={inside}
          audience={data.audience}
          showAudience={false}
          menu={menu}
          onOpenPlace={onOpenPlace}
          now={now}
        />
      ))}
      {place.files.map((doc) => (
        <ResourceRow
          key={doc.id}
          entries={menu.fileEntries(index, doc)}
          lead={<FileLead doc={doc} />}
          title={doc.title}
          titleMark={doc.drive_file_id ? <DriveMark /> : undefined}
          meta={FILE_KIND_WORD[fileKind(doc)]}
          when={formatChangedDay(documentChangedAt(doc), now)}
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
          track="resources-place: move many"
          size="small"
          variant="main"
          unmet={chosen.length > 0 ? null : RESOURCES_WORDS.select}
          onClick={() => menu.moveFiles(chosen, onDone)}
        >
          {RESOURCES_WORDS.moveMany(chosen.length)}
        </Button>
        <LinkButton onClick={onDone}>
          {RESOURCES_WORDS.doneSelecting}
        </LinkButton>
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
