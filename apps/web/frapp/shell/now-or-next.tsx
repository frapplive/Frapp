"use client";

import { useNowOrNext, useNowOrNextState } from "@repo/hooks";
import {
  councilNextSmallTicket,
  useCouncilNext,
} from "@repo/hooks/council-calendar";
import { homeEventLabel, homeEventTicket } from "@repo/hooks/now-or-next";
import { useShellLook } from "@repo/hooks/shell-look";
import { useNowDate } from "@repo/hooks/use-now";
import {
  CHANNELS_HOME_WORDS,
  channelsHomeReads,
  councilEventWebHref,
  councilVisitWebHref,
  eventWebHref,
  hasCouncilCalendar,
} from "@repo/validation";
import { Ticket } from "@repo/ui/web/ticket";
import { CardPress } from "@repo/ui/web/card-press";
import { HomePlace } from "./home-place";
import { warmsAddress } from "./warms-address";
import { useRouter } from "@repo/ui/web/page-move";

/** A ticket for each event that is on, or for what is ahead (#8304). */
export function NowOrNext() {
  return useShellLook().access.kind === "council" ? (
    <CouncilNext />
  ) : (
    <ChapterNowOrNext />
  );
}

/** A council's own event that is on, or its next one (#9148). */
function CouncilNext() {
  const router = useRouter();
  const now = useNowDate();
  const { access } = useShellLook();
  const { state, row } = useCouncilNext({
    enabled: hasCouncilCalendar(access),
  });
  const drawn = row && councilNextSmallTicket(row, now);
  const href = row && councilEventWebHref(row.event.id);
  return (
    <HomePlace part="now" state={state}>
      {drawn && href ? (
        <section
          aria-label={
            row.on ? CHANNELS_HOME_WORDS.now : CHANNELS_HOME_WORDS.upNext
          }
          className="fr:py-2"
        >
          <CardPress
            track={row.on ? "Now event" : "Up next event"}
            {...warmsAddress(href)}
            label={drawn.label}
            corners="control"
            onClick={() => router.push(href)}
          >
            <Ticket {...drawn.ticket} small />
          </CardPress>
        </section>
      ) : null}
    </HomePlace>
  );
}

function ChapterNowOrNext() {
  const router = useRouter();
  const { chapter, access } = useShellLook();
  const { events } = channelsHomeReads(access);
  const shown = useNowOrNext({ enabled: events });
  const reads = useNowOrNextState({ enabled: events });
  const on = shown?.kind === "now";
  return (
    <HomePlace part="now" state={chapter ? reads : "coming"}>
      {shown ? (
        <section
          aria-label={on ? CHANNELS_HOME_WORDS.now : CHANNELS_HOME_WORDS.upNext}
          className="fr:flex fr:flex-col fr:gap-2 fr:py-2"
        >
          {shown.rows.map((row) => {
            const href = row.council
              ? councilVisitWebHref(row.eventId)
              : eventWebHref(row.eventId);
            return (
              <CardPress
                key={row.eventId}
                track={on ? "Now event" : "Up next event"}
                {...warmsAddress(href)}
                label={homeEventLabel(row)}
                corners="control"
                onClick={() => router.push(href)}
              >
                <Ticket {...homeEventTicket(row)} small />
              </CardPress>
            );
          })}
        </section>
      ) : null}
    </HomePlace>
  );
}
