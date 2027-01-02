"use client";

import { useLayoutEffect, useRef } from "react";
import {
  BACKWORK_UPLOAD_WORDS,
  FIRST_FILES_SHOWN,
  GROUPS_SHOWN,
  MINUTES_LIST_WORDS,
  RESOURCES_WORDS as WORDS,
  isResourcesDayOne,
  recentClasses,
  useBackworkClasses,
  useLastMeeting,
  useLastMeetingPlace,
  useNowDate,
  useResourcesTop,
  type BackworkLibrary,
  type ResourcesData,
  type ResourcesIndex,
  type ResourcesTopRow,
} from "@repo/hooks";
import { useKeptView } from "@repo/hooks/kept-view";
import {
  folderAdds,
  type ResourcesAdds,
} from "@repo/hooks/resources-page-model";
import { EMPTY_PLACES, NEW_ACTION_LABELS } from "@repo/validation";
import { AddButton } from "@repo/ui/web/add-button";
import { Group } from "@repo/ui/web/group";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonClassCards, SkeletonTicket } from "@repo/ui/web/skeleton";
import { useKeepLastMeeting } from "@/lib/shell-cache/use-kept-copy";
import { BackworkFailed } from "./backwork/backwork-failed";
import { ClassLink } from "./backwork/class-link";
import { BACKWORK_VIEW_PATH } from "./backwork/backwork-paths";
import { MeetingTicket } from "./meeting-ticket";
import type { useResourceMenu } from "./resource-menu";
import { placePath } from "./resource-paths";
import {
  AllRow,
  FolderHeading,
  ResourceFileRow,
  ResourceFolderRow,
} from "./resource-rows";
import { ResourcesTopBars, fileBars } from "./resources-bars";
import { ResourcesEmpty } from "./resources-empty";
import { Section, SectionLink } from "./section";
import { MeetingStack } from "@repo/ui/web/day-ticket";
import { ClassGrid } from "@repo/ui/web/class-card";

/** How many classes show here: two lines of them. */
const TOP_CLASSES_SHOWN = 6;

/**
 * Resources' own page, the phone's `resources/resources-top.tsx` in its
 * words and order: the last meeting and the classes someone added to last,
 * and beside them where there is room the files, what is pinned and loose
 * first and then each folder with the last few that changed in it.
 */
export function ResourcesTopView({
  index,
  data,
  menu,
  backwork,
  adds,
}: {
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** Null for a member with no Backwork. */
  backwork: BackworkLibrary | null;
  adds: ResourcesAdds;
}) {
  const now = useNowDate();
  const startsMinutes = adds.minutes.length > 0;
  const last = useLastMeetingPlace(
    useLastMeeting(index, now, { still: !data.index, writes: startsMinutes }),
    useKeepLastMeeting(),
    data.stuck,
  );
  const { row: meeting, place, tell } = last;
  const ticket = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // Nothing while the page is covered, as New covers it in a narrow window.
    const height = meeting ? ticket.current?.offsetHeight : 0;
    if (height) tell(height);
  });
  if (last.holds) return <ResourcesTopBars />;
  const files = (
    <Files
      index={index}
      data={data}
      menu={menu}
      meetingsApart={last.shown}
      adds={adds.files}
    />
  );
  if (!last.shown && !startsMinutes && !backwork) return files;
  return (
    <div className="fr:@container fr:shrink-0">
      <div className="fr:grid fr:grid-cols-1 fr:items-start fr:gap-7 fr:@two-up:grid-cols-2">
        <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-7">
          {last.shown || startsMinutes ? (
            <Section
              title={MINUTES_LIST_WORDS.lastMeeting}
              add={
                <AddButton
                  label={NEW_ACTION_LABELS.newMinutes}
                  adds={adds.minutes}
                />
              }
              action={
                last.all ? (
                  <SectionLink href={placePath(last.all)}>
                    {MINUTES_LIST_WORDS.allMeetings}
                  </SectionLink>
                ) : undefined
              }
            >
              {meeting ? (
                <div ref={ticket}>
                  <MeetingStack>
                    <MeetingTicket row={meeting} index={index} menu={menu} />
                  </MeetingStack>
                </div>
              ) : last.shown ? (
                <SkeletonTicket meeting height={place ?? undefined} />
              ) : last.failed ? (
                <ErrorCard
                  title={MINUTES_LIST_WORDS.cantLoad}
                  onRetry={last.reread}
                />
              ) : (
                <EmptyLine line={EMPTY_PLACES.minutes.line} />
              )}
            </Section>
          ) : null}
          {backwork ? (
            <TopBackwork backwork={backwork} adds={adds.backwork} />
          ) : null}
        </div>
        {files}
      </div>
    </div>
  );
}

