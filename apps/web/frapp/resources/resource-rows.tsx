"use client";

import { useState, type ReactNode } from "react";
import { RESOURCES_WORDS } from "@repo/hooks";
import { fileKind, type FileKind } from "@repo/hooks/document-library";
import { moreLabel } from "@repo/validation";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { ContextMenu, MoreMenu, type MenuEntry } from "../ui/menu";
import { Row } from "../ui/row";
import { S } from "../ui/symbol";

/** Each kind of file's symbol. */
export const FILE_KIND_ICONS: Record<FileKind, ReactNode> = {
  minutes: <S.document aria-hidden="true" />,
  pdf: <S.document aria-hidden="true" />,
  word: <S.document aria-hidden="true" />,
  slides: <S.slides aria-hidden="true" />,
  spreadsheet: <S.spreadsheet aria-hidden="true" />,
  image: <S.photo aria-hidden="true" />,
  other: <S.document aria-hidden="true" />,
};

/** A file's lead: its kind's symbol on a tile (R4Docs). */
export function FileLead({
  doc,
  kind,
}: {
  doc: {
    title: string;
    content_type?: string | null;
    storage_path?: string | null;
    meeting_id?: string | null;
  };
  kind?: FileKind;
}) {
  return (
    <Face name={doc.title} shape="thing" size="medium">
      {FILE_KIND_ICONS[kind ?? fileKind(doc)]}
    </Face>
  );
}

/** A folder's lead (R4Docs, R4Folder). */
export function FolderLead({ name }: { name: string }) {
  return (
    <Face name={name} shape="thing" size="medium">
      <S.folder aria-hidden="true" />
    </Face>
  );
}

/**
 * Who sees a folder, as a mark before its words (#7891): the lock on a
 * folder with a list, and the open globe on one open to the whole chapter,
 * the deliberate choice since folders start closed (#7889). The words beside
 * it say who, so the mark itself is silent. The minutes' Readers pill and
 * lock chip lead with it too.
 */
export function AudienceMark({
  open,
  onPaper = false,
  className,
}: {
  open: boolean;
  onPaper?: boolean;
  className?: string;
}) {
  const Mark = open ? S.everyone : S.lock;
  return (
    <Mark
      aria-hidden="true"
      data-audience={open ? "open" : "limited"}
      className={cn(
        "fr:size-icon-small fr:shrink-0",
        onPaper ? "fr:text-paper-ink-muted" : "fr:text-text-muted",
        className,
      )}
    />
  );
}

/**
 * The quiet word at a row's trailing edge: when it changed. In a phone's
 * window the name needs that room, so it leads a file's meta line instead
 * (`ResourceRow`, #9000).
 */
function RowWhen({ children }: { children: ReactNode }) {
  return (
    <span className="fr:text-meta fr:text-text-muted fr:tabular-nums fr:whitespace-nowrap fr:max-rail:hidden">
      {children}
    </span>
  );
}

/** A folder's way in: the arrow at its row's edge. */
function RowArrow() {
  return (
    <S.open
      aria-hidden="true"
      className="fr:size-icon fr:shrink-0 fr:text-text-muted"
    />
  );
}

/**
 * The small Drive mark after the title of a file that comes from Google
 * Drive (R4Inside), which says where its working copy lives.
 */
export function DriveMark() {
  return (
    <S.drive
      role="img"
      aria-label={RESOURCES_WORDS.fromDriveMark}
      className="fr:ml-1.5 fr:inline fr:size-icon-small fr:align-middle fr:text-text-faint"
    />
  );
}

/**
 * A row in Resources with its menu: right click and the row's "..." open
 * the same entries (R4Menus, R4Inside). The wrapper takes the right click
 * and keeps the line between rows, which the row itself draws only when it
 * isn't first.
 */
export function ResourceRow({
  entries,
  title,
  titleMark,
  lead,
  meta,
  detail,
  when,
  arrow = false,
  action,
  onOpen,
  href,
}: {
  entries: readonly MenuEntry[];
  title: string;
  /** After the title: the lock on a file not everyone can see. */
  titleMark?: ReactNode;
  lead: ReactNode;
  meta?: ReactNode;
  /** A line under the meta: minutes' gist (#5680). */
  detail?: ReactNode;
  when?: string | null;
  /** A folder, or a burst that opens one: the arrow at the edge. */
  arrow?: boolean;
  /** A button at the row's edge: a meeting's Write minutes (R7Find). */
  action?: ReactNode;
  onOpen?: () => void;
  href?: string;
}) {
  const label = moreLabel(title);
  // The "..." shows on the row under the pointer or the focus, and while its
  // menu is open (R4Inside); a touch screen, with no pointer to rest, always
  // shows it.
  const [menuOpen, setMenuOpen] = useState(false);
  const row = (
    <div className="fr:group fr:border-t fr:border-line fr:first:border-t-0">
      <Row
        lead={lead}
        title={
          titleMark ? (
            <>
              {title}
              {titleMark}
            </>
          ) : (
            title
          )
        }
        // A folder's row leaves the date out there, as the phone's does.
        meta={
          when && !arrow ? (
            <>
              <span className="fr:hidden fr:max-rail:inline">
                {when}
                {meta ? " · " : null}
              </span>
              {meta}
            </>
          ) : (
            meta
          )
        }
        detail={detail}
        onOpen={onOpen}
        href={href}
        trailing={
          <>
            {when ? <RowWhen>{when}</RowWhen> : null}
            {action}
            <span
              className={
                menuOpen
                  ? "fr:flex"
                  : "fr:hidden fr:group-hover:flex fr:group-focus-visible-within:flex fr:pointer-coarse:flex"
              }
            >
              <MoreMenu
                size="small"
                label={label}
                entries={entries}
                onOpenChange={setMenuOpen}
              />
            </span>
            {arrow ? <RowArrow /> : null}
          </>
        }
      />
    </div>
  );
  // A row with nothing to do but open (a burst) has no menu to right click.
  return entries.length > 0 ? (
    <ContextMenu entries={entries} label={label}>
      {row}
    </ContextMenu>
  ) : (
    row
  );
}
