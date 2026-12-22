"use client";

import { useRouter } from "next/navigation";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  BACKWORK_SHOWN,
  BACKWORK_WORDS,
  backworkCourseTarget,
  backworkMenu,
  backworkRowLines,
  useBackworkDraftCount,
  useBackworkLibrary,
  useBackworkSearch,
  useFetchBackworkDownloadUrls,
  useFetchBackworkResource,
  zipAllowed,
  type BackworkLibrary,
  type BackworkMenuAction,
  type BackworkViewer,
  type LibraryRow,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useKeptView } from "@repo/hooks/kept-view";
import {
  ZipTooLargeError,
  buildBackworkZip,
  saveBlob,
  zipEntryNames,
} from "@/lib/backwork-zip";
import { toastLine } from "../../root/toast-bridge";
import {
  ActiveFilterChips,
  FilterRowsBody,
} from "../../ui/active-filter-chips";
import { Face } from "../../ui/face";
import { SearchField } from "../../ui/field";
import type { MenuEntry } from "../../ui/menu";
import { FilterButton } from "../../ui/pane-header";
import { Group } from "../../ui/row";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../../ui/states";
import { S } from "../../ui/symbol";
import { toast } from "../../ui/toast";
import { ResourceRow } from "../resource-rows";
import { saveBackworkFile } from "./backwork-file";
import {
  BackworkDetailsDialog,
  DeleteBackworkDialog,
  TaxonomyMergeDialog,
  TaxonomyRenameDialog,
  useCourseNameDialog,
  type TaxonomyTarget,
} from "./backwork-dialogs";
import { BACKWORK_UPLOAD_PATH } from "./backwork-paths";

/** Each menu row's symbol (R4Menus: a symbol on every row). */
const ICONS: Record<BackworkMenuAction, ReactNode> = {
  download: <S.download />,
  details: <S.details />,
  "name-course": <S.edit />,
  "rename-professor": <S.edit />,
  "merge-professor": <S.merge />,
  "name-department": <S.edit />,
  "merge-department": <S.merge />,
  delete: <S.delete />,
};

/**
 * Backwork, Resources' second view on web (3C12, #7304). No board draws it,
 * so it takes R4Docs' and R4Search's row language: the field says how much
 * it searches, the Filter button beside it with what is on as chips under
 * it, then the files as rows (a thing symbol, the title with a lock when
 * names were blacked out, the course, type and copy, and the term at the
 * edge), newest term first or best match first. A press saves the file
 * (Backwork is never shown inline, `spec/behavior/backwork.md` § Storage),
 * and right click and "..." open the one menu (`backworkMenu`).
 *
 * Today's rules hold: the search and filters are `backwork-library.ts`, the
 * zip shows only once a search or filter has narrowed the list and only for
 * 50 files or fewer, an uploader sees a line for their drafts, and paid
 * writes go grey on a lapsed chapter or offline (`hold`).
 */
export function BackworkView({
  viewer,
  hold,
}: {
  viewer: BackworkViewer;
  /** Why a paid write can't be made right now, or null. */
  hold: string | null;
}) {
  const library = useBackworkLibrary(true);
  const drafts = useBackworkDraftCount(viewer.uploads);
  const [typed, setTyped] = useKeptView("backwork:search", "");
  // The field keeps up with the keys; the list follows a moment behind.
  const query = useDeferredValue(typed);
  const search = useBackworkSearch(library.rows, query);

  let body: ReactNode;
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
  } else if (library.rows.length === 0) {
    body = <BackworkEmpty viewer={viewer} />;
  } else {
    body = (
      <>
        <div className="fr:flex fr:shrink-0 fr:items-center fr:gap-2">
          <SearchField
            className="fr:min-w-0 fr:flex-1"
            value={typed}
            onChange={setTyped}
            placeholder={BACKWORK_WORDS.searchAll(library.rows.length)}
          />
          {search.filterRows.length > 0 ? (
            <FilterButton count={search.filterCount}>
              <FilterRowsBody filters={search.filterRows} />
            </FilterButton>
          ) : null}
        </div>
        <ActiveFilterChips filters={search.filterRows} />
        <BackworkList
          library={library}
          search={search}
          total={library.rows.length}
          query={query}
          viewer={viewer}
          hold={hold}
          onClear={() => {
            setTyped("");
            search.clearFilters();
          }}
        />
      </>
    );
  }

  return (
    <>
      {drafts > 0 ? <DraftsLine count={drafts} /> : null}
      {body}
    </>
  );
}

