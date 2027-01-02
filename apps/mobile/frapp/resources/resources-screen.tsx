import { useDeferredValue, useState } from "react";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  RESOURCES_WORDS,
  MINUTES_LIST_WORDS,
  backworkViewer,
  isMinutesPlace,
  minutesPlaceName,
  movableFiles,
  placeFromAddress,
  resourcesViews,
  useBackworkLibrary,
  useMinutesList,
  useNowDate,
  usePlaceFiles,
  useResourceSearchLibrary,
  useResourcesData,
  useStillPlaceName,
  type MinutesListFilter,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  minutesFilterRows,
  resourcesAdds,
  resourcesPlaceAdds,
} from "@repo/hooks/resources-page-model";
import { NEW_ACTION_LABELS, SHELL_PLACE_NAMES } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SHELL_PATHS, backworkUploadPath } from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { ActiveFilterChips } from "@repo/ui/phone/active-filter-chips";
import type { BarSearch } from "@repo/ui/phone/bar-middle";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Screen } from "../ui/screen";
import { LinkButton } from "@repo/ui/phone/link-button";
import { actionFailure, useFailureToast } from "@repo/ui/phone/failure-toast";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { ViewWord } from "@repo/ui/phone/view-word";
import { useBackworkMenu } from "./backwork-rows";
import { BackworkScreen } from "./backwork-screen";
import { DriveStatusButton } from "./drive-status";
import { useResourceMenu } from "./resource-menu";
import { openPlace } from "./resource-rows";
import { ResourcesBars, ResourcesFoundBars } from "./resources-bars";
import { ResourcesMinutes } from "./resources-minutes";
import { ResourcesPlaceHead, ResourcesPlaceList } from "./resources-place";
import { ResourcesSearch } from "./resources-search";
import { ResourcesTopView, TopBackwork } from "./resources-top";

/**
 * Resources on the phone, web's `resources/resources-page.tsx`: one page of
 * the last meeting, the classes and the files, and a page of its own, pushed
 * so Back steps out, for a folder (`?folder=<key>`), the meetings (the
 * Minutes folder), Backwork (`?view=backwork`) and one class (`&class=`).
 * What each lists is worked out once for both apps (`@repo/hooks`).
 *
 * A member with Backwork and no documents opens on Backwork.
 */
export function ResourcesScreen({
  folder,
  type = null,
  backwork = false,
  classKey = null,
}: {
  folder: string | null;
  type?: string | null;
  backwork?: boolean;
  classKey?: string | null;
}) {
  // Which parts the page has, from the kept copy until the live answers are
  // in, so none lands over the files later.
  const views = resourcesViews(useShellLook().access);
  const only = !views.includes("documents");
  if (views.includes("backwork") && (backwork || only)) {
    return (
      <BackworkScreen
        title={
          only && !backwork
            ? SHELL_PLACE_NAMES.resources
            : RESOURCES_WORDS.backwork
        }
        classKey={classKey}
      />
    );
  }
  return (
    <LibraryScreen
      folder={folder}
      type={type}
      hasBackwork={views.includes("backwork")}
    />
  );
}

