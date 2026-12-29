import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  BACKWORK_WORDS,
  backworkDetails,
  backworkMenu,
  useDeleteBackworkResource,
  useFetchBackworkResource,
  type BackworkFileRow,
  type BackworkMenuAction,
  type BackworkViewer,
  type LibraryRow,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { KindTile } from "./resource-rows";
import { useShareOneSheet } from "./share-one-sheet";

/** Each menu row's symbol, as Resources' files have them. */
const SYMBOLS: Partial<Record<BackworkMenuAction, SymbolName>> = {
  download: "share",
  details: "details",
  delete: "delete",
};

export type BackworkMenu = ReturnType<typeof useBackworkMenu>;

/**
 * Backwork's files: a tap hands one to the share sheet, saved or sent on,
 * never shown as a page (`spec/behavior/backwork.md` § Storage), and a hold
 * is its menu.
 */
export function BackworkRows({
  rows,
  menu,
}: {
  rows: readonly BackworkFileRow[];
  menu: BackworkMenu;
}) {
  return (
    <Group>
      {rows.map(({ row, title, meta, says, color: tint, redacted }) => (
        <Row
          key={row.resource.id}
          track="Backwork file"
          wrap
          lead={<KindTile says={says} color={tint} />}
          title={title}
          meta={meta || undefined}
          label={[title, meta, redacted && BACKWORK_WORDS.redacted]
            .filter(Boolean)
            .join(", ")}
          trailing={
            redacted ? (
              <Symbol name="hide" size="small" tint={color.textMuted} />
            ) : undefined
          }
          onOpen={() => menu.share(row)}
          menu={menu.entries(row)}
          more
        />
      ))}
    </Group>
  );
}

/**
 * The phone's Backwork menu: Save or share, Details, and Delete for an
 * admin, which asks first; a paid write is greyed while `hold` says why.
 */
export function useBackworkMenu(
  viewer: BackworkViewer,
  coursesReady: boolean,
  /** Why a paid write can't be made right now, or null. */
  hold: string | null,
) {
  const fetchResource = useFetchBackworkResource();
  const remove = useDeleteBackworkResource();
  const [details, setDetails] = useState<LibraryRow | null>(null);
  const [deleting, setDeleting] = useState<LibraryRow | null>(null);
  // One share sheet at a time, the latest tap winning (`useShareOneSheet`).
  const shareOne = useShareOneSheet(BACKWORK_WORDS.cantDownload, "backwork");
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
              label={BACKWORK_WORDS.cancel}
              onPress={() => setDeleting(null)}
            />
            <Button
              variant="danger"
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
                    errorToast({
                      line: failureLine(error, BACKWORK_WORDS.cantDelete),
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
