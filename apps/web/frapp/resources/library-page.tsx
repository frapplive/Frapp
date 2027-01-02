"use client";

import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useState } from "react";
import {
  MINUTES_LIST_WORDS,
  RESOURCES_WORDS,
  isMinutesPlace,
  mayUploadDocuments,
  placeFromAddress,
  useBackworkLibrary,
  useMinutesList,
  useNowDate,
  usePlaceFiles,
  useResourceFile,
  useResourceSearchLibrary,
  useResourcesData,
  type BackworkViewer,
  type MinutesListFilter,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import { NEW_MINUTES_WORDS } from "@repo/hooks/new-minutes";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  minutesFilterRows,
  resourcesAdds,
  resourcesPlaceAdds,
  startsMinutes,
} from "@repo/hooks/resources-page-model";
import {
  DOCKED_PANELS,
  ONE_SHOT_ADDRESS_PARAMS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { Button } from "@repo/ui/web/button";
import { SearchField } from "@repo/ui/web/field";
import { Pane, PaneBody } from "../ui/pane";
import { FilterButton, NewButton, PaneHeader } from "../ui/pane-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { actionFailure, useFailureToast } from "@repo/ui/web/failure-toast";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { useBackworkMenu } from "./backwork/backwork-menu";
import { BACKWORK_UPLOAD_PATH } from "./backwork/backwork-paths";
import { DriveAccessPane, DrivePane } from "./drive-settings";
import { DriveStatusButton } from "./drive-status";
import { FolderImportPane } from "./folder-import";
import { NewMinutesPane } from "./new-minutes";
import {
  AccessFailedPane,
  AccessWaitingPane,
  FileAccessPane,
  FolderAccessPane,
} from "./resource-access";
import { ResourceFile } from "./resource-file";
import { useResourceMenu } from "./resource-menu";
import { useBackToResources } from "./use-back-to-resources";
import {
  MINUTES_PATH,
  NEW_MINUTES_INTENT,
  NEW_MINUTES_PATH,
  folderPath,
  importPath,
  uploadPath,
} from "./resource-paths";
import { ResourceUploadPane } from "./resource-upload";
import { ResourcesBars, ResourcesFoundBars } from "./resources-bars";
import { ResourcesMinutes } from "./resources-minutes";
import { ResourcesPlaceHead, ResourcesPlaceList } from "./resources-place";
import { ResourcesSearch } from "./resources-search";
import { ResourcesTopView, TopBackwork } from "./resources-top";
import { useRouter } from "@repo/ui/web/page-move";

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
 * The pane turns into the job an address names: `?document=<id>` a file
 * (`resource-file.tsx`), `?panel=upload` Upload over the place,
 * `?panel=import` Import a folder, `?panel=drive` Drive's settings,
 * `?panel=drive-access` who would lose and get access in Drive (#6598),
 * `?access=<id>` a folder's or a file's Permissions, and
 * `?type=minutes&new=minutes` New minutes, for whoever may do each.
 * `?type=minutes` alone stands in the Minutes folder, and New's `?new=1` is
 * replaced by Upload over the place.
 *
 * Resources' own page has no main button: each heading has a plus that adds
 * its own kind (`resourcesAdds`). A page inside it adds to itself, from the
 * header (`resourcesPlaceAdds`).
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
  const { access } = useShellAccess();
  const mayStartMinutes = startsMinutes(access);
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
  const fileParam = params.get(WEB_ADDRESS_PARAMS.documents.document);
  const menu = useResourceMenu(data, place?.key ?? null, fileParam);
  const panelParam = params.get(WEB_ADDRESS_PARAMS.documents.panel);
  const accessParam = params.get(WEB_ADDRESS_PARAMS.documents.access);
  const accessFolder = data.folderRows?.find((row) => row.id === accessParam);
  // Its own read only for an id that is no folder's.
  const accessFile = useResourceFile(
    accessFolder ? "" : (accessParam ?? ""),
    data.index,
  );
  // Resources' own page: where the address leads once the library says, since
  // it may name a folder that isn't there yet (`?type=minutes`).
  const atTop = data.index
    ? place === undefined
    : folderParam === null && typeParam === null;
  // Until the library is here, its own page draws the names this device kept.
  const index = data.index ?? (atTop ? data.still : null);
  const unread = atTop && !fileParam ? data.unread : null;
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
  // New's Upload (`?new=1`): once the library has read, so the place it
  // stands in is the one Upload opens over.
  const newIntent = params.get(ONE_SHOT_ADDRESS_PARAMS.new);
  const opensUpload = newIntent !== null && newIntent !== NEW_MINUTES_INTENT;
  const uploadOver = place?.folder?.name ?? folderParam;
  const upload = () => menu.uploadTo(uploadOver);
  const newMinutes = () => router.push(NEW_MINUTES_PATH);
  const settled = !!data.index || data.failed;
  const backToTop = useBackToResources();
  useEffect(() => {
    if (opensUpload && settled) router.replace(uploadPath(uploadOver));
  }, [opensUpload, settled, uploadOver, router]);
  if (fileParam) {
    return <ResourceFile id={fileParam} data={data} menu={menu} />;
  }

  // New minutes (#7713): `new` is a one-shot mark, so leaving replaces the
  // address, and Back never opens the form again.
  if (newIntent === NEW_MINUTES_INTENT && mayStartMinutes) {
    return (
      <NewMinutesPane
        back={
          backToTop ?? {
            to: NEW_MINUTES_WORDS.backTo,
            onBack: () => router.replace(MINUTES_PATH),
          }
        }
      />
    );
  }

  // Back from Upload or Permissions: Resources' own page where its plus or a
  // folder's menu there opened it, or the place it is over.
  const backToPlace =
    backToTop?.onBack ?? (() => router.push(folderPath(folderParam)));
  // Upload opens for whoever may add a file anywhere: Upload documents, or
  // Can edit in a folder (Upload here). It waits for the library, so the
  // folder it stood in is the one it opens on.
  const mayAddSomewhere =
    mayUpload ||
    (!chatOnly && (data.folderRows ?? []).some((row) => row.my_can_add));
  if (panelParam === "upload" && mayAddSomewhere && data.index) {
    return (
      <ResourceUploadPane
        data={data}
        folder={place?.folder?.name ?? null}
        onBack={backToPlace}
        onImportFolder={
          mayUpload
            ? () => router.push(importPath(place?.folder?.name ?? folderParam))
            : undefined
        }
      />
    );
  }
  // Import a folder (#7900 row 6), for whoever may upload documents: from
  // Upload's Import a folder, or today's `?panel=import`.
  if (panelParam === "import" && mayUpload && data.index) {
    return <FolderImportPane data={data} onBack={backToPlace} />;
  }
  // Drive's settings, for whoever manages the documents (3C13, #7505): the
  // Drive symbol's Drive settings for one without Settings' Resources page,
  // and the review opened from them (#6598).
  if (data.viewer.manages) {
    if (panelParam === DOCKED_PANELS.documents.drive) {
      return <DrivePane onBack={backToPlace} />;
    }
    if (panelParam === DOCKED_PANELS.documents.driveAccess) {
      return <DriveAccessPane />;
    }
  }
  if (accessParam && data.index) {
    if (accessFolder && accessFolder.my_level === "manage") {
      return (
        <FolderAccessPane
          folder={accessFolder}
          data={data}
          onBack={backToPlace}
        />
      );
    }
    if (accessFile.doc) {
      return (
        <FileAccessPane
          doc={accessFile.doc}
          driveFollows={data.driveFollows}
          onBack={backToPlace}
        />
      );
    }
    if (accessFile.failed) {
      return (
        <AccessFailedPane failed={accessFile.failed} onBack={backToPlace} />
      );
    }
    // A folder just made (New folder opens its access straight away) isn't
    // in the list until the folders' re-read lands: wait for it, as the
    // phone's access screen does, rather than say there is no such folder.
    if (accessFile.waiting || data.retrying) {
      return <AccessWaitingPane onBack={backToPlace} />;
    }
  }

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
        onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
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
