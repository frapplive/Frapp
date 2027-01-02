"use client";

import { useDeferredValue, useState } from "react";
import {
  MINUTES_LIST_WORDS,
  RESOURCES_WORDS,
  isMinutesPlace,
  minutesPlaceName,
  placeFromAddress,
  useBackworkLibrary,
  useMinutesList,
  useNowDate,
  usePlaceFiles,
  useResourceSearchLibrary,
  useResourcesData,
  type BackworkViewer,
  type MinutesListFilter,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import { useBringUploadsHome } from "@repo/hooks/resource-upload-form";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  minutesFilterRows,
  resourcesAdds,
  resourcesPlaceAdds,
  startsMinutes,
} from "@repo/hooks/resources-page-model";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { PLACE_PATHS, shellPage } from "../shell/pages";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { Button } from "@repo/ui/web/button";
import { SearchField } from "@repo/ui/web/field";
import { Pane, PaneBody } from "../ui/pane";
import { FilterButton, NewButton, PaneHeader } from "../ui/pane-header";
import { useReadFailure } from "../ui/use-read-failure";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { useBackworkMenu } from "./backwork/backwork-menu";
import { BACKWORK_UPLOAD_PATH } from "./backwork/backwork-paths";
import { DriveStatusButton } from "./drive-status";
import { useResourceMenu } from "./resource-menu";
import { NEW_MINUTES_PATH } from "./resource-paths";
import { ResourcesBars, ResourcesFoundBars } from "./resources-bars";
import { ResourcesMinutes } from "./resources-minutes";
import { ResourcesPlaceHead, ResourcesPlaceList } from "./resources-place";
import { ResourcesSearch } from "./resources-search";
import { ResourcesTopView, TopBackwork } from "./resources-top";
import { clearFailure } from "@repo/ui/web/toast";
import { useRouter, useSearchParams } from "@repo/ui/web/page-move";

/**
 * Documents' half of Resources (`/documents`): Resources' own page, or a
 * place you stepped into, with the path across the top as links; a search,
 * from the field over either, replaces it with what matches. Stepping in
 * goes to `?folder=<key>`, so Back steps out. What each part lists is worked
 * out once for web and the phone (`@repo/hooks/resources-view`).
 *
 * The Minutes folder and a series folder in it (`minutes_series_key`) are
 * the chapter's meetings (`resources-minutes.tsx`), with All | Chapter |
 * Exec | Committees as the header's Filter. Both the filter and the search
 * are the page's own state, never the address.
 *
 * A file, and each form over a place (Upload, Permissions, New minutes), is a
 * pane of its own (`shell/opens-as.ts`), so this page stays as it was left.
 *
 * Resources' own page has no main button: each heading has a plus that adds
 * its own kind (`resourcesAdds`). A page inside it adds to itself, from the
 * header (`resourcesPlaceAdds`).
 */
