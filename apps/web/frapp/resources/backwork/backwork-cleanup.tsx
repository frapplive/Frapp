"use client";

import { BookOpen, Merge, Pencil, Trash2, User } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  BACKWORK_WORDS,
  backworkCleanupRows,
  useBackworkLibrary,
  type BackworkCleanupRow,
} from "@repo/hooks";
import { Face } from "../../ui/face";
import type { MenuEntry } from "../../ui/menu";
import { Pane, PaneBody } from "../../ui/pane";
import { PaneHeader } from "../../ui/pane-header";
import { Group } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../../ui/states";
import { ResourceRow } from "../resource-rows";
import {
  TaxonomyDeleteDialog,
  TaxonomyMergeDialog,
  TaxonomyRenameDialog,
  type TaxonomyTarget,
} from "./backwork-dialogs";

type Open =
  | { kind: "rename"; target: TaxonomyTarget }
  | { kind: "merge" | "delete"; target: Omit<TaxonomyTarget, "current"> }
  | null;

/**
 * An admin's clean-up list over the Backwork view (#7713), at
 * `/documents?view=backwork&panel=cleanup`, opened from the view's "...":
 * every department and professor uploads made, each a row saying how many
 * files it holds, whose menu renames (or names a department), merges it
 * into another and, only when no file uses it, deletes it (§ Taxonomy
 * Admin). Rename and merge are the dialogs a file's own menu opens
 * (`backwork-dialogs.tsx`), so each job has one form. A pane, not a
 * dialog: it holds a list that grows with the library (rulebook § 2).
 */
export function BackworkCleanupPane({
  hold,
  onBack,
}: {
  /** Why a paid write can't be made right now, or null. */
  hold: string | null;
  onBack: () => void;
}) {
  const library = useBackworkLibrary(true);
  const { rows, departments, professors } = library;
  const lists = useMemo(
    () => backworkCleanupRows({ rows, departments, professors }),
    [rows, departments, professors],
  );
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  const entries = (row: BackworkCleanupRow): MenuEntry[] => {
    const write = {
      disabled: Boolean(hold),
      detail: hold ?? undefined,
    };
    const target = { entity: row.entity, id: row.id, label: row.label };
    const list: MenuEntry[] = [
      {
        label:
          row.entity === "department"
            ? BACKWORK_WORDS.nameIt
            : BACKWORK_WORDS.rename,
        icon: <Pencil />,
        onSelect: () =>
          setOpen({ kind: "rename", target: { ...target, current: row.current } }),
        ...write,
      },
      {
        label: BACKWORK_WORDS.mergeEntry,
        icon: <Merge />,
        onSelect: () => setOpen({ kind: "merge", target }),
        ...write,
      },
    ];
    if (row.files === 0) {
      list.push("separator", {
        label: BACKWORK_WORDS.delete,
        icon: <Trash2 />,
        danger: true,
        onSelect: () => setOpen({ kind: "delete", target }),
        ...write,
      });
    }
    return list;
  };

  const section = (
    title: string,
    rows: readonly BackworkCleanupRow[],
    icon: ReactNode,
  ) => (
    <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
      <SectionHeader title={title} count={rows.length || undefined} />
      <Group>
        {rows.length === 0 ? (
          <EmptyLine>{BACKWORK_WORDS.noneYet}</EmptyLine>
        ) : (
          rows.map((row) => (
            <ResourceRow
              key={row.id}
              entries={entries(row)}
              lead={
                <Face name={row.label} shape="thing" size="medium">
                  {icon}
                </Face>
              }
              title={row.label}
              meta={
                row.fullName
                  ? `${row.fullName} · ${BACKWORK_WORDS.usedBy(row.files)}`
                  : BACKWORK_WORDS.usedBy(row.files)
              }
            />
          ))
        )}
      </Group>
    </section>
  );

  let body;
  if (library.failed) {
    body = (
      <ErrorCard
        title={BACKWORK_WORDS.cantLoad}
        error={library.error}
        retrying={library.retrying}
        onRetry={library.retry}
      />
    );
  } else if (!library.rows) {
    body = (
      <Skeleton label={BACKWORK_WORDS.loading}>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
      </Skeleton>
    );
  } else {
    body = (
      <>
        <p className="fr:m-0 fr:text-label fr:text-text-muted">
          {BACKWORK_WORDS.cleanUpLine}
        </p>
        {section(
          BACKWORK_WORDS.departments,
          lists.departments,
          <BookOpen aria-hidden="true" />,
        )}
        {section(
          BACKWORK_WORDS.professors,
          lists.professors,
          <User aria-hidden="true" />,
        )}
      </>
    );
  }

  return (
    <Pane aria-label={BACKWORK_WORDS.cleanUp}>
      <PaneHeader
        title={BACKWORK_WORDS.cleanUpTitle}
        back={{ to: BACKWORK_WORDS.backToBackwork, onBack }}
        compact
      />
      <PaneBody className="fr:gap-4">{body}</PaneBody>
      <TaxonomyRenameDialog
        target={open?.kind === "rename" ? open.target : null}
        hold={hold}
        onClose={close}
      />
      <TaxonomyMergeDialog
        target={open?.kind === "merge" ? open.target : null}
        departments={library.departments}
        professors={library.professors}
        hold={hold}
        onClose={close}
      />
      <TaxonomyDeleteDialog
        target={open?.kind === "delete" ? open.target : null}
        hold={hold}
        onClose={close}
      />
    </Pane>
  );
}
