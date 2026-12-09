"use client";

import { FolderPlus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import {
  RESOURCES_WORDS,
  isResourcesDayOne,
  placeFromParam,
  useResourceSearchLibrary,
  useResourcesData,
} from "@repo/hooks";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { Button } from "../ui/button";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { ViewSwitch } from "../ui/segments";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { FolderAccessPane, FileAccessPane } from "./resource-access";
import { useResourceMenu } from "./resource-menu";
import { ResourceFile } from "./resource-file";
import { folderPath, uploadPath } from "./resource-paths";
import { ResourceUploadPane } from "./resource-upload";
import { DriveStatusButton } from "./drive-status";
import { ResourcesEmpty } from "./resources-empty";
import { ResourcesPlaceHead, ResourcesPlaceList } from "./resources-place";
import { ResourcesSearch, ResourcesSearchField } from "./resources-search";
import { ResourcesTopView } from "./resources-top";

type ResourcesView = "documents" | "backwork";

const VIEWS = [
  { value: "documents", label: RESOURCES_WORDS.documents },
  { value: "backwork", label: RESOURCES_WORDS.backwork },
] as const satisfies readonly { value: ResourcesView; label: string }[];

/**
 * Resources in the new look (3C2 to 3C5, #7294 to #7297; boards R4Docs,
 * R4Folder, R4Inside, R4Search, R4Menus, R4Empty), at `/documents`.
 * Documents and Backwork in the header (Backwork's own list is 3C12), and
 * Upload for whoever may add a file.
 *
 * The body is the top of Documents (Pinned, Changed lately, the first
 * level's folders), or a place you stepped into, with the path across the
 * top as links; a search, from the field over either, replaces it with the
 * files that match. Stepping in pushes `?folder=<key>`, so Back steps out.
 * What each part lists is worked out once for web and the phone
 * (`@repo/hooks/resources-view`).
 *
 * `?document=<id>` opens that file in the pane instead (3C7, #7299;
 * `resource-file.tsx`), the address a file's Copy link and a Frapp link to
 * it already name. `?panel=upload` turns the pane into Upload over the
 * place (3C6, #7298), and `?access=<id>` into a folder's Who can see and
 * edit or a file's Who can see (3C9, #7301): the addresses today's page
 * opens the same jobs at. The Drive symbol beside the title is 3C11's
 * (#7303).
 */
export function ResourcesPage() {
  const router = useRouter();
  const params = useSearchParams();
  const page = shellPage(PLACE_PATHS.resources);
  const data = useResourcesData();
  const folderParam = params.get(WEB_ADDRESS_PARAMS.documents.folder);
  const place = data.index ? placeFromParam(data.index, folderParam) : undefined;
  const fileParam = params.get(WEB_ADDRESS_PARAMS.documents.document);
  const menu = useResourceMenu(data, place?.key ?? null, fileParam);
  const library = useResourceSearchLibrary(data.index);
  const [view, setView] = useState<ResourcesView>("documents");
  const panelParam = params.get(WEB_ADDRESS_PARAMS.documents.panel);
  const accessParam = params.get(WEB_ADDRESS_PARAMS.documents.access);
  // Select mode, for a Move of several files: the place it was turned on in.
  const [selectingAt, setSelectingAt] = useState<string | null>(null);

  // What is typed is the place's own: stepping somewhere else starts clean.
  const [typed, setTyped] = useState("");
  const [typedAt, setTypedAt] = useState(folderParam);
  if (typedAt !== folderParam) {
    setTypedAt(folderParam);
    setTyped("");
  }
  // 3C1 timed a search at 40 to 75 ms over 4,172 documents: the field keeps
  // up with the keys, and the list follows a moment behind.
  const query = useDeferredValue(typed);

  const mayUpload = data.viewer.uploads || data.viewer.manages;
  // A folder's address names it in full, as today's page does, so leaving
  // the preview (or a link opened without it) lands on the same folder; the
  // "…" row, which no name opens, goes by its key.
  const open = (key: string | null) => {
    const folder = key ? data.index?.byKey.get(key)?.folder : null;
    router.push(folderPath(folder?.name ?? key));
  };

  if (fileParam) {
    return <ResourceFile id={fileParam} data={data} menu={menu} />;
  }

  // Back from Upload or Who can see: the place it was opened over.
  const backToPlace = () => router.push(folderPath(folderParam));
  // Upload opens for whoever may add a file anywhere: Upload documents, or
  // Can edit in a folder (Upload here). It waits for the library, so the
  // folder it stood in is the one it opens on.
  const mayAddSomewhere =
    mayUpload || (data.folderRows ?? []).some((row) => row.my_can_add);
  if (panelParam === "upload" && mayAddSomewhere && data.index) {
    return (
      <ResourceUploadPane
        data={data}
        folder={place?.folder?.name ?? null}
        onBack={backToPlace}
      />
    );
  }
  if (accessParam && data.index) {
    const accessFolder = data.folderRows?.find((row) => row.id === accessParam);
    if (accessFolder && accessFolder.my_level === "manage") {
      return (
        <FolderAccessPane folder={accessFolder} data={data} onBack={backToPlace} />
      );
    }
    const accessDoc = data.index.documents.find((doc) => doc.id === accessParam);
    if (accessDoc) {
      return <FileAccessPane doc={accessDoc} onBack={backToPlace} />;
    }
  }

  let body;
  if (view === "backwork") {
    body = <EmptyLine>{RESOURCES_WORDS.backworkSoon}</EmptyLine>;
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
    body = (
      <Skeleton label={RESOURCES_WORDS.loading}>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
      </Skeleton>
    );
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
    body = <ResourcesEmpty viewer={data.viewer} menu={menu} />;
  } else {
    const list = query.trim() ? (
      <ResourcesSearch
        index={data.index}
        library={library}
        place={place ?? null}
        query={query}
        menu={menu}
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

  return (
    <Pane>
      <PaneHeader
        title={page.title}
        views={
          <ViewSwitch
            label={RESOURCES_WORDS.views}
            views={VIEWS}
            value={view}
            onChange={setView}
          />
        }
        panes={<DriveStatusButton enabled={data.viewer.manages} />}
        more={
          data.viewer.manages && !place && view === "documents"
            ? [
                {
                  label: RESOURCES_WORDS.newFolder,
                  icon: <FolderPlus />,
                  onSelect: () => menu.newFolder(null),
                },
              ]
            : undefined
        }
        action={
          mayUpload ? (
            <Button
              variant="main"
              onClick={() =>
                router.push(uploadPath(place?.folder?.name ?? folderParam))
              }
            >
              {RESOURCES_WORDS.upload}
            </Button>
          ) : undefined
        }
        onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>{body}</PaneBody>
      {menu.dialogs}
    </Pane>
  );
}
