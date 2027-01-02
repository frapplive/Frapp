"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useKeptShowAll } from "@repo/hooks/kept-view";
import { useState } from "react";
import {
  MINUTES_LIST_WORDS as WORDS,
  MINUTES_SHOWN,
  RESOURCES_WORDS,
  minutesMonths,
  useNowDate,
  type MinutesList,
  type MinutesListRow,
  type MinutesReads,
  type ResourcesData,
  type ResourcesIndex,
  type ResourcesPlace,
} from "@repo/hooks";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { MEETING_NOTES_COPY, minutesEditorWebHref } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { Group } from "@repo/ui/web/group";
import { LinkButton } from "@repo/ui/web/link-button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonTicket } from "@repo/ui/web/skeleton";
import { errorToast } from "@repo/ui/web/toast";
import { MeetingTicket } from "./meeting-ticket";
import type { useResourceMenu } from "./resource-menu";
import { ResourceFileRow, ResourceFolderRow } from "./resource-rows";
import { Section } from "./section";
import { MeetingStack } from "@repo/ui/web/day-ticket";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * The chapter's meetings, the phone's `resources/resources-minutes.tsx` in
 * its words and order: what is being written, then each month's posted
 * minutes as tickets, then whatever else is in the folder, so nothing in it
 * disappears.
 */
export function ResourcesMinutes({
  place,
  list,
  index,
  data,
  menu,
  narrowed,
  onClearFilter,
  reads,
  reread,
  onNew,
  onUpload,
}: {
  place: ResourcesPlace;
  list: MinutesList;
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** What the search and the filter are set to, empty with neither. */
  narrowed: string;
  onClearFilter: () => void;
  /** Whether drafts and minutes to write are read yet. */
  reads: MinutesReads;
  /** Reads the list again: Write found them already started. */
  reread: () => void;
  /** New minutes, for someone who may start some. */
  onNew?: () => void;
  /** Upload into this folder, for someone who may. */
  onUpload?: () => void;
}) {
  const now = useNowDate();
  const router = useRouter();
  const minutes = useStartMinutes();
  const [starting, setStarting] = useState<string | null>(null);
  const [all, showAll] = useKeptShowAll(
    `resources:${place.key}:meetings`,
    narrowed,
  );

  // One start at a time: a second press while one is out would start a
  // second set of minutes.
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

  // Until its color is known no ticket is drawn, so none changes color.
  if (reads === "waiting") {
    return (
      <Skeleton
        label={WORDS.loading}
        className="fr:flex fr:max-w-ticket-column fr:flex-col fr:gap-2.5"
      >
        <SkeletonTicket meeting />
        <SkeletonTicket meeting />
      </Skeleton>
    );
  }
  const nothing =
    list.notPosted.length +
      list.posted.length +
      list.series.length +
      list.folders.length +
      list.files.length ===
    0;
  if (nothing) {
    return narrowed ? (
      <NothingFound
        query=""
        line={WORDS.noMatches}
        label={WORDS.clearFilter}
        onClear={onClearFilter}
      />
    ) : reads === "failed" ? (
      <ErrorCard title={WORDS.cantLoad} onRetry={reread} />
    ) : (
      <EmptyPlace
        place="minutes"
        onAdd={onNew}
        also={
          // New minutes takes the header's place, where Upload was.
          onNew && onUpload ? (
            <Button label={RESOURCES_WORDS.upload} onClick={onUpload} />
          ) : undefined
        }
      />
    );
  }

  const tickets = (rows: readonly MinutesListRow[]) => (
    <MeetingStack>
      {rows.map((row) => (
        <MeetingTicket
          key={row.key}
          row={row}
          index={index}
          menu={menu}
          writing={{ key: starting, start: (one) => void write(one) }}
        />
      ))}
    </MeetingStack>
  );
  const folders = (places: readonly ResourcesPlace[]) => (
    <Group>
      {places.map((inside) => (
        <ResourceFolderRow
          key={inside.key}
          place={inside}
          audience={data.audience}
          showAudience={false}
          entries={menu.folderEntries(inside)}
        />
      ))}
    </Group>
  );
  return (
    <div className="fr:flex fr:shrink-0 fr:flex-col fr:gap-6">
      {list.notPosted.length > 0 ? (
        <Section title={WORDS.beingWritten} count={list.notPosted.length}>
          {tickets(list.notPosted)}
        </Section>
      ) : null}
      {minutesMonths(
        list.posted,
        now,
        all ? list.posted.length : MINUTES_SHOWN,
      ).map(({ month, count, rows }) => (
        <Section key={month} title={month} count={count}>
          {tickets(rows)}
        </Section>
      ))}
      {!all && list.posted.length > MINUTES_SHOWN ? (
        <div className="fr:flex fr:self-start">
          <LinkButton
            label={WORDS.showAll(list.posted.length)}
            track="Show all meetings"
            onClick={showAll}
          />
        </div>
      ) : null}
      {/* Each series keeps its row and its menu (Rename, Permissions), and
          opens the list for that series alone. */}
      {list.series.length > 0 ? (
        <Section title={WORDS.series} count={list.series.length}>
          {folders(list.series)}
        </Section>
      ) : null}
      {list.folders.length > 0 ? (
        <Section title={WORDS.folders} count={list.folders.length}>
          {folders(list.folders)}
        </Section>
      ) : null}
      {list.files.length > 0 ? (
        <Section title={WORDS.files} count={list.files.length}>
          <Group>
            {list.files.map((doc) => (
              <ResourceFileRow
                key={doc.id}
                doc={doc}
                showDrive
                entries={menu.fileEntries(index, doc)}
                onOpen={() => menu.openFile(doc)}
              />
            ))}
          </Group>
        </Section>
      ) : null}
    </div>
  );
}