/**
 * The member's drafts, one line over the list (§ Drafts and the Review
 * Table, "On /backwork"), so a batch started yesterday isn't forgotten.
 */
function DraftsLine({ count }: { count: number }) {
  const router = useRouter();
  return (
    <p className="fr:m-0 fr:flex fr:shrink-0 fr:flex-wrap fr:items-center fr:gap-x-2 fr:text-label fr:text-text-muted">
      {BACKWORK_WORDS.drafts(count)}
      <LinkButton onClick={() => router.push(BACKWORK_UPLOAD_PATH)}>
        {BACKWORK_WORDS.reviewDrafts}
      </LinkButton>
    </p>
  );
}

/** No backwork yet: one line, and Upload for whoever may add some (P1.3). */
function BackworkEmpty({ viewer }: { viewer: BackworkViewer }) {
  return (
    <div className="fr:flex fr:flex-col fr:items-center fr:gap-2 fr:pt-16 fr:text-center">
      <h2 className="fr:m-0 fr:text-display">{BACKWORK_WORDS.noFiles}</h2>
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {viewer.uploads
          ? BACKWORK_WORDS.noFilesUploader
          : BACKWORK_WORDS.noFilesMember}
      </p>
    </div>
  );
}

function BackworkList({
  library,
  search,
  total,
  query,
  viewer,
  hold,
  onClear,
}: {
  library: BackworkLibrary;
  search: ReturnType<typeof useBackworkSearch>;
  total: number;
  query: string;
  viewer: BackworkViewer;
  hold: string | null;
  onClear: () => void;
}) {
  const menu = useBackworkMenu(library, viewer, hold);
  // Show all holds for the search and filters it was pressed on: a new one
  // starts at the top of its list again, and a refetch (after a delete, a
  // rename, a merge) keeps the list as long as it was.
  const searchKey = `${query}\u0000${search.filterRows.map((row) => row.value).join("\u0000")}`;
  const [allFor, setAllFor] = useKeptView<string | null>("backwork:all", null);
  const all = allFor === searchKey;
  const zip = useBackworkZip();
  const results = search.results;
  const lines = useMemo(() => results.map(backworkRowLines), [results]);

  if (results.length === 0) {
    return (
      <EmptyLine
        action={
          <LinkButton onClick={onClear}>{BACKWORK_WORDS.clearAll}</LinkButton>
        }
      >
        {BACKWORK_WORDS.noMatch}
      </EmptyLine>
    );
  }
  const shownCount = all
    ? results.length
    : Math.min(results.length, BACKWORK_SHOWN);
  const count = results.length;
  return (
    <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
      <SectionHeader
        title={BACKWORK_WORDS.count(count, total, search.narrowed)}
        count={
          query.trim()
            ? BACKWORK_WORDS.bestMatchFirst
            : BACKWORK_WORDS.newestTermFirst
        }
        action={
          search.narrowed ? (
            <ZipButton
              count={count}
              zipping={zip.zipping}
              onZip={() => zip.make(results.map((result) => result.item))}
            />
          ) : undefined
        }
      />
      <Group>
        {lines.slice(0, shownCount).map((line, index) => {
          const row = results[index]!.item;
          return (
            <ResourceRow
              key={row.resource.id}
              entries={menu.entries(row)}
              lead={
                <Face name={line.title} shape="thing" size="medium">
                  <S.document aria-hidden="true" />
                </Face>
              }
              title={line.title}
              titleMark={
                line.redacted ? (
                  <S.lock
                    role="img"
                    aria-label={BACKWORK_WORDS.redacted}
                    className="fr:ml-1.5 fr:inline fr:size-icon-small fr:align-middle fr:text-text-faint"
                  />
                ) : undefined
              }
              meta={line.meta || undefined}
              when={line.term}
              onOpen={() => menu.download(row)}
            />
          );
        })}
        {count > shownCount ? (
          <EmptyLine
            className="fr:border-t fr:border-line"
            action={
              <LinkButton
                track="backwork-view: show more"
                onClick={() => setAllFor(searchKey)}
              >
                {BACKWORK_WORDS.showMore(count)}
              </LinkButton>
            }
          >
            {null}
          </EmptyLine>
        ) : null}
      </Group>
      {menu.dialogs}
    </section>
  );
}

