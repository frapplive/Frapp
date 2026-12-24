"use client";

import { useMemberDisplayNames } from "@repo/hooks";
import {
  EVENT_PAGE_WORDS,
  eventPersonStatus,
  type EventPage,
} from "@repo/hooks/event-page";
import { useEventPeopleList } from "@repo/hooks/event-people-view";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The event's people (R3Event). The organizer, once check-in opens, gets
 * "People · 50 required" with All, Here and Not here (Here counts Late; the
 * excused are neither); everyone else, and the organizer before it opens,
 * gets Who's coming (`spec/behavior/events.md` § Event page). The first
 * eight show, then "Show all N".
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
      <SectionHeader
        title={list.title}
        count={list.count}
        // The switch goes under the title where the pane is narrow.
        className={list.roster ? "fr:flex-wrap" : undefined}
        action={
          list.roster ? (
            <Choice
              label={EVENT_PAGE_WORDS.peopleViews}
              options={list.options}
              value={list.filter}
              onChange={list.choose}
            />
          ) : undefined
        }
      />
      {list.shown.length === 0 ? (
        <EmptyLine>{list.emptyLine}</EmptyLine>
      ) : (
        <Group>
          {list.visible.map((person) => {
            // Each person's mark as its symbol and word (#7897), never a
            // sentence: Here, Late, Excused, and after it Didn't come.
            const mark = page.people
              ? eventPersonStatus(person, page.phase, page.people.kind)
              : null;
            return (
              <Row
                key={person.userId}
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
                track="event-people: more label"
                onClick={list.toggleMore}
              >
                {list.moreLabel}
              </LinkButton>
            </div>
          ) : null}
        </Group>
      )}
    </section>
  );
}
