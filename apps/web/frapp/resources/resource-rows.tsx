"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import {
  RESOURCES_WORDS,
  fileRowWords,
  fileTile,
  placeAudience,
  resourceAudienceOpen,
  resourceFolderLine,
  useNowDate,
  type FileTileLook,
  type ResourceDocumentRow,
  type ResourcesData,
  type ResourcesPlace,
} from "@repo/hooks";
import { fileKind, type FileKind } from "@repo/hooks/document-library";
import { FileTile } from "@repo/ui/web/file-tile";
import { moreLabel } from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { ContextMenu, MoreMenu, type MenuEntry } from "../ui/menu";
import { pressAttributes } from "../ui/press-name";
import { Row } from "../ui/row";
import { S, type SymbolIcon } from "../ui/symbol";
import { placePath } from "./resource-paths";

/** What kind of file it is, by its letters, or a symbol where it has none. */
export function KindTile({
  says,
  color,
  symbol: Mark = S.document,
}: FileTileLook & { symbol?: SymbolIcon }) {
  return (
    <FileTile
      says={says ?? { mark: <Mark className="fr:size-icon" /> }}
      color={color}
    />
  );
}

/** A file's lead, wherever a file is listed. */
export function FileLead({ kind }: { kind: FileKind }) {
  return (
    <KindTile
      {...fileTile(kind)}
      symbol={kind === "minutes" ? S.minutes : S.document}
    />
  );
}

/**
 * Who a folder (or a set of minutes) is for, as a mark (#7891): the lock on
 * a limited list, the open mark on one open to the whole chapter, which
 * folders start without since #7889. The words beside it say who, so the
 * mark itself is silent.
 */
export function AudienceMark({
  open,
  onTicket = false,
  className,
}: {
  open: boolean;
  onTicket?: boolean;
  className?: string;
}) {
  const Mark = open ? S.everyone : S.lock;
  return (
    <Mark
      aria-hidden="true"
      data-audience={open ? "open" : "limited"}
      className={cn(
        "fr:size-icon-small fr:shrink-0",
        onTicket ? "fr:text-paper-ink-light" : "fr:text-text-muted",
        className,
      )}
    />
  );
}

/** At the edge of a row that steps into a folder. */
function RowArrow() {
  return (
    <S.open
      aria-hidden="true"
      className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
    />
  );
}

/** On what is pinned for the chapter. */
function PinMark() {
  return (
    <S.pin
      aria-hidden="true"
      className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
    />
  );
}

/** After the name of a file whose working copy lives in Google Drive. */
function DriveMark() {
  return (
    <S.drive
      role="img"
      aria-label={RESOURCES_WORDS.fromDriveMark}
      className="fr:ml-1.5 fr:inline fr:size-icon-small fr:align-middle fr:text-text-faint"
    />
  );
}

/** A row with its thing's menu: a right click and its ⋯ open the same one. */
export function MenuRow({
  name,
  entries,
  trailing,
  ...row
}: {
  /** What the ⋯ is for, said aloud. */
  name: string;
  entries: readonly MenuEntry[];
} & Omit<ComponentProps<typeof Row>, "menu" | "menuLabel">) {
  const label = moreLabel(name);
  return (
    <Row
      {...row}
      menu={entries}
      menuLabel={label}
      trailing={
        <>
          {trailing}
          <MoreMenu size="small" label={label} entries={entries} />
        </>
      }
    />
  );
}

/**
 * A folder's row: what it holds, and who sees it where it stands away from
 * the folder it is in.
 */
export function ResourceFolderRow({
  place,
  audience,
  showAudience = true,
  pinned = false,
  entries,
}: {
  place: ResourcesPlace;
  audience: ResourcesData["audience"];
  showAudience?: boolean;
  pinned?: boolean;
  entries: readonly MenuEntry[];
}) {
  const line = resourceFolderLine(
    place.facts,
    showAudience ? placeAudience(place, audience) : null,
  );
  return (
    <MenuRow
      track="Resource folder"
      name={place.label}
      lead={
        <Face name={null} shape="thing" size="medium">
          <S.folder aria-hidden="true" />
        </Face>
      }
      title={place.label}
      label={[place.label, line, pinned && RESOURCES_WORDS.pinnedMark]
        .filter(Boolean)
        .join(", ")}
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
      trailing={
        <>
          {pinned ? <PinMark /> : null}
          <RowArrow />
        </>
      }
      href={placePath(place)}
      entries={entries}
    />
  );
}

