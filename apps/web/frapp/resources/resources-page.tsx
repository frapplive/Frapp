"use client";

import { ResourcesBars } from "./resources-bars";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useState, type ReactNode } from "react";
import {
  BACKWORK_WORDS,
  RESOURCES_WORDS,
  backworkViewer,
  isMinutesPlace,
  isResourcesDayOne,
  mayUploadDocuments,
  placeFromAddress,
  resourcesViews,
  useMinutesList,
  useDocumentFolders,
  useNowDate,
  useResourceSearchLibrary,
  useResourcesData,
  type MinutesListFilter,
} from "@repo/hooks";
import { useKeptMemory, useKeptView } from "@repo/hooks/kept-view";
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
import {
  ONE_SHOT_ADDRESS_PARAMS,
  WEB_ADDRESS_PARAMS,
  availableNewActions,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useShellAccess } from "../shell/use-shell-access";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import type { MenuEntry } from "../ui/menu";
import { ActiveFilterChips, FilterRowsBody } from "../ui/active-filter-chips";
import { FilterButton, PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { ViewSwitch } from "../ui/segments";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { S } from "../ui/symbol";
import { BackworkCleanupPane } from "./backwork/backwork-cleanup";
import { BackworkView } from "./backwork/backwork-view";
import {
  BACKWORK_CLEANUP_PANEL,
  BACKWORK_CLEANUP_PATH,
  BACKWORK_UPLOAD_PATH,
  BACKWORK_VIEW,
  BACKWORK_VIEW_PATH,
} from "./backwork/backwork-paths";
import {
  AccessWaitingPane,
  FolderAccessPane,
  FileAccessPane,
} from "./resource-access";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useResourceMenu } from "./resource-menu";
import { ResourceFile } from "./resource-file";
import {
  MINUTES_PATH,
  NEW_MINUTES_INTENT,
  NEW_MINUTES_PATH,
  folderPath,
  importPath,
  uploadPath,
} from "./resource-paths";
import { ResourceUploadPane } from "./resource-upload";
import { DrivePane } from "./drive-settings";
import { FolderImportPane } from "./folder-import";
import { DriveStatusButton } from "./drive-status";
import { NewMinutesPane } from "./new-minutes";
import { ResourcesEmpty } from "./resources-empty";
import { ResourcesMinutes } from "./resources-minutes";
import { ResourcesPlaceHead, ResourcesPlaceList } from "./resources-place";
import { ResourcesSearch, ResourcesSearchField } from "./resources-search";
import { ResourcesTopView } from "./resources-top";

/** Each header action's symbol, as the phone's (`resources-screen.tsx`). */
const HEADER_ICONS: Record<ResourcesHeaderAction, ReactNode> = {
  "new-folder": <S.newFolder />,
  "new-minutes": <S.minutes />,
  "clean-up": <S.tool />,
};

