"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  NEW_MINUTES_WORDS as WORDS,
  NO_MEETING,
  minutesOpeningWebHref,
  newMinutesRowMeta,
  shownNewMinutesRows,
  useNewMinutes,
  useNewMinutesActions,
} from "@repo/hooks";
import { minutesEditorWebHref } from "@repo/validation";
import { Button } from "../ui/button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { RadioGroup, RadioRow } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { errorToast } from "../ui/toast";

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
  const [older, setOlder] = useState(false);
  const actions = useNewMinutesActions(choices, {
    onStarted: (id) => router.replace(minutesEditorWebHref(id)),
    onOpen: (opening) => router.replace(minutesOpeningWebHref(opening)),
    onFailed: (line) => errorToast({ line, track: "new-minutes: line" }),
  });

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
        <RadioGroup
          label={WORDS.pick}
          value={choices.picked}
          onChange={actions.pick}
        >
          {shown.map((row) => (
            <RadioRow
              key={row.eventId}
              value={row.eventId}
              title={row.name}
              meta={newMinutesRowMeta(row)}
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
            pending={actions.starting}
            unmet={actions.unmet}
            onClick={() => void actions.write()}
          >
            {WORDS.write}
          </Button>
        }
      />
      <PaneBody className="fr:gap-4">{body}</PaneBody>
    </Pane>
  );
}
