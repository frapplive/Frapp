"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import {
  EVENT_PAGE_WORDS,
  useStartNow,
  type EventPage,
} from "@repo/hooks/event-page";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { errorToast } from "../ui/toast";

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
      <Button variant="main" onClick={() => setOpen(true)}>
        {EVENT_PAGE_WORDS.startNow}
      </Button>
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
              variant="quiet"
              disabled={save.pending}
              onClick={() => setOpen(false)}
            >
              {EVENT_PAGE_WORDS.startNowCancel}
            </Button>
            <Button
              variant="main"
              pending={save.pending}
              onClick={() => void start()}
            >
              {EVENT_PAGE_WORDS.startNowConfirm}
            </Button>
          </>
        }
      />
    </>
  );
}