/**
 * The zip, at the list's trailing edge once it is narrowed (§ Browsing and
 * Search): off past 50 files, saying to narrow further, so the reason is
 * in its words and not only on hover.
 */
function ZipButton({
  count,
  zipping,
  onZip,
}: {
  count: number;
  zipping: { done: number; total: number } | null;
  onZip: () => void;
}) {
  if (zipping) {
    return (
      <span
        className="fr:text-label fr:text-text-muted fr:tabular-nums"
        aria-live="polite"
      >
        {BACKWORK_WORDS.zipping(zipping.done, zipping.total)}
      </span>
    );
  }
  if (!zipAllowed(count)) {
    return (
      <span className="fr:text-label fr:text-text-faint">
        {BACKWORK_WORDS.zipNarrow}
      </span>
    );
  }
  return (
    <LinkButton
      track="backwork-view: zip"
      onClick={onZip}
      className="fr:flex fr:items-center fr:gap-1"
    >
      <S.archive aria-hidden="true" className="fr:size-icon-small" />
      {BACKWORK_WORDS.zip(count)}
    </LinkButton>
  );
}

/**
 * The zip itself: signed links for the files (`GET /v1/backwork/download-urls`),
 * fetched and zipped in the browser (`lib/backwork-zip.ts`, which holds the
 * 250 MB cap), then saved. Leaving the view stops a zip mid-way.
 */
function useBackworkZip() {
  const fetchUrls = useFetchBackworkDownloadUrls();
  const [zipping, setZipping] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const make = async (rows: readonly LibraryRow[]) => {
    if (abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setZipping({ done: 0, total: rows.length });
    try {
      const names = zipEntryNames(
        rows.map((row) => ({
          title: row.title,
          storagePath: row.resource.storage_path,
        })),
      );
      const signed = await fetchUrls(rows.map((row) => row.resource.id));
      const urlById = new Map(
        signed.map((file) => [file.id, file.download_url]),
      );
      const result = await buildBackworkZip(
        rows.map((row, index) => ({
          name: names[index] ?? row.title,
          url: urlById.get(row.resource.id) ?? null,
        })),
        {
          signal: controller.signal,
          onProgress: (done, total) => setZipping({ done, total }),
        },
      );
      saveBlob(
        result.blob,
        `backwork-${new Date().toISOString().slice(0, 10)}.zip`,
      );
      if (result.missed > 0) {
        toast({
          line: BACKWORK_WORDS.zipPartial(result.added, rows.length),
          track: "backwork-view: zip partial",
        });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      toast({
        line:
          error instanceof ZipTooLargeError
            ? BACKWORK_WORDS.zipTooLarge
            : toastLine(BACKWORK_WORDS.cantZip, errorCopy(error)),
      });
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setZipping(null);
      }
    }
  };

  return { zipping, make: (rows: readonly LibraryRow[]) => void make(rows) };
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
function useBackworkMenu(
  library: BackworkLibrary,
  viewer: BackworkViewer,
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
        toast({
          line: toastLine(BACKWORK_WORDS.cantDownload, errorCopy(error)),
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
