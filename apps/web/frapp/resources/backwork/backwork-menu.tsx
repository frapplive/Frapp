"use client";

import { useRef, useState } from "react";
import {
  BACKWORK_WORDS,
  backworkCourseTarget,
  backworkMenu,
  useFetchBackworkResource,
  type BackworkFileRow,
  type BackworkLibrary,
  type BackworkMenuAction,
  type BackworkViewer,
  type LibraryRow,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { backworkFileWebHref } from "@repo/validation";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Group } from "@repo/ui/web/group";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { errorToast } from "@repo/ui/web/toast";
import { finishRecord, useOpenId } from "../../shell/use-address";
import { KindTile, MenuRow } from "../resource-rows";
import { saveBackworkFile } from "./backwork-file";
import {
  BackworkDetailsDialog,
  DeleteBackworkDialog,
  TaxonomyMergeDialog,
  TaxonomyRenameDialog,
  useCourseNameDialog,
  type TaxonomyTarget,
} from "./backwork-dialogs";

/** Each menu row's symbol (R4Menus: a symbol on every row). */
const ICONS: Record<BackworkMenuAction, SymbolName> = {
  download: "download",
  details: "details",
  "name-course": "edit",
  "rename-professor": "edit",
  "merge-professor": "merge",
  "name-department": "edit",
  "merge-department": "merge",
  delete: "delete",
};

/** On a file whose names are blacked out; its row says so aloud. */
function RedactedMark() {
  return <Symbol name="hide" size="small" className="fr:text-text-muted" />;
}

export type BackworkMenu = ReturnType<typeof useBackworkMenu>;

/**
 * Backwork's files: a press opens one in the viewer
 * (`backwork-file-record.tsx`), where its row stays lit, and its right click
 * and ⋯ are its menu.
 */
export function BackworkRows({
  rows,
  menu,
}: {
  rows: readonly BackworkFileRow[];
  menu: BackworkMenu;
}) {
  const open = useOpenId("backwork-file");
  return (
    <Group>
      {rows.map(({ row, title, meta, says, color, redacted }) => (
        <MenuRow
          key={row.resource.id}
          track="Backwork file"
          name={title}
          wrap
          lead={<KindTile says={says} color={color} />}
          title={title}
          label={[title, meta, redacted && BACKWORK_WORDS.redacted]
            .filter(Boolean)
            .join(", ")}
          trailing={redacted ? <RedactedMark /> : undefined}
          meta={meta || undefined}
          href={backworkFileWebHref(row.resource.id)}
          current={open === row.resource.id}
          entries={menu.entries(row)}
        />
      ))}
    </Group>
  );
}

type Dialog =
  | { kind: "details" | "delete"; row: LibraryRow }
  | { kind: "rename"; target: TaxonomyTarget }
  | { kind: "merge"; target: Omit<TaxonomyTarget, "current"> }
  | null;

/**
 * The one menu on a Backwork file (`backworkMenu`'s rows, a line between
 * groups): Download, Details, the course's entry, an admin's rename and
 * merge, Delete last. A paid write is greyed while `hold` says why.
 */
export function useBackworkMenu(
  library: BackworkLibrary,
  viewer: BackworkViewer,
  /** Why a paid write can't be made right now, or null. */
  hold: string | null,
) {
  const fetchResource = useFetchBackworkResource();
  const [dialog, setDialog] = useState<Dialog>(null);
  const course = useCourseNameDialog(library.courses, viewer.admin, hold);
  // A second press on a file whose link is on its way does nothing.
  const saving = useRef(new Set<string>());

  const download = (row: LibraryRow) => {
    const id = row.resource.id;
    if (saving.current.has(id)) return;
    saving.current.add(id);
    saveBackworkFile(fetchResource, id)
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, BACKWORK_WORDS.cantDownload),
        }),
      )
      .finally(() => saving.current.delete(id));
  };

  const act = (row: LibraryRow, action: BackworkMenuAction) => {
    const { professor, department } = row;
    switch (action) {
      case "download":
        download(row);
        return;
      case "details":
      case "delete":
        setDialog({ kind: action, row });
        return;
      case "name-course": {
        const target = backworkCourseTarget(row);
        if (target) course.open(target);
        return;
      }
      case "rename-professor":
        if (professor) {
          setDialog({
            kind: "rename",
            target: {
              entity: "professor",
              id: professor.id,
              label: professor.name,
              current: professor.name,
            },
          });
        }
        return;
      case "merge-professor":
        if (professor) {
          setDialog({
            kind: "merge",
            target: {
              entity: "professor",
              id: professor.id,
              label: professor.name,
            },
          });
        }
        return;
      case "name-department":
        if (department) {
          setDialog({
            kind: "rename",
            target: {
              entity: "department",
              id: department.id,
              label: department.code,
              current: department.name ?? "",
            },
          });
        }
        return;
      case "merge-department":
        if (department) {
          setDialog({
            kind: "merge",
            target: {
              entity: "department",
              id: department.id,
              label: department.code,
            },
          });
        }
        return;
    }
  };

  const entries = (row: LibraryRow): MenuEntry[] => {
    const rows = backworkMenu(row, viewer, {
      coursesReady: library.coursesReady,
    });
    const list: MenuEntry[] = [];
    let group: number | null = null;
    for (const item of rows) {
      if (group !== null && item.group !== group) list.push("separator");
      group = item.group;
      list.push({
        label: item.label,
        track: "backwork-view: item label",
        icon: ICONS[item.action],
        onSelect: () => act(row, item.action),
        danger: item.destructive,
        disabled: Boolean(item.write && hold),
        // Why it's greyed while it is; else what it acts on.
        detail: item.write && hold ? hold : item.detail,
      });
    }
    return list;
  };

  const close = () => setDialog(null);
  const dialogs = (
    <>
      <BackworkDetailsDialog
        row={dialog?.kind === "details" ? dialog.row : null}
        onClose={close}
      />
      <DeleteBackworkDialog
        row={dialog?.kind === "delete" ? dialog.row : null}
        hold={hold}
        onClose={close}
        onDeleted={(id) => finishRecord("backwork-file", id)}
      />
      <TaxonomyRenameDialog
        target={dialog?.kind === "rename" ? dialog.target : null}
        hold={hold}
        onClose={close}
      />
      <TaxonomyMergeDialog
        target={dialog?.kind === "merge" ? dialog.target : null}
        departments={library.departments}
        professors={library.professors}
        hold={hold}
        onClose={close}
      />
      {course.dialog}
    </>
  );

  return { entries, download, dialogs };
}