/**
 * Resources in the new look (3C2 to 3C5, #7294 to #7297; boards R4Docs,
 * R4Folder, R4Inside, R4Search, R4Menus, R4Empty), at `/documents`.
 * Documents and Backwork in the header, each only for whoever has it
 * (`resourcesViews`), and Upload for whoever may add a file. Backwork is
 * at `?view=backwork` (3C12, #7304; `backwork/backwork-view.tsx`), so Back
 * and a link land on it; its Upload is bulk upload, and an admin's
 * clean-up symbol opens the clean-up list over it
 * (`?view=backwork&panel=cleanup`, #7713). Beside Upload, the header's
 * actions (New folder, New minutes, the clean-up) draw as one symbol button
 * when there is one and the "..." when there are more, so no one meets a
 * menu of one (`resourcesHeaderActions`, #7900).
 *
 * The body is the top of Documents (Pinned, Changed lately, the first
 * level's folders), or a place you stepped into, with the path across the
 * top as links; a search, from the field over either, replaces it with the
 * files that match. Stepping in pushes `?folder=<key>`, so Back steps out.
 * What each part lists is worked out once for web and the phone
 * (`@repo/hooks/resources-view`).
 *
 * The Minutes folder and a series folder in it (`minutes_series_key`) are
 * drawn as one dated list instead of folder rows (3C10 + 3B10, #7302 and
 * #7284; R7Find, `resources-minutes.tsx`): its All | Chapter | Exec |
 * Committees is the header's Filter, and the field searches the minutes'
 * titles and their In short line. Both are the page's own state, as
 * Gallery's are, never the address.
 *
 * `?document=<id>` opens that file in the pane instead (3C7, #7299;
 * `resource-file.tsx`), the address a file's Copy link and a Frapp link to
 * it already name. `?panel=upload` turns the pane into Upload over the
 * place (3C6, #7298), `?panel=import` into Import a folder (#7900,
 * `folder-import.tsx`), and `?access=<id>` into a folder's Who can see and
 * edit or a file's Who can see (3C9, #7301): the addresses today's page
 * opens the same jobs at. The Drive symbol beside the title is 3C11's
 * (#7303); `?panel=drive` is Drive's settings (3C13, #7505).
 *
 * Today's last two addresses land here too (3C13, #7305): its Minutes view,
 * `?type=minutes`, stands in the Minutes folder (`placeFromAddress`), and
 * New's Upload, `?new=1`, is replaced by Upload over the place, the
 * one-shot mark taken off as today's page takes it. New minutes,
 * `?type=minutes&new=minutes`, turns the pane into New minutes over the
 * Minutes folder (#7713, `new-minutes.tsx`) for whoever may start them,
 * the rule New's own row reads (`availableNewActions`); the header's New
 * minutes opens it too, at the top and in the Minutes folder.
 */

