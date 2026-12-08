"use client";

import { Fragment, useMemo } from "react";
import {
  FILE_KIND_WORD,
  RESOURCES_WORDS,
  RESOURCE_AUDIENCE_LIMITED,
  documentChangedAt,
  resourceFolderLine,
  resourcePath,
  useNow,
  type ResourcesData,
  type ResourcesPlace,
} from "@repo/hooks";
import { fileKind } from "@repo/hooks/document-library";
import { formatChangedDay } from "@repo/formatting";
import { moreLabel } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { MoreMenu } from "../ui/menu";
import { Group } from "../ui/row";
import { EmptyLine } from "../ui/states";
import type { useResourceMenu } from "./resource-menu";
import {
  FileLead,
  FolderLead,
  DriveMark,
  ResourceRow,
} from "./resource-rows";

/**
 * A folder's row (R4Docs, R4Folder): its name, what it holds, and when
 * something in it last changed. At the first level the line also says who
 * sees it; inside a folder the header says that once, for every row.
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
  return (
    <ResourceRow
      entries={menu.folderEntries(place)}
      lead={<FolderLead name={place.label} />}
      title={place.label}
      meta={resourceFolderLine(
        place.facts,
        showAudience
          ? place.folder
            ? audience(place.folder.who_can_see)
            : place.facts.limited
              ? RESOURCE_AUDIENCE_LIMITED
              : null
          : null,
      )}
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
    <nav aria-label={RESOURCES_WORDS.documents} className="fr:min-w-0 fr:flex-1">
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

/** Who sees a place, said once over everything in it. */
function placeAudience(place: ResourcesPlace, data: ResourcesData) {
  return place.folder
    ? data.audience(place.folder.who_can_see)
    : place.facts.limited
      ? RESOURCE_AUDIENCE_LIMITED
      : null;
}

/**
 * The head of a folder (R4Folder): the path, who sees it said once, and the
 * folder's own menu. Who can see and edit opens from that menu (3C9); the
 * board's audience pill is read-only words until then. It stays while a
 * search in the folder is showing, so the place is never lost.
 */
export function ResourcesPlaceHead({
  place,
  data,
  menu,
  onOpenPlace,
}: {
  place: ResourcesPlace;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  onOpenPlace: (key: string | null) => void;
}) {
  const audience = placeAudience(place, data);
  return (
    <div className="fr:flex fr:min-h-control fr:items-center fr:gap-3">
      <PlacePath place={place} onOpenPlace={onOpenPlace} />
      {audience ? (
        <span className="fr:shrink-0 fr:text-meta fr:text-text-muted">
          {audience}
        </span>
      ) : null}
      <MoreMenu
        size="small"
        label={moreLabel(place.label)}
        entries={menu.folderEntries(place)}
      />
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
}: {
  place: ResourcesPlace;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  onOpenPlace: (key: string | null) => void;
}) {
  const nowMs = useNow();
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const index = data.index!;
  if (place.folders.length === 0 && place.files.length === 0) {
    return (
      <Group>
        <EmptyLine>{RESOURCES_WORDS.emptyFolder}</EmptyLine>
      </Group>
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
