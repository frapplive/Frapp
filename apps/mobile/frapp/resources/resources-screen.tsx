import { useDeferredValue, useState } from "react";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  RESOURCES_WORDS,
  isResourcesDayOne,
  placeFromParam,
  useNowDate,
  useResourceSearchLibrary,
  useResourcesData,
} from "@repo/hooks";
import { SHELL_PLACE_NAMES } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { resourceUploadPath } from "../shell/places";
import { Button } from "../ui/button";
import type { MenuEntry } from "../ui/menu";
import { DriveStatusButton } from "./drive-status";
import { size, space } from "../theme";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { ViewSwitch } from "../ui/segments";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { useResourceMenu } from "./resource-menu";
import { openPlace } from "./resource-rows";
import { ResourcesEmpty } from "./resources-empty";
import {
  ResourcesPlaceHead,
  ResourcesPlaceList,
  movableFiles,
} from "./resources-place";
import { ResourcesSearch, ResourcesSearchField } from "./resources-search";
import { ResourcesTopView } from "./resources-top";

type ResourcesView = "documents" | "backwork";

const VIEWS = [
  { value: "documents", label: RESOURCES_WORDS.documents },
  { value: "backwork", label: RESOURCES_WORDS.backwork },
] as const satisfies readonly { value: ResourcesView; label: string }[];

/**
 * Resources on the phone (3C3, #7295; boards R4Phones, R4Phones2,
 * R4Phones3): web's `resources/resources-page.tsx`, pushed from the
 * chapter's page. At the top, Documents and Backwork under the title, then
 * the field, Pinned, Changed lately and the folders. A place is its own
 * screen, pushed over the one it was opened from (`?folder=<key>`), with
 * the folder's name as the title and the path under it, so Back steps out.
 * What each part lists is worked out once for both apps
 * (`@repo/hooks/resources-view`).
 */
export function ResourcesScreen({ folder }: { folder: string | null }) {
  const data = useResourcesData();
  const library = useResourceSearchLibrary(data.index);
  const now = useNowDate();
  const [view, setView] = useState<ResourcesView>("documents");
  const [typed, setTyped] = useState("");
  const query = useDeferredValue(typed);
  const place = data.index ? placeFromParam(data.index, folder) : undefined;
  const menu = useResourceMenu(data, place?.key ?? null);
  // Select mode in this place, for a Move of several files (3C6, #7298).
  const [selecting, setSelecting] = useState(false);
  const mayUpload = data.viewer.uploads || data.viewer.manages;

  let body;
  if (view === "backwork") {
    body = <EmptyLine line={RESOURCES_WORDS.backworkSoon} />;
  } else if (data.failed) {
    body = (
      <View style={styles.inset}>
        <ErrorCard
          title={RESOURCES_WORDS.cantLoad}
          error={data.error}
          retrying={data.retrying}
          onRetry={data.retry}
        />
      </View>
    );
  } else if (!data.index) {
    body = (
      <Skeleton label={RESOURCES_WORDS.loading}>
        <SkeletonRow lead="thing" size="large" />
        <SkeletonRow lead="thing" size="large" />
        <SkeletonRow lead="thing" size="large" />
      </Skeleton>
    );
  } else if (place === null) {
    body = (
      <EmptyLine
        line={RESOURCES_WORDS.noSuchFolder}
        action={
          <LinkButton
            label={RESOURCES_WORDS.backToDocuments}
            onPress={() => openPlace(null)}
          />
        }
      />
    );
  } else if (place === undefined && isResourcesDayOne(data.index)) {
    body = <ResourcesEmpty viewer={data.viewer} menu={menu} />;
  } else {
    const list = query.trim() ? (
      <ResourcesSearch
        index={data.index}
        library={library}
        place={place ?? null}
        query={query}
        menu={menu}
        now={now}
      />
    ) : place ? (
      <ResourcesPlaceList
        place={place}
        data={data}
        menu={menu}
        selecting={selecting}
        onDoneSelecting={() => setSelecting(false)}
      />
    ) : (
      <ResourcesTopView index={data.index} data={data} menu={menu} />
    );
    // The field keeps its place in the tree whatever shows under it, so
    // typing the first letter never takes the focus away from it.
    body = (
      <>
        {place ? <ResourcesPlaceHead place={place} data={data} /> : null}
        <ResourcesSearchField
          index={data.index}
          place={place ?? null}
          value={typed}
          onChange={setTyped}
        />
        {list}
      </>
    );
  }

  const title = place ? place.label : SHELL_PLACE_NAMES.resources;
  // The place's own menu, and Select where more than one file can move; at
  // the top, New folder for whoever may make one there.
  let more: MenuEntry[] | undefined;
  if (place) {
    more = [...menu.folderEntries(place)];
    if (data.index && movableFiles(data.index, place, data).length > 1) {
      more.push("separator", {
        label: RESOURCES_WORDS.select,
        icon: "checkIn",
        onSelect: () => setSelecting(true),
      });
    }
  } else if (data.viewer.manages && view === "documents") {
    more = [
      {
        label: RESOURCES_WORDS.newFolder,
        icon: "newFolder",
        onSelect: () => menu.newFolder(null),
      },
    ];
  }
  return (
    <Screen
      header={
        <Header
          lead="back"
          title={title}
          more={more}
          status={<DriveStatusButton enabled={data.viewer.manages} />}
          action={
            mayUpload && view === "documents" ? (
              <Button
                variant="main"
                size="base"
                label={RESOURCES_WORDS.upload}
                onPress={() =>
                  router.push(asRoute(resourceUploadPath(place?.folder?.name ?? null)))
                }
              />
            ) : undefined
          }
          views={
            place ? undefined : (
              <ViewSwitch
                label={RESOURCES_WORDS.views}
                views={VIEWS}
                value={view}
                onChange={setView}
              />
            )
          }
        />
      }
    >
      <View style={styles.body}>{body}</View>
      {menu.dialogs}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4], paddingTop: space[3] },
  inset: { paddingHorizontal: size.screenInset },
});
