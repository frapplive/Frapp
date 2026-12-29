import { cardFacts } from "@repo/chat-core/card-lines";
import { formatDayStub } from "@repo/formatting";
import { eventTimingFieldsOf } from "@repo/validation";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  councilCount,
  councilEventAsk,
  councilEventDone,
  councilEventEnd,
  councilEventTotal,
  councilEventWhen,
  councilShare,
  isCouncilOnly,
  type CouncilEventDetail,
} from "./council-events";
import { eventPageWhen } from "./event-page";

/**
 * One event on a council's calendar as its ticket, opened, on both apps: who
 * is here of the ones asked for while it is on, and its day with who came once
 * it is over. It isn't over while an officer still has check-in open.
 */
export function councilEventTicket(event: CouncilEventDetail, now: Date) {
  const { picture, color } = councilEventEnd(event.name);
  const over = councilEventDone(event, now);
  const councilOnly = isCouncilOnly(event);
  const ask = councilEventAsk(event, { named: true });
  const shared = {
    color,
    place: event.location?.trim() || null,
    labels: ask ? [{ word: ask, ink: "plain" as const }] : [],
    about: event.description?.trim() || null,
  };
  if (over) {
    return {
      over,
      ticket: {
        ...shared,
        day: formatDayStub(event.starts_at),
        when: councilEventWhen(event.starts_at, now),
        count: councilOnly || !event.check_in_used ? null : cameLine(event),
      },
    } as const;
  }
  const on = Date.parse(event.starts_at) <= now.getTime();
  const total = councilEventTotal(event);
  const when = eventPageWhen(
    {
      start_time: event.starts_at,
      end_time: event.ends_at,
      ...eventTimingFieldsOf({}),
    },
    now,
  );
  return {
    over,
    ticket: {
      ...shared,
      picture,
      day: when?.day,
      time: when?.time,
      count:
        councilOnly || !(on || event.check_in_used)
          ? null
          : {
              words: WORDS.hereCount(councilCount(total)),
              share: councilShare(total),
            },
    },
  } as const;
}

/** "351 came · 12 of 14 chapters sent enough", or only the first half. */
function cameLine(event: CouncilEventDetail): string {
  const asked = event.chapters.filter((chapter) => chapter.needed > 0);
  const enough = asked.filter((chapter) => chapter.here >= chapter.needed);
  return cardFacts(
    WORDS.came(event.people.toLocaleString()),
    asked.length > 0 && WORDS.sentEnough(enough.length, asked.length),
  );
}
