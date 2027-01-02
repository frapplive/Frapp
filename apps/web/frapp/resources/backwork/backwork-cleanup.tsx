"use client";

import { useMemo, useState } from "react";
import {
  BACKWORK_WORDS,
  backworkCleanupRows,
  useBackworkLibrary,
  type BackworkCleanupRow,
} from "@repo/hooks";
import { Face } from "@repo/ui/web/face";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../../ui/pane";
import { PaneHeader } from "../../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { type SymbolName } from "@repo/ui/web/symbol";
import { useAddress } from "../../shell/use-address";
import { MenuRow } from "../resource-rows";
import {
  TaxonomyDeleteDialog,
  TaxonomyMergeDialog,
  TaxonomyRenameDialog,
  useCourseNameDialog,
  type DeleteTarget,
  type TaxonomyTarget,
} from "./backwork-dialogs";
import { BACKWORK_VIEW_PATH } from "./backwork-paths";

type Open =
  | { kind: "rename"; target: TaxonomyTarget }
  | { kind: "merge"; target: Omit<TaxonomyTarget, "current"> }
  | { kind: "delete"; target: DeleteTarget }
  | null;

/**
 * An admin's clean-up list over Backwork (#7713), at
 * `/documents?view=backwork&panel=cleanup`, opened from its header:
 * every named course, whose menu renames it and deletes its name and
 * nicknames (§ Course Names; its files keep their number), then every
 * department and professor uploads made, each a row saying how many files
 * it holds, whose menu renames (or names a department), merges it into
 * another and, only when no file uses it, deletes it (§ Taxonomy Admin).
 * Rename and merge are the dialogs a file's own menu opens
 * (`backwork-dialogs.tsx`), so each job has one form. A pane, not a
 * dialog: it holds a list that grows with the library.
 */
export function BackworkCleanupPane({
  hold,
}: {
  /** Why a paid write can't be made right now, or null. */
  hold: string | null;
}) {
  const { closeTo } = useAddress();
  const library = useBackworkLibrary(true);
  const { rows, departments, professors, courses } = library;
  const lists = useMemo(
    () => backworkCleanupRows({ rows, departments, professors, courses }),
    [rows, departments, professors, courses],
  );
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  // The list is an admin's, so the course dialog renames a set name.
  const courseName = useCourseNameDialog(courses, true, hold);

  const entries = (row: BackworkCleanupRow): MenuEntry[] => {
    const write = {
      disabled: Boolean(hold),
      detail: hold ?? undefined,
    };
    const remove: MenuEntry = {
      label: BACKWORK_WORDS.delete,
      icon: "delete",
      danger: true,
      onSelect: () =>
        setOpen({
          kind: "delete",
          target: {
            entity: row.entity,
            id: row.id,
            label: row.label,
            files: row.files,
          },
        }),
      ...write,
    };
    const entity = row.entity;
    if (entity === "course") {
      const course = row.course;
      return [
        {
          label: BACKWORK_WORDS.rename,
          icon: "edit",
          onSelect: () => {
            if (course) courseName.open({ ...course, label: row.label });
          },
          ...write,
        },
        "separator",
        remove,
      ];
    }
    const target = { entity, id: row.id, label: row.label };
    const list: MenuEntry[] = [
      {
        label:
          row.entity === "department"
            ? BACKWORK_WORDS.nameIt
            : BACKWORK_WORDS.rename,
        icon: "edit",
        onSelect: () =>
          setOpen({
            kind: "rename",
            target: { ...target, current: row.current },
          }),
        ...write,
      },
      {
        label: BACKWORK_WORDS.mergeEntry,
        icon: "merge",
        onSelect: () => setOpen({ kind: "merge", target }),
        ...write,
      },
    ];
    if (row.files === 0) list.push("separator", remove);
    return list;
  };

  const section = (
    title: string,
    rows: readonly BackworkCleanupRow[],
    symbol: SymbolName,
  ) => (
    <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
      <SectionHeader title={title} count={rows.length || undefined} />
      <Group>
        {rows.length === 0 ? (
          <EmptyLine line={BACKWORK_WORDS.noneYet} />
        ) : (
          rows.map((row) => (
            <MenuRow
              key={row.id}
              name={row.label}
              entries={entries(row)}
              lead={
                <Face
                  name={row.label}
                  shape="thing"
                  size="medium"
                  symbol={symbol}
                />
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
        {lists.courses.length > 0
          ? section(BACKWORK_WORDS.courses, lists.courses, "study")
          : null}
        {section(BACKWORK_WORDS.departments, lists.departments, "study")}
        {section(BACKWORK_WORDS.professors, lists.professors, "profile")}
      </>
    );
  }

  return (
    <Pane aria-label={BACKWORK_WORDS.cleanUp}>
      <PaneHeader
        title={BACKWORK_WORDS.cleanUpTitle}
        back={{
          to: BACKWORK_WORDS.backToBackwork,
          onBack: () => closeTo(BACKWORK_VIEW_PATH),
        }}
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
      {courseName.dialog}
      <TaxonomyDeleteDialog
        target={open?.kind === "delete" ? open.target : null}
        hold={hold}
        onClose={close}
      />
    </Pane>
  );
}