function LibraryScreen({
  folder,
  type,
  hasBackwork,
}: {
  folder: string | null;
  type: string | null;
  hasBackwork: boolean;
}) {
  const { access } = useShellAccess();
  const keptAccess = useShellLook().access;
  const { hold } = usePaidWriteHold();
  const data = useResourcesData();
  const now = useNowDate();
  const files = usePlaceFiles(
    data.index ? placeFromAddress(data.index, folder, type) : undefined,
  );
  const { place } = files;
  // Resources' own page: where the address leads once the library says, since
  // it may name a folder that isn't there yet (`?type=minutes`).
  const atTop = data.index
    ? place === undefined
    : folder === null && type === null;
  // Until the library is here, its own page draws the names this phone kept.
  const index = data.index ?? (atTop ? data.still : null);
  const unread = atTop ? data.unread : null;
  useFailureToast(
    unread ? actionFailure(unread.error, RESOURCES_WORDS.cantLoad) : null,
    { track: "resources: read failed", retry: unread?.retry },
  );
  const backwork = useBackworkLibrary(hasBackwork && atTop);
  const backworkMenu = useBackworkMenu(
    backworkViewer(access.permissions),
    backwork.coursesReady,
    hold,
  );
  // How each place is left is how it is found again (#8644): what was typed,
  // and which minutes show.
  const placeAddress = `${folder ?? ""}\u0000${type ?? ""}`;
  const [typed, setTyped] = useKeptView(`resources:${placeAddress}:search`, "");
  const query = useDeferredValue(typed);
  // A search matches the whole library, which is read from the moment the
  // field is stood in. The meetings' search has all it needs already.
  const [searchingAt, setSearchingAt] = useState<string | null>(null);
  const library = useResourceSearchLibrary({
    enabled:
      (searchingAt === placeAddress || typed.trim() !== "") &&
      !(place && isMinutesPlace(place)),
  });
  const menu = useResourceMenu(data, place?.key ?? null);
  // Select mode in this place, for a Move of several files.
  const [selecting, setSelecting] = useState(false);
  const [minutesFilter, setMinutesFilter] = useKeptView<MinutesListFilter>(
    `resources:${placeAddress}:minutes`,
    "all",
  );
  const minutes = useMinutesList({
    place: place ?? null,
    filter: minutesFilter,
    query,
    now,
  });
  const minutesFilters = minutesFilterRows(
    minutes.list,
    minutesFilter,
    setMinutesFilter,
  );
  const meetings = !!place && isMinutesPlace(place);

  const stillName = useStillPlaceName(data.index ? null : folder);

  // The screen's own buttons are drawn by what this phone kept while the names
  // are too, so none lands beside a drawn screen.
  const drawnFor = data.still ? keptAccess : access;
  const newMinutes = () => router.push(asRoute(SHELL_PATHS.minutesNew));
  const adds = resourcesAdds(
    { viewer: data.buttonsFor, access: drawnFor },
    {
      minutes: newMinutes,
      backwork: () => router.push(asRoute(backworkUploadPath())),
      files: () => menu.uploadTo(null),
      folder: () => menu.newFolder(null),
    },
  );
  const drawnPlace =
    place === undefined && data.still
      ? placeFromAddress(data.still, folder, type)
      : place;
  const placeAdds = atTop
    ? null
    : resourcesPlaceAdds(drawnPlace, data, drawnFor);

  let body;
  let search: BarSearch | null = null;
  if (data.failed && !index) {
    body = (
      <>
        <ErrorCard
          title={RESOURCES_WORDS.cantLoad}
          error={data.error}
          retrying={data.retrying}
          onRetry={data.retry}
        />
        {hasBackwork && atTop ? (
          <TopBackwork backwork={backwork} adds={adds.backwork} />
        ) : null}
      </>
    );
  } else if (!index || (place === null && data.retrying)) {
    // A folder just made isn't in the list until it is read again: wait for
    // it rather than say it isn't here.
    body = <ResourcesBars folder={!atTop} />;
  } else if (place === null) {
    body = (
      <EmptyLine
        line={RESOURCES_WORDS.noSuchFolder}
        action={
          <LinkButton
            label={RESOURCES_WORDS.backToResources}
            onPress={() => openPlace(null)}
          />
        }
      />
    );
  } else {
    search = {
      value: typed,
      onChange: setTyped,
      onFocus: () => setSearchingAt(placeAddress),
      placeholder: !place
        ? RESOURCES_WORDS.search
        : meetings
          ? MINUTES_LIST_WORDS.search
          : RESOURCES_WORDS.searchIn(place.label),
    };
    body = (
      <>
        {place ? <ResourcesPlaceHead place={place} data={data} /> : null}
        {place && meetings && minutes.list && !selecting ? (
          <>
            <ActiveFilterChips filters={minutesFilters} />
            <ResourcesMinutes
              place={place}
              list={minutes.list}
              index={index}
              data={data}
              menu={menu}
              narrowed={narrowedTo(minutesFilter, query)}
              reads={minutes.reads}
              reread={minutes.reread}
              onClearFilter={() => {
                setMinutesFilter("all");
                setTyped("");
              }}
              onNew={placeAdds === "minutes" ? newMinutes : undefined}
            />
          </>
        ) : query.trim() && !data.index && !selecting ? (
          data.unread ? (
            <ErrorCard
              title={RESOURCES_WORDS.cantLoad}
              error={data.error}
              retrying={data.retrying}
              onRetry={data.retry}
            />
          ) : (
            // The kept names say too little of where a file is to search by.
            <ResourcesFoundBars />
          )
        ) : query.trim() && !selecting ? (
          <ResourcesSearch
            index={index}
            library={library}
            place={place ?? null}
            query={query}
            menu={menu}
            backwork={
              hasBackwork && !place
                ? { library: backwork, menu: backworkMenu }
                : null
            }
            onClear={() => setTyped("")}
          />
        ) : place ? (
          <ResourcesPlaceList
            place={place}
            files={files}
            data={data}
            menu={menu}
            selecting={selecting}
            onDoneSelecting={() => setSelecting(false)}
          />
        ) : (
          <ResourcesTopView
            index={index}
            data={data}
            menu={menu}
            backwork={hasBackwork ? backwork : null}
            adds={adds}
          />
        )}
      </>
    );
  }

  // The place's own menu, and Select where more than one file can move.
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
  }
  return (
    <Screen
      refreshable
      keep={`resources:${placeAddress}`}
      bar={{
        main:
          placeAdds === "minutes"
            ? {
                label: NEW_ACTION_LABELS.newMinutes,
                symbol: "minutes",
                onPress: newMinutes,
              }
            : placeAdds === "files"
              ? {
                  label: RESOURCES_WORDS.upload,
                  symbol: "upload",
                  onPress: () =>
                    menu.uploadTo(drawnPlace?.folder?.name ?? folder),
                }
              : null,
        search,
      }}
      header={
        <Header
          title={
            place
              ? minutesPlaceName(place)
              : (stillName ?? SHELL_PLACE_NAMES.resources)
          }
          picture={atTop ? "library" : undefined}
          more={more}
          aside={<DriveStatusButton enabled={data.viewer.manages} />}
          view={
            minutes.list && minutes.list.total > 0 ? (
              <ViewWord
                label={MINUTES_LIST_WORDS.meetings}
                filter={{ rows: minutesFilters }}
              />
            ) : undefined
          }
        />
      }
    >
      <View style={styles.body}>
        <ReadOnlyRow />
        {body}
      </View>
      {menu.dialogs}
      {backworkMenu.dialogs}
    </Screen>
  );
}

/** What narrows the meetings, or nothing. */
function narrowedTo(filter: MinutesListFilter, query: string): string {
  return filter === "all" && !query.trim() ? "" : `${filter} ${query.trim()}`;
}

const styles = StyleSheet.create({ body: { gap: space[4] } });
