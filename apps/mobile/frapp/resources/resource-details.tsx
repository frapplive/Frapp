import { StyleSheet, Text, View } from "react-native";
import {
  RESOURCES_WORDS,
  resourceDetails,
  useNow,
  type ResourceDocumentRow,
  type ResourcesData,
  type ResourcesIndex,
} from "@repo/hooks";
import { color, space, text } from "../theme";
import { Sheet } from "../ui/sheet";

/**
 * A file's Details (R4Menus' row; no board draws it): web's
 * `resources/resource-details.tsx` as a short sheet, its facts one to a
 * line, as Google Drive's and Dropbox's phone apps list them.
 */
export function ResourceDetails({
  doc,
  index,
  audience,
  onClose,
}: {
  doc: ResourceDocumentRow | null;
  index: ResourcesIndex | null;
  audience: ResourcesData["audience"];
  onClose: () => void;
}) {
  const now = new Date(useNow());
  const lines =
    doc && index ? resourceDetails(doc, index, { now, audience }) : [];
  return (
    <Sheet
      track="resource-details: doc title"
      open={doc !== null}
      onClose={onClose}
      title={doc?.title ?? RESOURCES_WORDS.details}
      height="fit"
    >
      <View style={styles.lines}>
        {lines.map((line) => (
          <View key={line.label} style={styles.line}>
            <Text style={styles.label}>{line.label}</Text>
            <Text numberOfLines={1} style={styles.value}>
              {line.value}
            </Text>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lines: { gap: space[3], paddingBottom: space[4] },
  line: { flexDirection: "row", alignItems: "baseline", gap: space[5] },
  label: { ...text("body"), color: color.textMuted },
  value: { ...text("body"), color: color.text, flex: 1, textAlign: "right" },
});