/** The classes someone added to last, and the way to all of them. */
export function TopBackwork({
  backwork,
  adds,
}: {
  backwork: BackworkLibrary;
  adds: ResourcesAdds["backwork"];
}) {
  const classes = useBackworkClasses(backwork.rows);
  return (
    <Section
      title={WORDS.backwork}
      add={<AddButton label={BACKWORK_UPLOAD_WORDS.title} adds={adds} />}
      action={
        classes.length > 0 || !backwork.rows ? (
          <SectionLink href={BACKWORK_VIEW_PATH}>
            {WORDS.allClasses}
          </SectionLink>
        ) : undefined
      }
    >
      {backwork.failed ? (
        <BackworkFailed library={backwork} />
      ) : !backwork.rows ? (
        <SkeletonClassCards />
      ) : classes.length === 0 ? (
        <EmptyLine line={EMPTY_PLACES.backwork.line} />
      ) : (
        <ClassGrid>
          {recentClasses(classes, TOP_CLASSES_SHOWN).map((entry) => (
            <ClassLink key={entry.key} entry={entry} />
          ))}
        </ClassGrid>
      )}
    </Section>
  );
}

function Files({
  index,
  data,
  menu,
  meetingsApart,
  adds,
}: {
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** The last meeting is on the page, with the way to all of them. */
  meetingsApart: boolean;
  adds: ResourcesAdds["files"];
}) {
  const top = useResourcesTop(index, { still: !data.index, meetingsApart });
  const [allFirst, setAllFirst] = useKeptView("resources:first", false);
  const [allGroups, setAllGroups] = useKeptView("resources:folders", false);
  const first = allFirst ? top.first : top.first.slice(0, FIRST_FILES_SHOWN);
  const groups = allGroups ? top.groups : top.groups.slice(0, GROUPS_SHOWN);

  const rowOf = (row: ResourcesTopRow) =>
    row.type === "folder" ? (
      <ResourceFolderRow
        key={`folder-${row.place.key}`}
        place={row.place}
        audience={data.audience}
        pinned={row.pinned}
        entries={menu.folderEntries(row.place)}
      />
    ) : (
      <ResourceFileRow
        key={`file-${row.doc.id}`}
        doc={row.doc}
        where={row.where}
        pinned={row.pinned}
        entries={menu.fileEntries(index, row.doc)}
        onOpen={() => menu.openFile(row.doc)}
      />
    );
  const starred = top.starred.length + top.starredComing;
  const nothing = first.length + starred + groups.length === 0;
  const headed = first.length + groups.length + adds.length > 0;
  if (nothing && !headed && !isResourcesDayOne(index)) return null;
  // With nothing pinned or loose the first folder is right under the word.
  return (
    <div className="fr:flex fr:min-w-0 fr:shrink-0 fr:flex-col fr:gap-3">
      {headed ? (
        <Section
          title={WORDS.files}
          count={top.count || undefined}
          add={<AddButton label={WORDS.addFiles} adds={adds} />}
        >
          {first.length > 0 ? (
            <Group>
              {first.map(rowOf)}
              {first.length < top.first.length ? (
                <AllRow
                  track="Show all files in Resources"
                  words={WORDS.showAll(top.first.length)}
                  onOpen={() => setAllFirst(true)}
                />
              ) : null}
            </Group>
          ) : null}
        </Section>
      ) : null}
      {nothing ? <ResourcesEmpty viewer={data.viewer} /> : null}
      {starred > 0 ? (
        <Section title={WORDS.starred} count={starred}>
          <Group>
            {top.starred.map(rowOf)}
            {fileBars(top.starredComing)}
          </Group>
        </Section>
      ) : null}
      {groups.map(({ place, pinned, files, all }) => (
        <div key={place.key}>
          <FolderHeading
            place={place}
            audience={data.audience}
            pinned={pinned}
            entries={menu.folderEntries(place)}
            add={folderAdds(place, data, menu.uploadTo)}
          />
          {files.length > 0 ? (
            <Group>
              {files.map(({ doc, where }) => (
                <ResourceFileRow
                  key={doc.id}
                  doc={doc}
                  where={where}
                  entries={menu.fileEntries(index, doc)}
                  onOpen={() => menu.openFile(doc)}
                />
              ))}
              {all !== null ? (
                <AllRow
                  track="Show all files in a folder"
                  words={WORDS.showAll(all)}
                  href={placePath(place)}
                />
              ) : null}
            </Group>
          ) : null}
        </div>
      ))}
      {groups.length < top.groups.length ? (
        <div className="fr:flex fr:self-start">
          <LinkButton
            label={WORDS.showAllFolders(top.groups.length)}
            track="Show all folders"
            onClick={() => setAllGroups(true)}
          />
        </div>
      ) : null}
    </div>
  );
}
