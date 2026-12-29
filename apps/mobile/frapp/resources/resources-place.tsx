import { Fragment, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  RESOURCES_WORDS,
  isMinutesPlace,
  movableFiles,
  placeAudience,
  minutesPlaceName,
  resourceAudienceOpen,
  resourceFolderLine,
  mayUploadHere,
  resourcePath,
  type ResourceDocumentRow,
  type PlaceFiles,
  type ResourcesData,
  type ResourcesPlace,
} from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Checkbox } from "@repo/ui/phone/checkbox";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Group } from "@repo/ui/phone/group";
import { useHoldContent } from "@repo/ui/phone/hold-content";
import { LinkButton } from "@repo/ui/phone/link-button";
import { resourceUploadPath, resourcesPath } from "../shell/places";
import type { useResourceMenu } from "./resource-menu";
import {
  AudienceMark,
  ResourceFileRow,
  ResourceFolderRow,
} from "./resource-rows";
import { fileBars, ResourcesFileBars } from "./resources-bars";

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
      track="resources-place: label"
      label={label}
      onPress={() => router.dismissTo(asRoute(resourcesPath(key)))}
    />
  );
  return (
    <View style={styles.path} accessibilityRole="toolbar">
      {step(RESOURCES_WORDS.resources, null)}
      {steps.map((at) => (
        <Fragment key={at.key}>
          <Text style={styles.slash} importantForAccessibility="no">
            /
          </Text>
          {step(minutesPlaceName(at), at.key)}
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
  const open = !place.folder || resourceAudienceOpen(place.folder.who_can_see);
  // All the meetings are a page of Resources, not a folder in it: only who
  // they are for is said, where that isn't everyone.
  const all = isMinutesPlace(place) && resourcePath(place).length === 1;
  if (all && open) return null;
  return (
    <View style={styles.head}>
      {all ? null : <PlacePath place={place} />}
      <View style={styles.factsLine}>
        {/* The lock, or the open mark on a folder open to everyone (#7891). */}
        {place.folder ? <AudienceMark open={open} /> : null}
        <Text style={styles.facts}>
          {all ? audience : resourceFolderLine(place.facts, audience)}
        </Text>
      </View>
    </View>
  );
}

/**
 * What a folder holds: web's `ResourcesPlaceList`, folders then files. In
 * select mode (from the header's More, 3C6, #7298) each movable file takes
 * a tick, and Move moves the ticked ones.
 */
export function ResourcesPlaceList({
  place,
  files,
  data,
  menu,
  selecting = false,
  onDoneSelecting,
}: {
  place: ResourcesPlace;
  /** What is still to come of its files, and whether they didn't load. */
  files: Pick<PlaceFiles, "waiting" | "failed">;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  selecting?: boolean;
  onDoneSelecting?: () => void;
}) {
  const index = data.index!;
  const { waiting, failed } = files;
  // A folder's content is not there while bars stand in for its files.
  useHoldContent(waiting > 0);
  if (selecting && place.whole) {
    return (
      <SelectedFiles
        files={movableFiles(place, data)}
        menu={menu}
        onDone={() => onDoneSelecting?.()}
      />
    );
  }
  const inside = place.folders.map((folder) => (
    <ResourceFolderRow
      key={folder.key}
      place={folder}
      audience={data.audience}
      showAudience={false}
      entries={menu.folderEntries(folder)}
    />
  ));
  if (failed) {
    return (
      <>
        {inside.length > 0 ? <Group>{inside}</Group> : null}
        <ErrorCard
          title={RESOURCES_WORDS.cantLoadFiles}
          error={failed.error}
          retrying={failed.retrying}
          onRetry={failed.retry}
        />
      </>
    );
  }
  if (waiting > 0) {
    return inside.length > 0 ? (
      <Group>
        {inside}
        {fileBars(waiting)}
      </Group>
    ) : (
      <ResourcesFileBars count={waiting} />
    );
  }
  if (inside.length === 0 && place.files.length === 0) {
    return (
      <EmptyPlace
        place="folder"
        onAdd={
          mayUploadHere(place, data.viewer)
            ? () =>
                router.push(
                  asRoute(resourceUploadPath(place.folder?.name ?? null)),
                )
            : undefined
        }
      />
    );
  }
  return (
    <Group>
      {inside}
      {place.files.map((doc) => (
        <ResourceFileRow
          key={doc.id}
          doc={doc}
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
        <Text style={styles.count}>
          {RESOURCES_WORDS.selected(chosen.length)}
        </Text>
        <LinkButton label={RESOURCES_WORDS.doneSelecting} onPress={onDone} />
        <Button
          track="resources-place: move many"
          variant="main"
          label={RESOURCES_WORDS.moveMany(chosen.length)}
          unmet={chosen.length > 0 ? null : RESOURCES_WORDS.select}
          onPress={() => menu.moveFiles(chosen, onDone)}
        />
      </View>
      <View style={styles.ticks}>
        {files.map((doc) => (
          <Checkbox
            track="resources-place: doc title"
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
  factsLine: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  facts: { flexShrink: 1, ...text("meta"), color: color.textMuted },
});
