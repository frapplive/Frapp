import { useState } from "react";
import {
  EVENT_PAGE_WORDS,
  filterEventPeople,
  type EventPage,
  type EventPagePerson,
  type EventPeopleFilter,
} from "./event-page";
import { EVENT_PEOPLE_SHOWN } from "./event-roster";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The event page's People list above its drawing, for web's and the
 * phone's `frapp/events/event-people.tsx`: the organizer's roster once
 * check-in opens, by All, Here and Not here (Here counts Late; the excused
 * are neither), or Who's coming for everyone else; the first eight, then
 * "Show all N". `null` while the list loads (or failed: `page.peopleFailed`).
 */
export function useEventPeopleList(page: Ready): {
  roster: boolean;
  title: string;
  /** "50 required", or "12 people". */
  count: string;
  /** The switch's three choices, each with how many it holds. */
  options: readonly [
    { value: "all"; label: string; count: number },
    { value: "here"; label: string; count: number },
    { value: "not_here"; label: string; count: number },
  ];
  filter: EventPeopleFilter;
  /** A new choice starts its list folded again. */
  choose: (filter: EventPeopleFilter) => void;
  /** Everyone the choice holds; `visible` is what shows of them. */
  shown: EventPagePerson[];
  visible: EventPagePerson[];
  emptyLine: string;
  /** Show all N or Show fewer, or null while the list shows whole. */
  moreLabel: string | null;
  toggleMore: () => void;
} | null {
  const [filter, setFilter] = useState<EventPeopleFilter>("all");
  const [open, setOpen] = useState(false);
  const people = page.people;
  if (!people) return null;

  const roster = people.kind === "roster";
  const shown = roster ? filterEventPeople(people.rows, filter) : people.rows;
  return {
    roster,
    title: roster ? EVENT_PAGE_WORDS.people : EVENT_PAGE_WORDS.whosComing,
    count: people.count,
    options: [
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
    ],
    filter,
    choose: (next) => {
      setFilter(next);
      setOpen(false);
    },
    shown,
    visible: open ? shown : shown.slice(0, EVENT_PEOPLE_SHOWN),
    emptyLine: roster
      ? EVENT_PAGE_WORDS.nobodyHere
      : EVENT_PAGE_WORDS.nobodyYet,
    moreLabel:
      shown.length > EVENT_PEOPLE_SHOWN
        ? open
          ? EVENT_PAGE_WORDS.showFewer
          : EVENT_PAGE_WORDS.showAll(shown.length)
        : null,
    toggleMore: () => setOpen(!open),
  };
}
