"use client";

import { useRouter } from "next/navigation";
import { useNowOrNext, useNowOrNextState } from "@repo/hooks";
import { homeEventLabel, homeEventTicket } from "@repo/hooks/now-or-next";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  CHANNELS_HOME_WORDS,
  channelsHomeReads,
  councilVisitWebHref,
  eventWebHref,
} from "@repo/validation";
import { Ticket } from "@repo/ui/web/ticket";
import { CardPress } from "@repo/ui/web/card-press";
import { HomePlace } from "./home-place";
import { warmsAddress } from "./warms-address";

/** A ticket for each event that is on, or for what is ahead (#8304). */
export function NowOrNext() {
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
