"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  FILE_KIND_WORD,
  MINUTES_LIST_WORDS,
  documentChangedAt,
  minutesOpeningWebHref,
  minutesRowOpening,
  useNowDate,
  type MinutesList,
  type MinutesListRow,
  type ResourcesData,
  type ResourcesIndex,
  type MinutesReads,
  RESOURCES_WORDS,
} from "@repo/hooks";
import { fileKind } from "@repo/hooks/document-library";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { formatChangedDay } from "@repo/formatting";
import {
  eventWebHref,
  minutesEditorWebHref,
  MEETING_NOTES_COPY,
} from "@repo/validation";
import { Button } from "../ui/button";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { Group } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { errorToast } from "../ui/toast";
import type { useResourceMenu } from "./resource-menu";
import { DriveMark, FileLead, ResourceRow } from "./resource-rows";
import { ResourceFolderRow } from "./resources-place";

/**
 * Resources › Minutes as one dated list (3C10 + 3B10, #7302 and #7284;
 * board R7Find): Not posted yet, then Posted, each newest meeting first
 * with the day in its title, then whatever else sits in the folder. The
 * list is worked out once for web and the phone
 * (`@repo/hooks/resources-minutes`); its filter is the header's Filter and
 * its search the field over it, both on `resources-page.tsx`.
 *
 * Posted minutes open on their meeting's page (3B2) and keep Resources' one
 * menu; a draft opens in the one-page editor (3B6); a meeting with none
 * yet opens its page, and Write minutes starts them there and then, as
 * Activity's Minutes run does.
 */
export function ResourcesMinutes({
  list,
  index,
  data,
  menu,
  filtered,
  onClearFilter,
  reads,
  onNew,
  onUpload,
  onOpenPlace,
  reread,
}: {
  list: MinutesList;
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** A search or a filter is narrowing the list. */
  filtered: boolean;
  onClearFilter: () => void;
  /** Whether drafts and minutes to write are read yet. */
  reads: MinutesReads;
  /** New minutes, for someone who may start some. */
  onNew?: () => void;
  /** Upload into this folder, for someone who may. */
  onUpload?: () => void;
  onOpenPlace: (key: string) => void;
  /** Reads the list again: Write minutes found them already started. */
  reread: () => void;
}) {
  const now = useNowDate();
  const router = useRouter();
  const minutes = useStartMinutes();
  const [starting, setStarting] = useState<string | null>(null);

  // One start at a time, as Activity's Minutes run: a second press while
  // one is out would start a second set of minutes.
  const write = async (row: Extract<MinutesListRow, { kind: "to-write" }>) => {
    if (starting) return;
    setStarting(row.key);
    try {
      const started = await minutes.start({ kind: "event", event: row.event });
      router.push(minutesEditorWebHref(started.id));
    } catch (error) {
      // Someone else started them: read again, and the offer leaves.
      if (error instanceof MinutesStartError && error.alreadyStarted) reread();
      errorToast({
        line:
          error instanceof MinutesStartError
            ? error.message
            : failureLine(error, MEETING_NOTES_COPY.startFailed),
        track: "resources-minutes: message",
      });
    } finally {
      setStarting(null);
    }
  };

  const rowOf = (row: MinutesListRow) => {
    if (row.kind === "to-write") {
      return (
        <ResourceRow
          key={row.key}
          entries={[]}
          lead={<FileLead doc={{ title: row.title }} kind="minutes" />}
          title={row.title}
          meta={row.meta}
          href={eventWebHref(row.event.id)}
          action={
            <Button
              size="small"
              variant="main"
              pending={starting === row.key}
              onClick={() => void write(row)}
            >
              {MINUTES_LIST_WORDS.writeMinutes}
            </Button>
          }
        />
      );
    }
    return (
      <ResourceRow
        key={row.key}
        entries={row.kind === "posted" ? menu.fileEntries(index, row.doc) : []}
        lead={<FileLead doc={{ title: row.title }} kind="minutes" />}
        title={row.title}
        meta={row.meta}
        detail={row.gist}
        href={minutesOpeningWebHref(minutesRowOpening(row))}
      />
    );
  };

  const shown =
    list.notPosted.length +
    list.posted.length +
    list.series.length +
    list.folders.length +
    list.files.length;
  return (
    <>
      {shown > 0 ? null : filtered ? (
        <NothingFound
          query=""
          line={MINUTES_LIST_WORDS.noMatches}
          label={MINUTES_LIST_WORDS.clearFilter}
          onClear={onClearFilter}
        />
      ) : reads === "failed" ? (
        <ErrorCard title={MINUTES_LIST_WORDS.cantLoad} onRetry={reread} />
      ) : reads === "waiting" ? (
        <Skeleton label={MINUTES_LIST_WORDS.loading}>
          <Group>
            <SkeletonRow lead="thing" />
            <SkeletonRow lead="thing" />
          </Group>
        </Skeleton>
      ) : (
        <EmptyPlace
          place="minutes"
          onAdd={onNew}
          also={
            // New minutes takes the header's place, where Upload was.
            onNew && onUpload ? (
              <Button onClick={onUpload}>{RESOURCES_WORDS.upload}</Button>
            ) : undefined
          }
        />
      )}

      {list.notPosted.length > 0 ? (
        <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
          <SectionHeader
            title={MINUTES_LIST_WORDS.notPosted}
            count={list.notPosted.length}
          />
          <Group>{list.notPosted.map(rowOf)}</Group>
        </section>
      ) : null}

      {list.posted.length > 0 ? (
        <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
          <SectionHeader
            title={MINUTES_LIST_WORDS.posted}
            count={list.posted.length}
          />
          <Group>{list.posted.map(rowOf)}</Group>
        </section>
      ) : null}

      {/* Each series folder keeps its row and its menu (rename, who can
          see), and opens the list for that series alone. */}
      {list.series.length > 0 ? (
        <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
          <SectionHeader
            title={MINUTES_LIST_WORDS.series}
            count={list.series.length}
          />
          <Group>
            {list.series.map((place) => (
              <ResourceFolderRow
                key={place.key}
                place={place}
                audience={data.audience}
                showAudience={false}
                menu={menu}
                onOpenPlace={onOpenPlace}
                now={now}
              />
            ))}
          </Group>
        </section>
      ) : null}

      {/* Whatever else is in the folder, so nothing in it disappears. */}
      {list.folders.length > 0 ? (
        <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
          <SectionHeader
            title={MINUTES_LIST_WORDS.folders}
            count={list.folders.length}
          />
          <Group>
            {list.folders.map((place) => (
              <ResourceFolderRow
                key={place.key}
                place={place}
                audience={data.audience}
                showAudience={false}
                menu={menu}
                onOpenPlace={onOpenPlace}
                now={now}
              />
            ))}
          </Group>
        </section>
      ) : null}

      {list.files.length > 0 ? (
        <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
          <SectionHeader
            title={MINUTES_LIST_WORDS.files}
            count={list.files.length}
          />
          <Group>
            {list.files.map((doc) => (
              <ResourceRow
                key={doc.id}
                entries={menu.fileEntries(index, doc)}
                lead={<FileLead doc={doc} />}
                title={doc.title}
                titleMark={doc.drive_file_id ? <DriveMark /> : undefined}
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
