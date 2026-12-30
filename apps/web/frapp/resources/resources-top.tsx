"use client";

import { useLayoutEffect, useRef } from "react";
import {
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
import { EMPTY_PLACES } from "@repo/validation";
import { Group } from "@repo/ui/web/group";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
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
}: {
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** Null for a member with no Backwork. */
  backwork: BackworkLibrary | null;
}) {
  const now = useNowDate();
  const last = useLastMeetingPlace(
    useLastMeeting(index, now, { still: !data.index }),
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
  const files = isResourcesDayOne(index) ? (
    <ResourcesEmpty viewer={data.viewer} />
  ) : (
    <Files index={index} data={data} menu={menu} meetingsApart={last.shown} />
  );
  if (!last.shown && !backwork) return files;
  return (
    <div className="fr:@container fr:shrink-0">
      <div className="fr:grid fr:grid-cols-1 fr:items-start fr:gap-7 fr:@two-up:grid-cols-2">
        <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-7">
          {last.shown ? (
            <Section
              title={MINUTES_LIST_WORDS.lastMeeting}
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
              ) : (
                <SkeletonTicket meeting height={place ?? undefined} />
              )}
            </Section>
          ) : null}
          {backwork ? <TopBackwork backwork={backwork} /> : null}
        </div>
        {files}
      </div>
    </div>
  );
}

/** The classes someone added to last, and the way to all of them. */
export function TopBackwork({ backwork }: { backwork: BackworkLibrary }) {
  const classes = useBackworkClasses(backwork.rows);
  return (
    <Section
      title={WORDS.backwork}
      action={
        <SectionLink href={BACKWORK_VIEW_PATH}>{WORDS.allClasses}</SectionLink>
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
}: {
  index: ResourcesIndex;
  data: ResourcesData;
  menu: ReturnType<typeof useResourceMenu>;
  /** The last meeting is on the page, with the way to all of them. */
  meetingsApart: boolean;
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
  if (first.length + starred + groups.length === 0) return null;
  // With nothing pinned or loose the first folder is right under the word.
  return (
    <div className="fr:flex fr:min-w-0 fr:shrink-0 fr:flex-col fr:gap-3">
      {first.length + groups.length > 0 ? (
        <Section title={WORDS.files} count={top.count || undefined}>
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
