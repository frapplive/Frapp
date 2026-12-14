"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  NEW_MINUTES_WORDS as WORDS,
  NO_MEETING,
  minutesOpeningWebHref,
  shownNewMinutesRows,
  useNewMinutes,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { minutesEditorWebHref } from "@repo/validation";
import { Button } from "../ui/button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { RadioGroup, RadioRow } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";

/**
 * New minutes over Resources' Minutes folder (#7713), at
 * `/documents?type=minutes&new=minutes`: where New's New minutes, today's
 * `/meetings?new=1` and Resources' header New minutes open it. The pane turns
 * into one list of the calendar's recent meetings and No meeting (Link one
 * later), the likely meeting already picked (`@repo/hooks/new-minutes`),
 * as Granola and Otter attach a note to the event it was taken in. Write
 * minutes starts them (`useStartMinutes`) and opens the one-page editor; a
 * meeting whose minutes this member can already read opens them instead.
 *
 * A pane, not a dialog: the list grows with Show older (rulebook § 2, "Big
 * things are big"), as Upload is a pane over the same place. `new` is a
 * one-shot mark, so leaving replaces the address and Back never opens it
 * again.
 */
export function NewMinutesPane({ onBack }: { onBack: () => void }) {
  const router = useRouter();
  const choices = useNewMinutes();
  const minutes = useStartMinutes();
  const [older, setOlder] = useState(false);
  const [starting, setStarting] = useState(false);

  const write = async () => {
    if (starting || !choices.rows) return;
    const picked = choices.picked;
    const row =
      picked === NO_MEETING
        ? null
        : choices.rows.find((one) => one.eventId === picked);
    if (picked !== NO_MEETING && !row) return;
    setStarting(true);
    try {
      const started = await minutes.start(
        row
          ? { kind: "event", event: { id: row.eventId, name: row.name } }
          : { kind: "none" },
      );
      router.replace(minutesEditorWebHref(started.id));
    } catch (error) {
      // Someone started them meanwhile: the row says Has minutes now.
      if (error instanceof MinutesStartError && error.alreadyStarted && row) {
        choices.markTaken(row.eventId);
      }
      toast({
        line:
          error instanceof MinutesStartError ? error.message : errorCopy(error),
      });
      setStarting(false);
    }
  };

  const pick = (value: string) => {
    const row = choices.rows?.find((one) => one.eventId === value);
    // Minutes already open to this member are what they came for.
    if (row?.opening) {
      router.replace(minutesOpeningWebHref(row.opening));
      return;
    }
    if (row?.taken) return;
    choices.pick(value);
  };

  let body;
  if (choices.failed) {
    body = (
      <ErrorCard
        title={WORDS.cantLoad}
        error={choices.error}
        retrying={choices.retrying}
        onRetry={choices.retry}
      />
    );
  } else if (!choices.rows) {
    body = (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  } else {
    const shown = shownNewMinutesRows(choices.rows, choices.picked, older);
    const hidden = choices.rows.length - shown.length;
    body = (
      <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
        <SectionHeader
          title={WORDS.pick}
          action={
            hidden > 0 ? (
              <LinkButton onClick={() => setOlder(true)}>
                {WORDS.showOlder}
              </LinkButton>
            ) : undefined
          }
        />
        <RadioGroup label={WORDS.pick} value={choices.picked} onChange={pick}>
          {shown.map((row) => (
            <RadioRow
              key={row.eventId}
              value={row.eventId}
              title={row.name}
              meta={row.mark ? `${row.when} · ${row.mark}` : row.when}
            />
          ))}
          <RadioRow
            value={NO_MEETING}
            title={WORDS.noMeeting}
            meta={WORDS.noMeetingDetail}
          />
        </RadioGroup>
      </section>
    );
  }

  return (
    <Pane aria-label={WORDS.heading}>
      <PaneHeader
        title={WORDS.heading}
        back={{ to: WORDS.backTo, onBack }}
        compact
        action={
          <Button
            variant="main"
            size="small"
            pending={starting}
            unmet={choices.rows ? null : WORDS.loading}
            onClick={() => void write()}
          >
            {WORDS.write}
          </Button>
        }
      />
      <PaneBody className="fr:gap-4">{body}</PaneBody>
    </Pane>
  );
}
