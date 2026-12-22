"use client";

import { useMemo } from "react";
import {
  RESOURCES_WORDS,
  SEARCH_SHOWN,
  resourceFileMeta,
  searchResources,
  useNowDate,
  type ResourceDocumentRow,
  type ResourcesIndex,
  type ResourcesPlace,
} from "@repo/hooks";
import type { LibraryDocument } from "@repo/hooks/document-library";
import { useKeptView } from "@repo/hooks/kept-view";
import { formatChangedDay } from "@repo/formatting";
import { nothingForLine } from "@repo/validation";
import { SearchField } from "../ui/field";
import { Group } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import type { useResourceMenu } from "./resource-menu";
import { FileLead, ResourceRow } from "./resource-rows";

/**
 * The field over Documents and over a place (R4Docs, R4Folder): it says
 * how much it searches at the top, and where inside a place.
 */
export function ResourcesSearchField({
  index,
  place,
  value,
  onChange,
}: {
  index: ResourcesIndex;
  place: ResourcesPlace | null;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <SearchField
      // The pane's body is a column that scrolls: the field keeps its height.
      className="fr:shrink-0"
      value={value}
      onChange={onChange}
      placeholder={
        place
          ? RESOURCES_WORDS.searchIn(place.label)
          : RESOURCES_WORDS.searchAll(index.documents.length)
      }
    />
  );
}

/**
 * A search (R4Search, 3C4 #7296): every file that matches, newest change
 * first, each saying what it is, where it lives and when it last changed,
 * "because titles like BUDGET and Rush Budget repeat". Inside a place it
 * looks through that place and everything in it. The first seven show,
 * then Show all.
 */
export function ResourcesSearch({
  index,
  library,
  place,
  query,
  menu,
}: {
  index: ResourcesIndex;
  library: readonly LibraryDocument<ResourceDocumentRow>[] | null;
  place: ResourcesPlace | null;
  query: string;
  menu: ReturnType<typeof useResourceMenu>;
}) {
  const now = useNowDate();
  // Show all holds for the search it was pressed on.
  const search = `${place?.key ?? ""}\u0000${query.trim()}`;
  const [allFor, setAllFor] = useKeptView<string | null>("resources:all", null);
  // Once per query, not per render: a search over a library of thousands
  // takes tens of milliseconds, and the field's keys must not wait on it.
  const rows = useMemo(
    () => (library ? searchResources(index, library, query, place) : []),
    [index, library, query, place],
  );
  if (rows.length === 0) {
    return <EmptyLine>{nothingForLine(query.trim())}</EmptyLine>;
  }
  const shown = allFor === search ? rows : rows.slice(0, SEARCH_SHOWN);
  return (
    <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
      <SectionHeader
        title={RESOURCES_WORDS.resultCount(rows.length)}
        count={RESOURCES_WORDS.newestFirst}
      />
      <Group>
        {shown.map((row) => (
          <ResourceRow
            key={row.doc.id}
            entries={menu.fileEntries(index, row.doc)}
            lead={<FileLead doc={row.doc} kind={row.kind} />}
            title={row.doc.title}
            meta={resourceFileMeta(row.kind, row.where)}
            when={formatChangedDay(row.changedAt, now)}
            onOpen={() => menu.openFile(row.doc)}
          />
        ))}
        {rows.length > shown.length ? (
          <EmptyLine
            className="fr:border-t fr:border-line"
            action={
              <LinkButton
                track="resources-search: show all"
                onClick={() => setAllFor(search)}
              >
                {RESOURCES_WORDS.showAll(rows.length)}
              </LinkButton>
            }
          >
            {null}
          </EmptyLine>
        ) : null}
      </Group>
    </section>
  );
}
