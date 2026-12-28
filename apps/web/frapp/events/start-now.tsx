"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import {
  EVENT_PAGE_WORDS,
  useStartNow,
  type EventPage,
} from "@repo/hooks/event-page";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { errorToast } from "@repo/ui/web/toast";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * Start now, at the head's right in the two hours before a meeting, for
 * whoever may edit it (Paul, 2026-12-15). One question, then the page is
 * the live one: check-in opens and Take attendance and Start minutes take
 * its place. The calendar keeps the meeting's time (`useStartNow`). The
 * phone's is in its bottom bar (`apps/mobile/frapp/events/event-page.tsx`).
 */
export function StartNow({ page }: { page: Ready }) {
  const [open, setOpen] = useState(false);
  const save = useStartNow(page.event);
  if (!page.startNow) return null;
  const { question, detail } = page.startNow;

  async function start() {
    try {
      await save.start();
      setOpen(false);
    } catch (error) {
      errorToast({ line: failureLine(error, EVENT_PAGE_WORDS.startNowFailed) });
    }
  }

  return (
    <>
      <Button
        label={EVENT_PAGE_WORDS.startNow}
        variant="main"
        onClick={() => setOpen(true)}
      />
      <Dialog
        track="start-now: question"
        open={open}
        onOpenChange={(next) => {
          if (!next && save.pending) return;
          setOpen(next);
        }}
        title={question}
        line={detail}
        actions={
          <>
            <Button
              label={EVENT_PAGE_WORDS.startNowCancel}
              variant="quiet"
              disabled={save.pending}
              onClick={() => setOpen(false)}
            />
            <Button
              label={EVENT_PAGE_WORDS.startNowConfirm}
              variant="main"
              pending={save.pending}
              onClick={() => void start()}
            />
          </>
        }
      />
    </>
  );
}
