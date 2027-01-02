"use client";

import { useMemberDisplayNames } from "@repo/hooks";
import {
  EVENT_PAGE_WORDS,
  eventPersonStatus,
  type EventPage,
} from "@repo/hooks/event-page";
import { useEventPeopleList } from "@repo/hooks/event-people-view";
import { Face } from "@repo/ui/web/face";
import { Group } from "@repo/ui/web/group";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { Choice } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { PersonRow } from "./person-press";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The event's people (R3Event). The organizer, once check-in opens, gets
 * "People · 50 required" with All, Here and Absent (Here counts Late; the
 * excused are neither); everyone else, and the organizer before it opens,
 * gets Who's coming. The first eight show, then "Show all N".
 */
export function EventPeople({ page }: { page: Ready }) {
  const { avatarTintFor } = useMemberDisplayNames();
  const list = useEventPeopleList(page);

  if (!list && page.peopleFailed) {
    return (
      <ErrorCard
        title={EVENT_PAGE_WORDS.peopleFailed}
        retrying={page.peopleFailed.retrying}
        onRetry={page.peopleFailed.retry}
      />
    );
  }
  if (!list) {
    return (
      <Skeleton label={EVENT_PAGE_WORDS.whosComing}>
        <SkeletonRow />
        <SkeletonRow />
      </Skeleton>
    );
  }

  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      {/* The switch goes under the title where the pane is narrow. */}
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-2">
        <SectionHeader title={list.title} count={list.count} />
        {list.roster ? (
          <div className="fr:ml-auto">
            <Choice
              label={EVENT_PAGE_WORDS.peopleViews}
              options={list.options}
              value={list.filter}
              onChange={list.choose}
            />
          </div>
        ) : null}
      </div>
      {list.shown.length === 0 ? (
        <EmptyLine line={list.emptyLine} />
      ) : (
        <Group>
          {list.visible.map((person) => {
            // Each person's mark as its symbol and word (#7897), never a
            // sentence: Here, Late, Excused, and after it Didn't come.
            const mark = page.people
              ? eventPersonStatus(person, page.phase, page.people.kind)
              : null;
            return (
              <PersonRow
                key={person.userId}
                userId={person.userId}
                lead={
                  <Face
                    name={person.name}
                    src={person.avatarUrl}
                    tint={avatarTintFor(person.userId)}
                  />
                }
                title={person.name}
                trailing={
                  mark ? (
                    <StatusSymbol status={mark.status} word={mark.word} />
                  ) : undefined
                }
              />
            );
          })}
          {list.moreLabel ? (
            <div className="fr:border-t fr:border-line fr:px-control-inset fr:py-3">
              <LinkButton
                label={list.moreLabel}
                track="event-people: more label"
                onClick={list.toggleMore}
              />
            </div>
          ) : null}
        </Group>
      )}
    </section>
  );
}
