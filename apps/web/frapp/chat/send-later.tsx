"use client";

import { useState } from "react";
import { SCHEDULE_COPY } from "@repo/hooks";
import { SEND_LATER_TIMES, whenEntries } from "@repo/hooks/when-times";
import { IconButton } from "@repo/ui/web/icon-button";
import { Menu } from "@repo/ui/web/menu";
import { WhenDialog } from "./when-dialog";

/**
 * Send later (R15Messages): a clock beside Send once there is something to
 * send, whose menu offers three ready times, a line, then "Pick a day and
 * time", as Slack's "Schedule for later" does. The ready times are counted
 * from when the menu opens (`SEND_LATER_TIMES`), on the member's own clock.
 *
 * `onPick` schedules what the composer holds for that time: it resolves
 * once it is scheduled, and rejects with why it didn't (`SendLaterRefused`),
 * which the composer says over its box. The custom time's dialog covers
 * that line, so it says the same inside itself, and stays open on a
 * rejection, so a time can be picked again.
 *
 * `offered` is whether the clock shows: the box holds something to send.
 * The dialog outlives it, since a schedule clears the box as it goes.
 */
export function SendLater({
  offered,
  onPick,
}: {
  offered: boolean;
  onPick: (at: Date) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const entries = () =>
    whenEntries({
      times: SEND_LATER_TIMES,
      opened: new Date(),
      onPick,
      onOwn: () => setPicking(true),
    });
  return (
    <>
      {offered ? (
        <Menu
          open={open}
          onOpenChange={setOpen}
          side="top"
          align="end"
          label={SCHEDULE_COPY.sendLater}
          entries={entries}
          trigger={<IconButton symbol="time" label={SCHEDULE_COPY.sendLater} />}
        />
      ) : null}
      <WhenDialog
        open={picking}
        times={SEND_LATER_TIMES}
        onPick={onPick}
        onClose={() => setPicking(false)}
      />
    </>
  );
}
