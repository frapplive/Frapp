import { useDeferredValue, useState } from "react";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  RESOURCES_WORDS,
  backworkViewer,
  isMinutesPlace,
  isResourcesDayOne,
  mayUploadDocuments,
  movableFiles,
  placeFromAddress,
  resourcesViews,
  useMinutesList,
  useNowDate,
  useResourceSearchLibrary,
  useResourcesData,
  type MinutesListFilter,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import {
  RESOURCES_HEADER_LABELS,
  minutesFilterRows,
  resourcesHeaderActions,
  resourcesHeaderEntries,
  resourcesHeaderShape,
  resourcesViewOptions,
  type ResourcesHeaderAction,
  type ResourcesView,
} from "@repo/hooks/resources-page-model";
import { SHELL_PLACE_NAMES } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { resourceUploadPath } from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { ActiveFilterChips, FilterRowsBody } from "../ui/active-filter-chips";
import { Button, IconButton } from "../ui/button";
import { FilterButton } from "../ui/filter-button";
import type { MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { BackworkView } from "./backwork-view";
import { DriveStatusButton } from "./drive-status";
import { size, space } from "@repo/theme/phone";
import { ResourcesBars } from "./resources-bars";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { ViewSwitch } from "../ui/segments";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { useResourceMenu } from "./resource-menu";
import { openPlace } from "./resource-rows";
import { ResourcesEmpty } from "./resources-empty";
import { ResourcesMinutes } from "./resources-minutes";
import { ResourcesPlaceHead, ResourcesPlaceList } from "./resources-place";
import { ResourcesSearch, ResourcesSearchField } from "./resources-search";
import { ResourcesTopView } from "./resources-top";

/** Each header action's symbol: web's `resources-page.tsx`. */
const HEADER_SYMBOLS: Record<ResourcesHeaderAction, SymbolName> = {
  "new-folder": "newFolder",
  "new-minutes": "minutes",
  "clean-up": "tool",
};

/**
 * Resources on the phone (3C3, #7295; boards R4Phones, R4Phones2,
 * R4Phones3): web's `resources/resources-page.tsx`, pushed from the
 * chapter's page. At the top, Documents and Backwork under the title, then
 * the field, Pinned, Changed lately and the folders. A place is its own
 * screen, pushed over the one it was opened from (`?folder=<key>`), with
 * the folder's name as the title and the path under it, so Back steps out.
 * What each part lists is worked out once for both apps
 * (`@repo/hooks/resources-view`). Backwork is the second view, for whoever
 * may browse it (`resourcesViews`; 3C12, #7304, `backwork-view.tsx`).
 *
 * The Minutes folder and a series folder in it are one dated list, as on
 * web (3C10 + 3B10, #7302 and #7284; R7Find, `resources-minutes.tsx`), with
 * its All | Chapter | Exec | Committees in the header's Filter. Today's
 * Minutes view (`type=minutes`, a hand-off from today's `documents` or
 * `minutes` route; 3C13, #7305) stands in the Minutes folder
 * (`placeFromAddress`), every series in its one list.
 */

export function ResourcesScreen({
  folder,
  type = null,
  opensOn,
}: {
  folder: string | null;
  type?: string | null;
  /** The view a link asked for; with none, the one it was left on (#8644). */
  opensOn?: ResourcesView;
}) {
  const { access } = useShellAccess();
  const views = resourcesViews(access);
  const backwork = backworkViewer(access.permissions);
  const { hold, chatOnly } = usePaidWriteHold();
  const data = useResourcesData({ enabled: views.includes("documents") });
  const library = useResourceSearchLibrary(data.index);
  const now = useNowDate();
  // How each is left is how it is found again (#8644): the view, and in each
  // place what was typed and which minutes show.
  const [picked, setView] = useKeptView<ResourcesView | null>(
    "resources:view",
    null,
    folder !== null || type !== null ? "documents" : opensOn,
  );
  // The view picked, while this member still has it; else their first.
  const view: ResourcesView =
    picked && views.includes(picked) ? picked : views[0]!;
  const placeAddress = `${folder ?? ""}\u0000${type ?? ""}`;
  const [typed, setTyped] = useKeptView(`resources:${placeAddress}:search`, "");
  const query = useDeferredValue(typed);
  const place = data.index
    ? placeFromAddress(data.index, folder, type)
    : undefined;
  // A folder's own page before its library is read: still not the top, so it
  // offers no Backwork that its page couldn't be left from once it opens.
  const placeUnread = !data.index && (folder !== null || type !== null);
  const menu = useResourceMenu(data, place?.key ?? null);
  // Select mode in this place, for a Move of several files (3C6, #7298).
  const [selecting, setSelecting] = useState(false);
  // The Minutes folder's dated list (R7Find), null anywhere else.
  const [minutesFilter, setMinutesFilter] = useKeptView<MinutesListFilter>(
    `resources:${placeAddress}:minutes`,
    "all",
  );
  const {
    list: minutesList,
    reads: minutesReads,
    reread: rereadMinutes,
  } = useMinutesList({
    place: place ?? null,
    filter: minutesFilter,
    query,
    now,
  });
  const minutesFilters = minutesFilterRows(
    minutesList,
    minutesFilter,
    setMinutesFilter,
  );
  const mayUpload = mayUploadDocuments(data.viewer);

  let body;
  if (view === "backwork") {
    body = <BackworkView viewer={backwork} hold={hold} />;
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
    body = <ResourcesBars />;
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
    body = <ResourcesEmpty viewer={data.viewer} />;
  } else {
    const list =
      minutesList && place && isMinutesPlace(place) && !selecting ? (
        <>
          {minutesFilter !== "all" ? (
            <View style={styles.inset}>
              <ActiveFilterChips filters={minutesFilters} />
            </View>
          ) : null}
          <ResourcesMinutes
            list={minutesList}
            index={data.index}
            data={data}
            menu={menu}
            filtered={minutesFilter !== "all" || query.trim() !== ""}
            reads={minutesReads}
            reread={rereadMinutes}
            onClearFilter={() => {
              setMinutesFilter("all");
              setTyped("");
            }}
          />
        </>
      ) : query.trim() ? (
        <ResourcesSearch
          index={data.index}
          library={library}
          place={place ?? null}
          query={query}
          menu={menu}
          now={now}
          onClear={() => setTyped("")}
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
  // Beside Upload, as web's (#7900): New folder at the top for whoever
  // manages documents, as its own symbol button; never a menu of one. The
  // phone has no form to start minutes yet (New's minutes tile is a
  // placeholder) and no Backwork clean-up, so neither is offered here.
  const headerActions = resourcesHeaderActions({
    view,
    manages: data.viewer.manages && !chatOnly,
    atTop: !place,
    inMinutes: !!place && isMinutesPlace(place),
    mayStartMinutes: false,
    backworkAdmin: false,
  });
  const headerShape = resourcesHeaderShape(headerActions);
  const runHeader = (action: ResourcesHeaderAction) => {
    if (action === "new-folder") menu.newFolder(null);
  };
  const only = headerShape === "button" ? headerActions[0] : undefined;
  // The place's own menu, and Select where more than one file can move; at
  // the top, the header's actions when there are two.
  let more: MenuEntry[] | undefined;
  if (place) {
    more = [...menu.folderEntries(place)];
    if (movableFiles(place, data).length > 1) {
      more.push("separator", {
        label: RESOURCES_WORDS.select,
        icon: "checkIn",
        onSelect: () => setSelecting(true),
      });
    }
  } else if (headerShape === "menu") {
    more = resourcesHeaderEntries(headerActions, (action, label) => ({
      label,
      track: "resources-screen: label",
      icon: HEADER_SYMBOLS[action],
      onSelect: () => runHeader(action),
    }));
  }
  return (
    <Screen
      refreshable
      keep={view === "backwork" ? "backwork" : `resources:${placeAddress}`}
      header={
        <Header
          lead="back"
          title={title}
          titleBelow
          more={more}
          filter={
            view === "documents" && minutesList && minutesList.total > 0 ? (
              <FilterButton count={minutesFilter === "all" ? 0 : 1}>
                <FilterRowsBody filters={minutesFilters} />
              </FilterButton>
            ) : undefined
          }
          status={
            view === "documents" ? (
              <>
                {only ? (
                  <IconButton
                    surface="glass"
                    symbol={HEADER_SYMBOLS[only]}
                    label={RESOURCES_HEADER_LABELS[only]}
                    onPress={() => runHeader(only)}
                  />
                ) : null}
                <DriveStatusButton enabled={data.viewer.manages} />
              </>
            ) : undefined
          }
          action={
            mayUpload && view === "documents" ? (
              <Button
                variant="main"
                label={RESOURCES_WORDS.upload}
                onPress={() =>
                  router.push(
                    asRoute(resourceUploadPath(place?.folder?.name ?? null)),
                  )
                }
              />
            ) : undefined
          }
          views={
            place || placeUnread || views.length < 2 ? undefined : (
              <ViewSwitch
                label={RESOURCES_WORDS.views}
                views={resourcesViewOptions(views)}
                value={view}
                onChange={setView}
              />
            )
          }
        />
      }
    >
      <View style={styles.body}>
        <ReadOnlyRow />
        {body}
      </View>
      {menu.dialogs}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4], paddingTop: space[3] },
  inset: { paddingHorizontal: size.screenInset },
});
