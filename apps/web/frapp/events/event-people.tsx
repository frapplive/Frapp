"use client";

import { useState } from "react";
import { EVENT_PEOPLE_SHOWN, useMemberDisplayNames } from "@repo/hooks";
import {
  EVENT_PAGE_WORDS,
  filterEventPeople,
  type EventPage,
  type EventPeopleFilter,
} from "@repo/hooks/event-page";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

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
  const [filter, setFilter] = useState<EventPeopleFilter>("all");
  const [open, setOpen] = useState(false);
  const people = page.people;

  if (!people && page.peopleFailed) {
    return (
      <ErrorCard
        title={EVENT_PAGE_WORDS.peopleFailed}
        retrying={page.peopleFailed.retrying}
        onRetry={page.peopleFailed.retry}
      />
    );
  }
  if (!people) {
    return (
      <Skeleton label={EVENT_PAGE_WORDS.whosComing}>
        <SkeletonRow />
        <SkeletonRow />
      </Skeleton>
    );
  }

  const roster = people.kind === "roster";
  const shown = roster ? filterEventPeople(people.rows, filter) : people.rows;
  const visible = open ? shown : shown.slice(0, EVENT_PEOPLE_SHOWN);
  const options = [
    { value: "all", label: EVENT_PAGE_WORDS.all, count: people.rows.length },
    {
      value: "here",
      label: EVENT_PAGE_WORDS.hereFilter(page.phase),
      count: filterEventPeople(people.rows, "here").length,
    },
    {
      value: "not_here",
      label: EVENT_PAGE_WORDS.notHereFilter(page.phase),
      count: filterEventPeople(people.rows, "not_here").length,
    },
  ] as const;

  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={roster ? EVENT_PAGE_WORDS.people : EVENT_PAGE_WORDS.whosComing}
        count={people.count}
        action={
          roster ? (
            <Choice<EventPeopleFilter>
              label={EVENT_PAGE_WORDS.peopleViews}
              options={options}
              value={filter}
              onChange={(next) => {
                setFilter(next);
                setOpen(false);
              }}
            />
          ) : undefined
        }
      />
      {shown.length === 0 ? (
        <EmptyLine>
          {roster ? EVENT_PAGE_WORDS.nobodyHere : EVENT_PAGE_WORDS.nobodyYet}
        </EmptyLine>
      ) : (
        <Group>
          {visible.map((person) => (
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
            />
          ))}
          {shown.length > EVENT_PEOPLE_SHOWN ? (
            <div className="fr:border-t fr:border-line fr:px-control-inset fr:py-3">
              <LinkButton onClick={() => setOpen(!open)}>
                {open
                  ? EVENT_PAGE_WORDS.showFewer
                  : EVENT_PAGE_WORDS.showAll(shown.length)}
              </LinkButton>
            </div>
          ) : null}
        </Group>
      )}
    </section>
  );
}