export function ResourcesPage() {
  const router = useRouter();
  const params = useSearchParams();
  const page = shellPage(PLACE_PATHS.resources);
  const { access } = useShellAccess();
  const mayStartMinutes = availableNewActions({
    permissions: access.permissions,
    enabledModules: access.enabledModules,
    council: access.kind === "council",
    chatOnly: access.chatOnly,
  }).includes("newMinutes");
  const views = resourcesViews(access);
  const view: ResourcesView =
    params.get(WEB_ADDRESS_PARAMS.documents.view) === BACKWORK_VIEW &&
    views.includes("backwork")
      ? "backwork"
      : views[0]!;
  const backwork = backworkViewer(access.permissions);
  const { hold, chatOnly } = usePaidWriteHold();
  const data = useResourcesData({ enabled: views.includes("documents") });
  // The folders' own read, only to see it re-reading (it shares the cache):
  // New folder pushes its access address before the list holds the folder.
  const folderRead = useDocumentFolders({ enabled: false });
  const folderParam = params.get(WEB_ADDRESS_PARAMS.documents.folder);
  const typeParam = params.get(WEB_ADDRESS_PARAMS.documents.type);
  const place = data.index
    ? placeFromAddress(data.index, folderParam, typeParam)
    : undefined;
  const fileParam = params.get(WEB_ADDRESS_PARAMS.documents.document);
  const menu = useResourceMenu(data, place?.key ?? null, fileParam);
  const library = useResourceSearchLibrary(data.index);
  // Documents again after Backwork is the folder that was open (#8644).
  const { read: readKept, write: keep } = useKeptMemory();
  const setView = (next: ResourcesView) => {
    if (next === view) return;
    if (next === "backwork") {
      const query = params.toString();
      keep(
        "resources:documents",
        query ? `${PLACE_PATHS.resources}?${query}` : PLACE_PATHS.resources,
      );
      router.push(BACKWORK_VIEW_PATH);
    } else {
      router.push(
        readKept<string>("resources:documents") ?? PLACE_PATHS.resources,
      );
    }
  };
  const panelParam = params.get(WEB_ADDRESS_PARAMS.documents.panel);
  const accessParam = params.get(WEB_ADDRESS_PARAMS.documents.access);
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
  const now = useNowDate();
  // The Minutes folder's dated list (R7Find), null anywhere else.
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
  const upload = () => router.push(uploadPath(uploadOver));
  const settled = !!data.index || data.failed;
  useEffect(() => {
    if (opensUpload && settled) router.replace(uploadPath(uploadOver));
  }, [opensUpload, settled, uploadOver, router]);
  // A folder's address names it in full, as today's page does, so leaving
  // the preview (or a link opened without it) lands on the same folder; the
  // "…" row, which no name opens, goes by its key.
  const open = (key: string | null) => {
    const folder = key ? data.index?.byKey.get(key)?.folder : null;
    router.push(folderPath(folder?.name ?? key));
  };

  if (fileParam && view === "documents") {
    return <ResourceFile id={fileParam} data={data} menu={menu} />;
  }

  // Backwork's clean-up list (#7713), for a backwork admin: over the view,
  // and back to it.
  if (
    view === "backwork" &&
    panelParam === BACKWORK_CLEANUP_PANEL &&
    backwork.admin
  ) {
    return (
      <BackworkCleanupPane
        hold={hold}
        onBack={() => router.push(BACKWORK_VIEW_PATH)}
      />
    );
  }
  // New minutes (#7713): `new` is a one-shot mark, so leaving replaces the
  // address, and Back never opens the form again.
  if (
    view === "documents" &&
    newIntent === NEW_MINUTES_INTENT &&
    mayStartMinutes
  ) {
    return <NewMinutesPane onBack={() => router.replace(MINUTES_PATH)} />;
  }

  // Back from Upload or Who can see: the place it was opened over.
  const backToPlace = () => router.push(folderPath(folderParam));
  // Upload opens for whoever may add a file anywhere: Upload documents, or
  // Can edit in a folder (Upload here). It waits for the library, so the
  // folder it stood in is the one it opens on.
  const mayAddSomewhere =
    mayUpload ||
    (!chatOnly && (data.folderRows ?? []).some((row) => row.my_can_add));
  if (
    view === "documents" &&
    panelParam === "upload" &&
    mayAddSomewhere &&
    data.index
  ) {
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
  if (
    view === "documents" &&
    panelParam === "import" &&
    mayUpload &&
    data.index
  ) {
    return <FolderImportPane data={data} onBack={backToPlace} />;
  }
  // Drive's settings, for whoever manages the documents (3C13, #7505): the
  // Drive symbol's Drive settings for one without Settings' Resources page.
  if (view === "documents" && panelParam === "drive" && data.viewer.manages) {
    return <DrivePane onBack={backToPlace} />;
  }
  if (view === "documents" && accessParam && data.index) {
    const accessFolder = data.folderRows?.find((row) => row.id === accessParam);
    if (accessFolder && accessFolder.my_level === "manage") {
      return (
        <FolderAccessPane
          folder={accessFolder}
          data={data}
          onBack={backToPlace}
        />
      );
    }
    const accessDoc = data.index.documents.find(
      (doc) => doc.id === accessParam,
    );
    if (accessDoc) {
      return <FileAccessPane doc={accessDoc} onBack={backToPlace} />;
    }
    // A folder just made (New folder opens its access straight away) isn't
    // in the list until the folders' re-read lands: wait for it, as the
    // phone's access screen does, rather than say there is no such folder.
    if (folderRead.isFetching) {
      return <AccessWaitingPane onBack={backToPlace} />;
    }
  }

  const uploadBackwork =
    backwork.uploads && !chatOnly
      ? () => router.push(BACKWORK_UPLOAD_PATH)
      : undefined;
  let body;
  if (view === "backwork") {
    body = (
      <BackworkView viewer={backwork} hold={hold} onUpload={uploadBackwork} />
    );
  } else if (data.failed) {
    body = (
      <ErrorCard
        title={RESOURCES_WORDS.cantLoad}
        error={data.error}
        retrying={data.retrying}
        onRetry={data.retry}
      />
    );
  } else if (!data.index) {
    body = <ResourcesBars />;
  } else if (place === null) {
    body = (
      <EmptyLine
        action={
          <LinkButton onClick={() => open(null)}>
            {RESOURCES_WORDS.backToDocuments}
          </LinkButton>
        }
      >
        {RESOURCES_WORDS.noSuchFolder}
      </EmptyLine>
    );
  } else if (place === undefined && isResourcesDayOne(data.index)) {
    body = <ResourcesEmpty viewer={data.viewer} />;
  } else {
    const list =
      minutesList &&
      place &&
      isMinutesPlace(place) &&
      selectingAt !== place.key ? (
        <>
          <ActiveFilterChips filters={minutesFilters} />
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
            onNew={
              mayStartMinutes ? () => router.push(NEW_MINUTES_PATH) : undefined
            }
            onUpload={mayUpload ? upload : undefined}
            onOpenPlace={open}
          />
        </>
      ) : query.trim() ? (
        <ResourcesSearch
          index={data.index}
          library={library}
          place={place ?? null}
          query={query}
          menu={menu}
          onClear={() => setTyped("")}
        />
      ) : place ? (
        <ResourcesPlaceList
          place={place}
          data={data}
          menu={menu}
          onOpenPlace={open}
          selecting={selectingAt === place.key}
          onDoneSelecting={() => setSelectingAt(null)}
        />
      ) : (
        <ResourcesTopView
          index={data.index}
          data={data}
          menu={menu}
          onOpenPlace={open}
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
            onOpenPlace={open}
            onSelect={() => setSelectingAt(place.key)}
          />
        ) : null}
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

  // Beside Upload: New folder, New minutes and Backwork's clean-up, for
  // whoever may (#7900). One is its own symbol button, more the "..." with
  // the clean-up last; never a menu of one.
  const headerActions = resourcesHeaderActions({
    view,
    manages: data.viewer.manages && !chatOnly,
    atTop: !place,
    inMinutes: !!place && isMinutesPlace(place),
    mayStartMinutes,
    backworkAdmin: backwork.admin && !chatOnly,
  });
  const headerShape = resourcesHeaderShape(headerActions);
  const runHeader = (action: ResourcesHeaderAction) => {
    if (action === "new-folder") menu.newFolder(null);
    else if (action === "new-minutes") router.push(NEW_MINUTES_PATH);
    else router.push(BACKWORK_CLEANUP_PATH);
  };
  // Opening the clean-up list is a read: its own writes wait out a
  // paid-write hold, each saying why (`backwork-cleanup.tsx`).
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
        label={RESOURCES_HEADER_LABELS[only]}
        word={only === "clean-up" ? BACKWORK_WORDS.cleanUpTitle : undefined}
        onClick={() => runHeader(only)}
      >
        {HEADER_ICONS[only]}
      </IconButton>
    ) : null;

  return (
    <Pane>
      <PaneHeader
        title={page.title}
        views={
          views.length > 1 ? (
            <ViewSwitch
              label={RESOURCES_WORDS.views}
              views={resourcesViewOptions(views)}
              value={view}
              onChange={setView}
            />
          ) : undefined
        }
        filter={
          view === "documents" && minutesList && minutesList.total > 0 ? (
            <FilterButton count={minutesFilter === "all" ? 0 : 1}>
              <FilterRowsBody filters={minutesFilters} />
            </FilterButton>
          ) : undefined
        }
        panes={
          view === "documents" || headerShape === "button" ? (
            <>
              {headerShape === "button" ? headerButton : null}
              {view === "documents" ? (
                <DriveStatusButton enabled={data.viewer.manages} />
              ) : null}
            </>
          ) : undefined
        }
        more={headerShape === "menu" ? headerMenu : undefined}
        action={
          view === "backwork" ? (
            uploadBackwork ? (
              <Button variant="main" unmet={hold} onClick={uploadBackwork}>
                {BACKWORK_WORDS.upload}
              </Button>
            ) : undefined
          ) : mayUpload ? (
            <Button variant="main" onClick={upload}>
              {RESOURCES_WORDS.upload}
            </Button>
          ) : undefined
        }
        onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody
        keep={view === "backwork" ? "backwork" : `resources:${placeAddress}`}
      >
        <ReadOnlyRow />
        {body}
      </PaneBody>
      {menu.dialogs}
    </Pane>
  );
}
