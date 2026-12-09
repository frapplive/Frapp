import { Fragment, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  RESOURCES_WORDS,
  fileMenu,
  menuFolderOf,
  placeAudience,
  documentChangedAt,
  resourceFileRowMeta,
  resourceFolderLine,
  resourcePath,
  useNowDate,
  type ResourceDocumentRow,
  type ResourcesData,
  type ResourcesIndex,
  type ResourcesPlace,
} from "@repo/hooks";
import { fileKind } from "@repo/hooks/document-library";
import { asRoute } from "@/lib/href";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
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
 * The head of a folder on the phone (R4Phones, R4Phones2): web's
 * `ResourcesPlaceHead`. The folder's name is the screen's title; under it
 * the path, then who sees it and what it holds. It stays while a search in
 * the folder is showing.
 */
export function ResourcesPlaceHead({
  place,
  data,
}: {
  place: ResourcesPlace;
  data: ResourcesData;
}) {
  const audience = placeAudience(place, data.audience);
  return (
    <View style={styles.head}>
      <PlacePath place={place} />
      <Text style={styles.facts}>
        {resourceFolderLine(place.facts, audience)}
      </Text>
    </View>
  );
}

/** The files in a place this member may Move: web's `movableFiles`. */
export function movableFiles(
  index: ResourcesIndex,
  place: ResourcesPlace,
  data: ResourcesData,
): ResourceDocumentRow[] {
  return place.files.filter((doc) =>
    fileMenu(doc, {
      folder: menuFolderOf(index, doc),
      folders: data.folderRows,
      viewer: data.viewer,
      platform: "phone",
    }).some((row) => row.action === "move"),
  );
}

/**
 * What a folder holds: web's `ResourcesPlaceList`, folders then files. In
 * select mode (from the header's More, 3C6, #7298) each movable file takes
 * a tick, and Move moves the ticked ones.
 */
export function ResourcesPlaceList({
  place,
  data,
  menu,
  selecting = false,
  onDoneSelecting,
}: {
  place: ResourcesPlace;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  selecting?: boolean;
  onDoneSelecting?: () => void;
}) {
  const now = useNowDate();
  const index = data.index!;
  if (selecting) {
    return (
      <SelectedFiles
        files={movableFiles(index, place, data)}
        menu={menu}
        onDone={() => onDoneSelecting?.()}
      />
    );
  }
  return (
    <Group>
      {place.folders.length === 0 && place.files.length === 0 ? (
        <EmptyLine line={RESOURCES_WORDS.emptyFolder} />
      ) : null}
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
  );
}

function SelectedFiles({
  files,
  menu,
  onDone,
}: {
  files: readonly ResourceDocumentRow[];
  menu: ReturnType<typeof useResourceMenu>;
  onDone: () => void;
}) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const chosen = files.filter((doc) => picked.has(doc.id));
  return (
    <View style={styles.selecting}>
      <View style={styles.bar}>
        <Text style={styles.count}>{RESOURCES_WORDS.selected(chosen.length)}</Text>
        <LinkButton label={RESOURCES_WORDS.doneSelecting} onPress={onDone} />
        <Button
          variant="main"
          size="base"
          label={RESOURCES_WORDS.moveMany(chosen.length)}
          unmet={chosen.length > 0 ? null : RESOURCES_WORDS.select}
          onPress={() => menu.moveFiles(chosen, onDone)}
        />
      </View>
      <View style={styles.ticks}>
        {files.map((doc) => (
          <Checkbox
            key={doc.id}
            checked={picked.has(doc.id)}
            onCheckedChange={(on) =>
              setPicked((current) => {
                const next = new Set(current);
                if (on) next.add(doc.id);
                else next.delete(doc.id);
                return next;
              })
            }
          >
            {doc.title}
          </Checkbox>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  selecting: { gap: space[3] },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.screenInset,
  },
  count: { ...text("label"), color: color.text, flex: 1 },
  ticks: { paddingHorizontal: size.screenInset, gap: space[3] },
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
