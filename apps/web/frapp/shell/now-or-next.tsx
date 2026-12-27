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
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { PAPER_CLASS } from "../ui/paper";
import { pressAttributes } from "@repo/ui/web/press-name";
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
              <button
                key={row.eventId}
                type="button"
                {...pressAttributes(on ? "Now event" : "Up next event")}
                {...warmsAddress(href)}
                aria-label={homeEventLabel(row)}
                onClick={() => router.push(href)}
                className={cn(PAPER_CLASS, "fr:rounded-control", FOCUS_CLASS)}
              >
                <Ticket {...homeEventTicket(row)} small />
              </button>
            );
          })}
        </section>
      ) : null}
    </HomePlace>
  );
}
