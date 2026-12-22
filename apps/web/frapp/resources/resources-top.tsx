"use client";

import { useMemo } from "react";
import {
  CHANGED_LATELY_SHOWN,
  RESOURCES_WORDS,
  burstTitle,
  changedRowWhen,
  FILE_KIND_WORD,
  resourceFileMeta,
  resourcesTop,
  documentChangedAt,
  useDocumentStars,
  useNowDate,
  type ResourcesData,
  type ResourcesIndex,
} from "@repo/hooks";
import { fileKind } from "@repo/hooks/document-library";
import { useKeptView } from "@repo/hooks/kept-view";
import { formatChangedDay } from "@repo/formatting";
import { Group } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import type { useResourceMenu } from "./resource-menu";
import { FileLead, ResourceRow } from "./resource-rows";
import { ResourceFolderRow } from "./resources-place";

/**
 * The top of Documents (R4Docs): Pinned, your own Starred, then Changed
 * lately with Show all, then the first level's folders, each saying how much it holds and
 * who sees it, and any file that sits at the top. A burst of uploads to one
 * folder is one row that opens the folder. Minutes is a folder row like the
 * others, which opens on its dated list (R7Find, `resources-minutes.tsx`).
 */
export function ResourcesTopView({
  index,
  data,
  menu,
  onOpenPlace,
}: {
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  onOpenPlace: (key: string) => void;
}) {
  const now = useNowDate();
  const stars = useDocumentStars().data;
  const top = useMemo(
    () => resourcesTop(index, now, stars),
    [index, now, stars],
  );
  const [allChanged, setAllChanged] = useKeptView("resources:changed", false);
  const changed = allChanged
    ? top.changed
    : top.changed.slice(0, CHANGED_LATELY_SHOWN);

  return (
    <>
      {(
        [
          ["pinned", RESOURCES_WORDS.pinned, top.pinned],
          ["starred", RESOURCES_WORDS.starred, top.starred],
        ] as const
      ).map(([key, title, rows]) =>
        rows.length > 0 ? (
          <section
            key={key}
            className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1"
          >
            <SectionHeader title={title} count={rows.length} />
            <Group>
              {rows.map((row) =>
                row.type === "folder" ? (
                  <ResourceFolderRow
                    key={`folder-${row.place.key}`}
                    place={row.place}
                    audience={data.audience}
                    menu={menu}
                    onOpenPlace={onOpenPlace}
                    now={now}
                  />
                ) : (
                  <ResourceRow
                    key={`file-${row.doc.id}`}
                    entries={menu.fileEntries(index, row.doc)}
                    lead={<FileLead doc={row.doc} />}
                    title={row.doc.title}
                    meta={resourceFileMeta(fileKind(row.doc), row.where)}
                    onOpen={() => menu.openFile(row.doc)}
                  />
                ),
              )}
            </Group>
          </section>
        ) : null,
      )}

      {top.changed.length > 0 ? (
        <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
          <SectionHeader
            title={RESOURCES_WORDS.changedLately}
            action={
              top.changed.length > CHANGED_LATELY_SHOWN ? (
                <LinkButton
                  track="resources-top: show fewer"
                  onClick={() => setAllChanged(!allChanged)}
                >
                  {allChanged
                    ? RESOURCES_WORDS.showFewer
                    : RESOURCES_WORDS.showAll(top.changed.length)}
                </LinkButton>
              ) : undefined
            }
          />
          <Group>
            {changed.map((row) =>
              row.type === "file" ? (
                <ResourceRow
                  key={`file-${row.doc.id}`}
                  entries={menu.fileEntries(index, row.doc)}
                  lead={<FileLead doc={row.doc} kind={row.kind} />}
                  title={row.doc.title}
                  meta={resourceFileMeta(row.kind, row.where)}
                  when={changedRowWhen(row, now)}
                  onOpen={() => menu.openFile(row.doc)}
                />
              ) : (
                <ResourceRow
                  key={`burst-${row.folderKey}-${row.kind}-${row.changedAt}`}
                  entries={[]}
                  lead={<FileLead doc={row.docs[0]!} kind={row.kind} />}
                  title={burstTitle(row)}
                  meta={row.where}
                  when={changedRowWhen(row, now)}
                  arrow
                  onOpen={() => onOpenPlace(row.folderKey)}
                />
              ),
            )}
          </Group>
        </section>
      ) : null}

      {top.folders.length > 0 ? (
        <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
          <SectionHeader
            title={RESOURCES_WORDS.folders}
            count={top.folders.length}
          />
          <Group>
            {top.folders.map((place) => (
              <ResourceFolderRow
                key={place.key}
                place={place}
                audience={data.audience}
                menu={menu}
                onOpenPlace={onOpenPlace}
                now={now}
              />
            ))}
          </Group>
        </section>
      ) : null}

      {top.files.length > 0 ? (
        <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
          <SectionHeader
            title={RESOURCES_WORDS.files}
            count={top.files.length}
          />
          <Group>
            {top.files.map((doc) => (
              <ResourceRow
                key={doc.id}
                entries={menu.fileEntries(index, doc)}
                lead={<FileLead doc={doc} />}
                title={doc.title}
                meta={FILE_KIND_WORD[fileKind(doc)]}
                when={formatChangedDay(documentChangedAt(doc), now)}
                onOpen={() => menu.openFile(doc)}
              />
            ))}
          </Group>
        </section>
      ) : null}
    </>
  );
}