/** A file's row: a press opens it. */
export function ResourceFileRow({
  doc,
  where = null,
  pinned = false,
  showDrive = false,
  entries,
  onOpen,
}: {
  doc: ResourceDocumentRow;
  /** The folder it is in, where its row stands away from it. */
  where?: string | null;
  pinned?: boolean;
  /** In a folder of both, which files are Drive's. */
  showDrive?: boolean;
  entries: readonly MenuEntry[];
  onOpen: () => void;
}) {
  const { title, meta, label } = fileRowWords(doc, {
    where,
    now: useNowDate(),
  });
  const drive = showDrive && !!doc.drive_file_id;
  return (
    <MenuRow
      track="Resource file"
      name={title}
      wrap
      lead={<FileLead kind={fileKind(doc)} />}
      title={
        drive ? (
          <>
            {title}
            <DriveMark />
          </>
        ) : (
          title
        )
      }
      label={pinned ? `${label}, ${RESOURCES_WORDS.pinnedMark}` : label}
      meta={meta}
      trailing={pinned ? <PinMark /> : null}
      onOpen={onOpen}
      entries={entries}
    />
  );
}

/** The last row of a list that holds more: all of them, here or on their own page. */
export function AllRow({
  track,
  words,
  ...goes
}: {
  track: string;
  words: string;
} & ({ href: string } | { onOpen: () => void })) {
  return (
    <Row
      track={track}
      size="compact"
      title={words}
      trailing={"href" in goes ? <RowArrow /> : undefined}
      {...goes}
    />
  );
}

/**
 * A folder's name over its files on Resources' own page: a press opens it, its
 * ⋯ and a right click are its menu, and a mark says who sees it, in words too
 * where that isn't everyone.
 */
export function FolderHeading({
  place,
  audience,
  pinned = false,
  entries,
}: {
  place: ResourcesPlace;
  audience: ResourcesData["audience"];
  pinned?: boolean;
  entries: readonly MenuEntry[];
}) {
  const who = placeAudience(place, audience);
  const open = !!place.folder && resourceAudienceOpen(place.folder.who_can_see);
  const label = moreLabel(place.label);
  const heading: ReactNode = (
    <h3 className="fr:m-0 fr:flex fr:min-w-0 fr:flex-1 fr:text-body">
      <Link
        {...pressAttributes("Resource folder heading")}
        href={placePath(place)}
        aria-label={[
          place.label,
          resourceFolderLine(place.facts, who),
          pinned && RESOURCES_WORDS.pinnedMark,
        ]
          .filter(Boolean)
          .join(", ")}
        className={cn(
          "fr:flex fr:min-h-control fr:min-w-0 fr:flex-1 fr:items-center fr:gap-1.5 fr:rounded-chip fr:font-semibold fr:text-text fr:no-underline fr:transition-opacity fr:hover:opacity-over fr:active:opacity-pressed",
          FOCUS_CLASS,
        )}
      >
        <span className="fr:truncate">
          <EmojiText text={place.label} />
        </span>
        <span className="fr:text-label fr:font-regular fr:text-text-muted">
          {place.facts.files.toLocaleString("en-US")}
        </span>
        <RowArrow />
        {pinned ? <PinMark /> : null}
        {who ? (
          <span className="fr:ml-auto fr:flex fr:min-w-0 fr:items-center fr:gap-1 fr:text-label fr:font-regular fr:text-text-muted">
            <AudienceMark open={open} />
            {open ? null : <span className="fr:truncate">{who}</span>}
          </span>
        ) : null}
      </Link>
    </h3>
  );
  return entries.length > 0 ? (
    <ContextMenu entries={entries} label={label}>
      <div className="fr:flex fr:items-center fr:gap-2 fr:pr-control-inset">
        {heading}
        <MoreMenu size="small" label={label} entries={entries} />
      </div>
    </ContextMenu>
  ) : (
    heading
  );
}
