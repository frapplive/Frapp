import { Fragment, useMemo, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  RESOURCES_WORDS,
  RESOURCE_AUDIENCE_LIMITED,
  documentChangedAt,
  resourceFileRowMeta,
  resourceFolderLine,
  resourcePath,
  useNow,
  type ResourcesData,
  type ResourcesPlace,
} from "@repo/hooks";
import { fileKind } from "@repo/hooks/document-library";
import { asRoute } from "@/lib/href";
import { color, size, space, text } from "../theme";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { resourcesPath } from "../shell/places";
import type { useResourceMenu } from "./resource-menu";
import { ResourceFileRow, ResourceFolderRow } from "./resource-rows";

/**
 * The path under a place's title (R4Phones, "Four folders down"): each step
 * can be pressed, and goes back to that place in the stack, as the phone's
 * Back would, rather than stacking it again.
 */
function PlacePath({ place }: { place: ResourcesPlace }) {
  // The place itself is the title; the path is what is above it.
  const steps = resourcePath(place).slice(0, -1);
  const step = (label: string, key: string | null) => (
    <LinkButton
      label={label}
      onPress={() => router.dismissTo(asRoute(resourcesPath(key)))}
    />
  );
  return (
    <View style={styles.path} accessibilityRole="toolbar">
      {step(RESOURCES_WORDS.documents, null)}
      {steps.map((at) => (
        <Fragment key={at.key}>
          <Text style={styles.slash} importantForAccessibility="no">
            /
          </Text>
          {step(at.label, at.key)}
        </Fragment>
      ))}
    </View>
  );
}

/**
 * Inside a folder on the phone (R4Phones, R4Phones2): web's
 * `resources/resources-place.tsx`. The folder's name is the title (the
 * screen's header); under it the path, then who sees it and what it holds,
 * the field that searches in it, then its folders and its files.
 */
export function ResourcesPlaceView({
  place,
  data,
  menu,
  field,
}: {
  place: ResourcesPlace;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  field: ReactNode;
}) {
  const nowMs = useNow();
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const index = data.index!;
  const audience = place.folder
    ? data.audience(place.folder.who_can_see)
    : place.facts.limited
      ? RESOURCE_AUDIENCE_LIMITED
      : null;
  const empty = place.folders.length === 0 && place.files.length === 0;

  return (
    <>
      <View style={styles.head}>
        <PlacePath place={place} />
        <Text style={styles.facts}>
          {resourceFolderLine(place.facts, audience)}
        </Text>
      </View>
      {field}
      <Group>
        {empty ? <EmptyLine line={RESOURCES_WORDS.emptyFolder} /> : null}
        {place.folders.map((inside) => (
          <ResourceFolderRow
            key={inside.key}
            place={inside}
            audience={data.audience}
            showAudience={false}
            entries={menu.folderEntries(inside)}
          />
        ))}
        {place.files.map((doc) => (
          <ResourceFileRow
            key={doc.id}
            doc={doc}
            meta={resourceFileRowMeta(fileKind(doc), documentChangedAt(doc), now)}
            entries={menu.fileEntries(index, doc)}
            onOpen={() => menu.openFile(doc)}
          />
        ))}
      </Group>
    </>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: size.screenInset, gap: space[1] },
  path: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space[1.5],
  },
  slash: { ...text("label"), color: color.textFaint },
  facts: { ...text("meta"), color: color.textMuted },
});
