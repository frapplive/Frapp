"use client";

import { ListChecks } from "lucide-react";
import { EVENT_PAGE_COPY } from "@repo/validation";
import { Button } from "@/components/ui/button";

/** The event sheet's roster, which the roll call ticks people off on. */
export const ROLL_CALL_ID = "event-roll-call";

/**
 * Brings the roster into view and puts the focus where the roll call
 * starts: the find-by-name field on a long roster, else the first person
 * still to tick.
 */
function openRollCall(): void {
  const roster = document.getElementById(ROLL_CALL_ID);
  if (!roster) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  roster.scrollIntoView({
    behavior: still ? "auto" : "smooth",
    block: "start",
  });
  roster
    .querySelector<HTMLElement>("[data-roll-call-start]")
    ?.focus({ preventScroll: true });
}

/**
 * **Take roll call**, in the Check-in row for whoever takes attendance
 * (#6288, Shawn: "instead of where the check-in button is ... I just go down
 * the list and check everyone off"). The list is the roster beside it, the
 * one list of who's invited, so the button leads there rather than opening
 * a second copy of it.
 */
export function TakeRollCall() {
  return (
    <Button size="sm" onClick={openRollCall}>
      <ListChecks className="h-4 w-4" aria-hidden="true" />
      {EVENT_PAGE_COPY.takeRollCall}
    </Button>
  );
}
