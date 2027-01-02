"use client";

import { useDeferredValue, useState } from "react";
import {
  MINUTES_LIST_WORDS,
  RESOURCES_WORDS,
  isMinutesPlace,
  minutesPlaceName,
  mayUploadDocuments,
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
import { useShellLook } from "@repo/hooks/shell-look";
import {
  RESOURCES_HEADER_LABELS,
  minutesFilterRows,
  resourcesHeaderActions,
  resourcesHeaderEntries,
  resourcesHeaderShape,
  type ResourcesHeaderAction,
} from "@repo/hooks/resources-page-model";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { PLACE_PATHS, shellPage } from "../shell/pages";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { Button } from "@repo/ui/web/button";
import { SearchField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { FilterButton, PaneHeader } from "../ui/pane-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { actionFailure, useFailureToast } from "@repo/ui/web/failure-toast";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import type { SymbolName } from "@repo/ui/web/symbol";
import { useBackworkMenu } from "./backwork/backwork-menu";
import { DriveStatusButton } from "./drive-status";
import { useResourceMenu } from "./resource-menu";
import { NEW_MINUTES_PATH, uploadPath } from "./resource-paths";
import { ResourcesBars, ResourcesFoundBars } from "./resources-bars";
import { ResourcesMinutes } from "./resources-minutes";
import { ResourcesPlaceHead, ResourcesPlaceList } from "./resources-place";
import { ResourcesSearch } from "./resources-search";
import { ResourcesTopView, TopBackwork } from "./resources-top";
import { startsMinutes } from "./starts-minutes";
import { useRouter, useSearchParams } from "@repo/ui/web/page-move";

/** Each header action's symbol, as the phone's (`resources-screen.tsx`). */
const HEADER_ICONS: Record<ResourcesHeaderAction, SymbolName> = {
  "new-folder": "newFolder",
  "new-minutes": "minutes",
};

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
 * Beside Upload, the header's actions (New folder, New minutes) draw as one
 * symbol button when there is one and the "..." when there are more, so no
 * one meets a menu of one (`resourcesHeaderActions`, #7900).
 */
export function LibraryPage({
  hold,
  chatOnly,
  backworkViewer: viewer,
}: {
  /** Why a paid write can't be made right now, or null. */
  hold: string | null;
  chatOnly: boolean;
  /** What the member may do in Backwork, null for one without it. */
  backworkViewer: BackworkViewer | null;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const page = shellPage(PLACE_PATHS.resources);
  const mayStartMinutes = startsMinutes(useShellAccess().access);
  const keptAccess = useShellLook().access;
  const data = useResourcesData();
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
  useFailureToast(
    unread ? actionFailure(unread.error, RESOURCES_WORDS.cantLoad) : null,
    { track: "resources: read failed", retry: unread?.retry },
  );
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

  const mayUpload = mayUploadDocuments(data.viewer);
  const upload = () =>
    router.push(uploadPath(place?.folder?.name ?? folderParam));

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
        {viewer && atTop ? <TopBackwork backwork={backwork} /> : null}
      </>
    );
  } else if (!index) {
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
            onNew={
              mayStartMinutes ? () => router.push(NEW_MINUTES_PATH) : undefined
            }
            onUpload={mayUpload ? upload : undefined}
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

  // One is its own symbol button, more the "..."; never a menu of one.
  const headerActions = resourcesHeaderActions({
    manages: data.buttonsFor.manages && !chatOnly,
    atTop: !place,
    inMinutes: !!place && isMinutesPlace(place),
    mayStartMinutes: data.still ? startsMinutes(keptAccess) : mayStartMinutes,
  });
  const headerShape = resourcesHeaderShape(headerActions);
  const runHeader = (action: ResourcesHeaderAction) => {
    if (action === "new-folder") menu.newFolder(null);
    else router.push(NEW_MINUTES_PATH);
  };
  const headerMenu: MenuEntry[] = resourcesHeaderEntries(
    headerActions,
    (action, label) => ({
      label,
      track: "resources-page: label",
      icon: HEADER_ICONS[action],
      onSelect: () => runHeader(action),
    }),
  );
  const only = headerActions[0];
  const headerButton =
    only !== undefined ? (
      <IconButton
        symbol={HEADER_ICONS[only]}
        label={RESOURCES_HEADER_LABELS[only]}
        onClick={() => runHeader(only)}
      />
    ) : null;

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
        panes={
          <>
            {headerShape === "button" ? headerButton : null}
            <DriveStatusButton enabled={data.viewer.manages} />
          </>
        }
        more={headerShape === "menu" ? headerMenu : undefined}
        action={
          mayUploadDocuments(data.buttonsFor) ? (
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