export function LibraryPage({
  hold,
  backworkViewer: viewer,
}: {
  /** Why a paid write can't be made right now, or null. */
  hold: string | null;
  /** What the member may do in Backwork, null for one without it. */
  backworkViewer: BackworkViewer | null;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const page = shellPage(PLACE_PATHS.resources);
  const { access } = useShellAccess();
  const mayStartMinutes = startsMinutes(access);
  const keptAccess = useShellLook().access;
  const data = useResourcesData();
  useBringUploadsHome(data, clearFailure);
  const folderParam = params.get(WEB_ADDRESS_PARAMS.documents.folder);
  const typeParam = params.get(WEB_ADDRESS_PARAMS.documents.type);
  const files = usePlaceFiles(
    data.index
      ? placeFromAddress(data.index, folderParam, typeParam)
      : undefined,
  );
  const { place } = files;
  const menu = useResourceMenu(data, { standingKey: place?.key });
  // Resources' own page: where the address leads once the library says, since
  // it may name a folder that isn't there yet (`?type=minutes`).
  const atTop = data.index
    ? place === undefined
    : folderParam === null && typeParam === null;
  // Until the library is here, its own page draws the names this device kept.
  const index = data.index ?? (atTop ? data.still : null);
  const unread = atTop ? data.unread : null;
  useReadFailure(unread, {
    line: RESOURCES_WORDS.cantLoad,
    track: "resources: read failed",
  });
  const backwork = useBackworkLibrary(viewer !== null && atTop);
  const backworkMenu = useBackworkMenu(
    backwork,
    viewer ?? { uploads: false, admin: false },
    hold,
  );
  // Select mode, for a Move of several files: the place it was turned on in.
  const [selectingAt, setSelectingAt] = useState<string | null>(null);

  // What is typed is the place's own: stepping somewhere else starts clean,
  // and stepping back finds it as it was. The place is the folder, or with
  // none `?type=minutes`'s Minutes folder, so both name it.
  const placeAddress = `${folderParam ?? ""}\u0000${typeParam ?? ""}`;
  const [typed, setTyped] = useKeptView(`resources:${placeAddress}:search`, "");
  const [minutesFilter, setMinutesFilter] = useKeptView<MinutesListFilter>(
    `resources:${placeAddress}:minutes`,
    "all",
  );
  // 3C1 timed a search at 40 to 75 ms over 4,172 documents: the field keeps
  // up with the keys, and the list follows a moment behind.
  const query = useDeferredValue(typed);
  // A search matches the whole library, which is read from the moment the
  // field is stood in. The meetings' search has all it needs already.
  const [searchingAt, setSearchingAt] = useState<string | null>(null);
  const library = useResourceSearchLibrary({
    enabled:
      (searchingAt === placeAddress || typed.trim() !== "") &&
      !(place && isMinutesPlace(place) && selectingAt !== place.key),
  });
  const now = useNowDate();
  // The Minutes folder's meetings, null anywhere else.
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

  const upload = () => menu.uploadTo(place?.key ?? folderParam);
  const newMinutes = () => router.push(NEW_MINUTES_PATH);

  // The page's own buttons are drawn by what this device kept while the names
  // are too, so none lands beside a drawn page.
  const drawnFor = data.still ? keptAccess : access;
  const adds = resourcesAdds(
    { viewer: data.buttonsFor, access: drawnFor },
    {
      minutes: newMinutes,
      backwork: () => router.push(BACKWORK_UPLOAD_PATH),
      files: upload,
      folder: () => menu.newFolder(null),
    },
  );
  const placeAdds = atTop
    ? null
    : resourcesPlaceAdds(
        place === undefined && data.still
          ? placeFromAddress(data.still, folderParam, typeParam)
          : place,
        data,
        drawnFor,
      );

  let body;
  if (data.failed && !index) {
    body = (
      <>
        <ErrorCard
          title={RESOURCES_WORDS.cantLoad}
          error={data.error}
          retrying={data.retrying}
          onRetry={data.retry}
        />
        {viewer && atTop ? (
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
            onClick={() => router.push(PLACE_PATHS.resources)}
          />
        }
      />
    );
  } else {
    const list =
      minutesList &&
      place &&
      isMinutesPlace(place) &&
      selectingAt !== place.key ? (
        <>
          <ActiveFilterChips filters={minutesFilters} />
          <ResourcesMinutes
            place={place}
            list={minutesList}
            index={index}
            data={data}
            menu={menu}
            narrowed={
              minutesFilter === "all" && !query.trim()
                ? ""
                : `${minutesFilter} ${query.trim()}`
            }
            reads={minutesReads}
            reread={rereadMinutes}
            onClearFilter={() => {
              setMinutesFilter("all");
              setTyped("");
            }}
            onNew={mayStartMinutes ? newMinutes : undefined}
          />
        </>
      ) : query.trim() && !data.index ? (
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
      ) : query.trim() ? (
        <ResourcesSearch
          index={index}
          library={library}
          place={place ?? null}
          query={query}
          menu={menu}
          backwork={
            viewer && !place ? { library: backwork, menu: backworkMenu } : null
          }
          onClear={() => setTyped("")}
        />
      ) : place ? (
        <ResourcesPlaceList
          place={place}
          files={files}
          data={data}
          menu={menu}
          selecting={selectingAt === place.key}
          onDoneSelecting={() => setSelectingAt(null)}
        />
      ) : (
        <ResourcesTopView
          index={index}
          data={data}
          menu={menu}
          backwork={viewer ? backwork : null}
          adds={adds}
        />
      );
    // The field keeps its place in the tree whatever shows under it, so
    // typing the first letter never takes the focus away from it.
    body = (
      <>
        {place ? (
          <ResourcesPlaceHead
            place={place}
            data={data}
            menu={menu}
            onSelect={() => setSelectingAt(place.key)}
          />
        ) : null}
        <div
          className="fr:shrink-0"
          onFocus={() => setSearchingAt(placeAddress)}
        >
          <SearchField
            // The pane's body is a column that scrolls: it keeps its height.
            value={typed}
            onChange={setTyped}
            placeholder={
              !place
                ? RESOURCES_WORDS.search
                : isMinutesPlace(place)
                  ? MINUTES_LIST_WORDS.search
                  : RESOURCES_WORDS.searchIn(place.label)
            }
          />
        </div>
        {list}
      </>
    );
  }

  return (
    <Pane>
      <PaneHeader
        title={page.title}
        // A file's arrow goes back to the folder it was in, by its name.
        name={place ? minutesPlaceName(place) : page.title}
        filter={
          minutesList && minutesList.total > 0 ? (
            <FilterButton count={minutesFilter === "all" ? 0 : 1}>
              <FilterRowsBody filters={minutesFilters} />
            </FilterButton>
          ) : undefined
        }
        panes={<DriveStatusButton enabled={data.viewer.manages} />}
        action={
          placeAdds === "minutes" ? (
            <NewButton thing="minutes" onClick={newMinutes} />
          ) : placeAdds === "files" ? (
            <Button
              label={RESOURCES_WORDS.upload}
              variant="main"
              onClick={upload}
            />
          ) : undefined
        }
      />
      <PaneBody keep={`resources:${placeAddress}`}>
        <ReadOnlyRow />
        {body}
      </PaneBody>
      {menu.dialogs}
      {backworkMenu.dialogs}
    </Pane>
  );
}
