import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  BACKWORK_SHOWN,
  BACKWORK_WORDS,
  backworkDetails,
  backworkMenu,
  backworkRowLines,
  useBackworkDraftCount,
  useBackworkLibrary,
  useBackworkSearch,
  useDeleteBackworkResource,
  useFetchBackworkResource,
  type BackworkMenuAction,
  type BackworkViewer,
  type LibraryRow,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useKeptView } from "@repo/hooks/kept-view";
import { color, size, space, text } from "../theme";
import { ActiveFilterChips, FilterRowsBody } from "../ui/active-filter-chips";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { FilterButton } from "../ui/filter-button";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import type { SymbolName } from "../ui/symbol";
import { toast, toastLine } from "../ui/toast";
import { useShareOneSheet } from "./share-one-sheet";

/** Each menu row's symbol (R4Phones2's, as Documents' are). */
const SYMBOLS: Partial<Record<BackworkMenuAction, SymbolName>> = {
  download: "share",
  details: "details",
  delete: "delete",
};

/**
 * Backwork on the phone (3C12, #7304): web's
 * `resources/backwork/backwork-view.tsx`, in its words and order. The field
 * says how much it searches, the Filter button beside it opens the filters
 * in a sheet with what is on as chips under it, then the files as rows: a
 * tap hands the file to the share sheet, saved or sent on, never shown as a
 * page (`spec/behavior/backwork.md` § Storage), and a long press opens its
 * menu as a sheet (`backworkMenu`'s phone rows: Save or share, Details, and
 * Delete for an admin). The officer's tidying and bulk upload stay on the
 * web (plan 245's questions 2 and 3), so the drafts line says to finish
 * them there.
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
  const query = useDeferredValue(typed);
  const search = useBackworkSearch(library.rows, query);

  let body: ReactNode;
  if (library.failed) {
    body = (
      <View style={styles.inset}>
        <ErrorCard
          title={BACKWORK_WORDS.cantLoad}
          error={library.error}
          retrying={library.retrying}
          onRetry={library.retry}
        />
      </View>
    );
  } else if (!library.rows) {
    body = (
      <Skeleton label={BACKWORK_WORDS.loading}>
        <SkeletonRow lead="thing" size="large" />
        <SkeletonRow lead="thing" size="large" />
        <SkeletonRow lead="thing" size="large" />
      </Skeleton>
    );
  } else if (library.rows.length === 0) {
    body = (
      <View style={styles.empty}>
        <Text accessibilityRole="header" style={styles.title}>
          {BACKWORK_WORDS.noFiles}
        </Text>
        <Text style={styles.line}>
          {viewer.uploads
            ? BACKWORK_WORDS.noFilesUploader
            : BACKWORK_WORDS.noFilesMember}
        </Text>
      </View>
    );
  } else {
    body = (
      <>
        <View style={styles.field}>
          <View style={styles.fill}>
            <SearchField
              value={typed}
              onChange={setTyped}
              placeholder={BACKWORK_WORDS.searchAll(library.rows.length)}
            />
          </View>
          {search.filterRows.length > 0 ? (
            <FilterButton form="worded" count={search.filterCount}>
              <FilterRowsBody filters={search.filterRows} />
            </FilterButton>
          ) : null}
        </View>
        <View style={styles.inset}>
          <ActiveFilterChips filters={search.filterRows} />
        </View>
        <BackworkList
          search={search}
          total={library.rows.length}
          query={query}
          viewer={viewer}
          coursesReady={library.coursesReady}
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
      {drafts > 0 ? (
        <View style={styles.inset}>
          <Text style={styles.line}>
            {`${BACKWORK_WORDS.drafts(drafts)}. ${BACKWORK_WORDS.finishOnWeb}.`}
          </Text>
        </View>
      ) : null}
      {body}
    </>
  );
}

function BackworkList({
  search,
  total,
  query,
  viewer,
  coursesReady,
  hold,
  onClear,
}: {
  search: ReturnType<typeof useBackworkSearch>;
  total: number;
  query: string;
  viewer: BackworkViewer;
  coursesReady: boolean;
  hold: string | null;
  onClear: () => void;
}) {
  const menu = useBackworkMenu(viewer, coursesReady, hold);
  // Show all holds for the search and filters it was pressed on: a new one
  // starts at the top of its list again, and a refetch (after a delete, a
  // rename, a merge) keeps the list as long as it was.
  const searchKey = `${query}\u0000${search.filterRows.map((row) => row.value).join("\u0000")}`;
  const [allFor, setAllFor] = useKeptView<string | null>("backwork:all", null);
  const all = allFor === searchKey;
  const results = search.results;
  const lines = useMemo(() => results.map(backworkRowLines), [results]);
  if (results.length === 0) {
    return (
      <EmptyLine
        line={BACKWORK_WORDS.noMatch}
        action={
          <LinkButton label={BACKWORK_WORDS.clearAll} onPress={onClear} />
        }
      />
    );
  }
  const shown = all ? results.length : Math.min(results.length, BACKWORK_SHOWN);
  return (
    <View style={styles.section}>
      <SectionHeader
        title={BACKWORK_WORDS.count(results.length, total, search.narrowed)}
        count={
          query.trim()
            ? BACKWORK_WORDS.bestMatchFirst
            : BACKWORK_WORDS.newestTermFirst
        }
        action={
          results.length > shown ? (
            <LinkButton
              track="backwork-view: show more"
              label={BACKWORK_WORDS.showMore(results.length)}
              onPress={() => setAllFor(searchKey)}
            />
          ) : undefined
        }
      />
      <Group>
        {lines.slice(0, shown).map((line, index) => {
          const row = results[index]!.item;
          const meta = [line.meta, line.term].filter(Boolean).join(" · ");
          return (
            <Row
              key={row.resource.id}
              lead={
                <Face
                  name={null}
                  shape="thing"
                  size="medium"
                  symbol="document"
                />
              }
              title={line.title}
              meta={meta || undefined}
              label={
                line.redacted
                  ? `${line.title}, ${meta}, ${BACKWORK_WORDS.redacted}`
                  : undefined
              }
              onOpen={() => menu.share(row)}
              menu={menu.entries(row)}
              menuAs="sheet"
              more
            />
          );
        })}
      </Group>
      {menu.dialogs}
    </View>
  );
}

/**
 * The phone's Backwork menu: Save or share, Details, and Delete for an
 * admin, which asks first; a paid write is greyed while `hold` says why.
 */
