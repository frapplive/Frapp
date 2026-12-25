import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import {
  RESOURCES_WORDS,
  placeAudience,
  resourceAudienceOpen,
  resourceFolderLine,
  type ResourcesData,
  type ResourcesPlace,
} from "@repo/hooks";
import { fileKind, type FileKind } from "@repo/hooks/document-library";
import { asRoute } from "@/lib/href";
import { color, space } from "@repo/theme/phone";
import { Face } from "../ui/face";
import type { MenuEntry } from "../ui/menu";
import { Row } from "../ui/row";
import { Symbol, type SymbolName } from "../ui/symbol";
import { resourcesPath } from "../shell/places";

/** Each kind of file's symbol, wherever a file is listed. */
export const FILE_KIND_SYMBOLS: Record<FileKind, SymbolName> = {
  minutes: "minutes",
  pdf: "document",
  word: "document",
  slides: "slides",
  spreadsheet: "sheet",
  image: "photo",
  other: "document",
};

/** A file's lead: its kind's symbol on a tile (R4Phones). */
export function FileLead({
  doc,
  kind,
}: {
  doc: {
    content_type?: string | null;
    storage_path?: string | null;
    meeting_id?: string | null;
  };
  kind?: FileKind;
}) {
  return (
    <Face
      name={null}
      shape="thing"
      size="medium"
      symbol={FILE_KIND_SYMBOLS[kind ?? fileKind(doc)]}
    />
  );
}

/** A folder's lead (R4Phones). */
function FolderLead() {
  return <Face name={null} shape="thing" size="medium" symbol="folder" />;
}

/** The arrow at the edge of a row that steps into a folder. */
export function RowArrow() {
  return <Symbol name="open" size="small" tint={color.textMuted} />;
}

/**
 * Who a folder (or a set of minutes) is for, as a mark (#7891): the lock on
 * a limited list, the open mark on one open to the whole chapter, which
 * folders start without since #7889. The words beside it say who.
 */
export function AudienceMark({ open }: { open: boolean }) {
  return (
    <Symbol
      name={open ? "everyone" : "lock"}
      size="small"
      tint={color.textMuted}
    />
  );
}

/** Steps into a place: pushed, so the phone's Back steps out (R4Phones). */
export function openPlace(key: string | null) {
  router.push(asRoute(resourcesPath(key)));
}

/**
 * A folder's row (R4Phones): web's `ResourceFolderRow`. What it holds, and
 * at the first level who sees it; a long press opens its menu as a sheet
 * headed by the row.
 */
export function ResourceFolderRow({
  place,
  audience,
  showAudience = true,
  entries,
}: {
  place: ResourcesPlace;
  audience: ResourcesData["audience"];
  showAudience?: boolean;
  entries: readonly MenuEntry[];
}) {
  // At the first level the row says who sees it, and marks it: the lock,
  // or the open mark on a folder open to everyone (#7891).
  const marked = showAudience && place.folder;
  return (
    <Row
      lead={<FolderLead />}
      title={place.label}
      meta={resourceFolderLine(
        place.facts,
        showAudience ? placeAudience(place, audience) : null,
      )}
      trailing={
        marked ? (
          <View style={styles.trailing}>
            <AudienceMark
              open={resourceAudienceOpen(place.folder?.who_can_see)}
            />
            <RowArrow />
          </View>
        ) : (
          <RowArrow />
        )
      }
      onOpen={() => openPlace(place.key)}
      menu={entries}
      menuAs="sheet"
      more
    />
  );
}

/** A file's row: a tap opens it, a long press its menu as a sheet. */
export function ResourceFileRow({
  doc,
  kind,
  meta,
  entries,
  onOpen,
}: {
  doc: { id: string; title: string; drive_file_id?: string | null } & Parameters<
    typeof FileLead
  >[0]["doc"];
  kind?: FileKind;
  meta: string;
  entries: readonly MenuEntry[];
  onOpen: () => void;
}) {
  return (
    <Row
      lead={<FileLead doc={doc} kind={kind} />}
      title={doc.title}
      meta={meta}
      label={
        doc.drive_file_id
          ? `${doc.title}, ${meta}, ${RESOURCES_WORDS.fromDriveMark}`
          : undefined
      }
      onOpen={onOpen}
      menu={entries}
      menuAs="sheet"
      more
    />
  );
}

const styles = StyleSheet.create({
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
