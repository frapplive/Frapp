import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useFileFacts } from "@repo/hooks/file-facts";
import {
  RESOURCES_WORDS,
  type ResourceDocumentRow,
  type ResourcesIndex,
} from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { eventPath } from "../shell/places";
import { color, size, space, text } from "@repo/theme/phone";
import { Chip } from "@repo/ui/phone/chip";
import { Face } from "@repo/ui/phone/face";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Skeleton, SkeletonLine } from "@repo/ui/phone/skeleton";

/**
 * What a file says about itself, web's `resources/file-facts.tsx`: its event
 * or folder, who added it and when, then who can see it, a chip for each
 * role and person. In Details.
 */
export function FileFacts({
  doc,
  index,
  onLeave,
}: {
  doc: ResourceDocumentRow;
  index: ResourcesIndex;
  /** The event was pressed: the panel closes as its screen opens. */
  onLeave: () => void;
}) {
  const router = useRouter();
  const { facts, readers } = useFileFacts(doc, index);
  return (
    <View style={styles.facts}>
      {facts.map((fact) => {
        const { eventId } = fact;
        return (
          <View key={fact.label} style={styles.fact}>
            <Text style={styles.label}>{fact.label}</Text>
            {eventId ? (
              <View style={styles.link}>
                <LinkButton
                  label={fact.value}
                  track="File facts: event"
                  onPress={() => {
                    onLeave();
                    router.push(asRoute(eventPath(eventId)));
                  }}
                />
              </View>
            ) : (
              <Text numberOfLines={1} style={styles.value}>
                {fact.value}
              </Text>
            )}
          </View>
        );
      })}
      <View style={styles.rule} />
      <Text style={styles.label}>{RESOURCES_WORDS.detailsWho}</Text>
      {readers ? (
        <View
          accessibilityRole="list"
          accessibilityLabel={RESOURCES_WORDS.detailsWho}
          style={styles.readers}
        >
          {readers.map((reader) => (
            <Chip
              key={reader.key}
              label={reader.name}
              lead={
                reader.look ? (
                  <Face
                    name={reader.name}
                    src={reader.look.src}
                    tint={reader.look.tint}
                    size="small"
                  />
                ) : undefined
              }
            />
          ))}
        </View>
      ) : (
        <Skeleton label={RESOURCES_WORDS.loadingDetails}>
          <View style={styles.waiting}>
            <SkeletonLine />
          </View>
        </Skeleton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  facts: { gap: space[3] },
  fact: { flexDirection: "row", alignItems: "center", gap: space[5] },
  label: { ...text("label"), color: color.textMuted },
  value: { ...text("label"), color: color.text, flex: 1, textAlign: "right" },
  link: { flex: 1, alignItems: "flex-end" },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.lineStrong },
  readers: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  // A chip's own height, so the names land without moving the panel.
  waiting: { height: size.chip, justifyContent: "center" },
});