function useBackworkMenu(
  viewer: BackworkViewer,
  coursesReady: boolean,
  hold: string | null,
) {
  const fetchResource = useFetchBackworkResource();
  const remove = useDeleteBackworkResource();
  const [details, setDetails] = useState<LibraryRow | null>(null);
  const [deleting, setDeleting] = useState<LibraryRow | null>(null);
  // One share sheet at a time, the latest tap winning (`useShareOneSheet`).
  const shareOne = useShareOneSheet(BACKWORK_WORDS.cantDownload);
  const share = (row: LibraryRow) =>
    shareOne(row.resource.id, () => fetchResource(row.resource.id));

  const entries = (row: LibraryRow): MenuEntry[] => {
    const list: MenuEntry[] = [];
    let group: number | null = null;
    for (const item of backworkMenu(row, viewer, {
      coursesReady,
      phone: true,
    })) {
      if (group !== null && item.group !== group) list.push("separator");
      group = item.group;
      list.push({
        label: item.label,
        track: "backwork-view: item label",
        icon: SYMBOLS[item.action] ?? "details",
        danger: item.destructive,
        disabled: Boolean(item.write && hold),
        onSelect: () => {
          if (item.action === "download") share(row);
          else if (item.action === "details") setDetails(row);
          else if (item.action === "delete") setDeleting(row);
        },
      });
    }
    return list;
  };

  const lines = details ? backworkDetails(details) : [];
  const dialogs = (
    <>
      <Sheet
        track="backwork-view: details title"
        open={details !== null}
        onClose={() => setDetails(null)}
        title={details?.title ?? BACKWORK_WORDS.details}
        height="fit"
      >
        <View style={styles.lines}>
          {lines.map((line) => (
            <View key={line.label} style={styles.detail}>
              <Text style={styles.detailLabel}>{line.label}</Text>
              <Text numberOfLines={1} style={styles.detailValue}>
                {line.value}
              </Text>
            </View>
          ))}
        </View>
      </Sheet>
      <Dialog
        track="backwork-view: delete file"
        open={deleting !== null}
        title={deleting ? BACKWORK_WORDS.deleteFile(deleting.title) : ""}
        line={BACKWORK_WORDS.deleteFileLine}
        onClose={() => setDeleting(null)}
        actions={
          <>
            <Button
              variant="quiet"
              size="base"
              label={BACKWORK_WORDS.cancel}
              onPress={() => setDeleting(null)}
            />
            <Button
              variant="danger"
              size="base"
              label={BACKWORK_WORDS.delete}
              pending={remove.isPending}
              unmet={hold}
              onPress={() => {
                if (!deleting || hold) return;
                remove.mutate(deleting.resource.id, {
                  onSuccess: () => {
                    toast({ line: BACKWORK_WORDS.deleted });
                    setDeleting(null);
                  },
                  onError: (error) =>
                    toast({
                      line: toastLine(
                        BACKWORK_WORDS.cantDelete,
                        errorCopy(error),
                      ),
                    }),
                });
              }}
            />
          </>
        }
      />
    </>
  );

  return { entries, share, dialogs };
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  fill: { flex: 1 },
  section: { gap: space[1] },
  empty: {
    alignItems: "center",
    gap: space[1.5],
    paddingTop: space[16],
    paddingHorizontal: size.screenInset,
  },
  title: { ...text("heading"), color: color.text, textAlign: "center" },
  line: { ...text("label"), color: color.textMuted },
  lines: { gap: space[3], paddingBottom: space[4] },
  detail: { flexDirection: "row", alignItems: "baseline", gap: space[5] },
  detailLabel: { ...text("body"), color: color.textMuted },
  detailValue: {
    ...text("body"),
    color: color.text,
    flex: 1,
    textAlign: "right",
  },
});
