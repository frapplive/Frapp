"use client";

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
import { useGateOpen } from "@repo/hooks/kept-gate";
import { minutesEditorWebHref } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonTicket } from "@repo/ui/web/skeleton";
import { errorToast } from "@repo/ui/web/toast";
import { MeetingPicks, PressedMeeting } from "@repo/ui/web/day-ticket";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { useShellAccess } from "../shell/use-shell-access";
import { startsMinutes } from "@repo/hooks/resources-page-model";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * New minutes over Resources (#7713), at
 * `/documents?type=minutes&new=minutes`: where New's New minutes, today's
 * `/meetings?new=1` and Resources' header New minutes open it. The
 * calendar's recent meetings as tickets, the likely one already picked
 * (`useNewMinutes`, which the phone's
 * `apps/mobile/frapp/minutes/new-minutes-screen.tsx` reads too), as Granola
 * and Otter attach a note to the event it was taken in. Write minutes starts
 * them, and the editor takes the middle in this form's place; one whose minutes this
 * member can already read has Open instead, and No meeting yet starts some
 * with none.
 *
 * A pane, not a dialog: the list grows with Show older,
 * as Upload is a pane over the same place.
 */
export function NewMinutesRecord() {
  const checked = useGateOpen();
  const starts = startsMinutes(useShellAccess().access);
  useLeaveUnopened(checked && !starts);
  return checked && starts ? (
    <NewMinutesPane />
  ) : (
    <OpeningForm heading={WORDS.heading} />
  );
}

function NewMinutesPane() {
  const router = useRouter();
  const choices = useNewMinutes();
  const [older, setOlder] = useState(false);
  const { write, pick, starting, unmet } = useNewMinutesActions(choices, {
    onStarted: (id) => router.replace(minutesEditorWebHref(id)),
    onOpen: (opening) => router.replace(minutesOpeningWebHref(opening)),
    onFailed: (line) => errorToast({ line, track: "new-minutes: line" }),
  });
  const { rows, picked, failed } = choices;
  const shown = rows ? shownNewMinutesRows(rows, picked, older) : [];
  const pickable = shown.filter((row) => !row.opening && !row.taken);
  const anyPicked = pickable.some((row) => row.eventId === picked);

  return (
    <Pane aria-label={WORDS.heading}>
      <PaneHeader
        title={WORDS.heading}
        compact
        action={
          <Button
            label={WORDS.write}
            symbol="edit"
            variant="main"
            size="small"
            foldsTo="edit"
            pending={starting}
            unmet={unmet}
            onClick={() => void write()}
          />
        }
      />
      <PaneBody>
        {failed ? (
          <ErrorCard
            title={WORDS.cantLoad}
            error={choices.error}
            retrying={choices.retrying}
            onRetry={choices.retry}
          />
        ) : !rows ? (
          <Skeleton label={WORDS.loading} className={MEETINGS_CLASS}>
            <SkeletonTicket />
            <SkeletonTicket />
            <SkeletonTicket />
          </Skeleton>
        ) : shown.length > 0 ? (
          <section className={MEETINGS_CLASS}>
            <SectionHeader
              size="title"
              title={WORDS.pick}
              action={
                shown.length < rows.length ? (
                  <LinkButton
                    label={WORDS.showOlder}
                    onClick={() => setOlder(true)}
                  />
                ) : undefined
              }
            />
            <MeetingPicks label={WORDS.pick} value={picked} onChange={pick}>
              {shown.map((row) => {
                const { eventId, name, day, color, opening, taken } = row;
                const line = newMinutesRowMeta(row);
                return (
                  <PressedMeeting
                    key={eventId}
                    track="new-minutes: meeting"
                    title={name}
                    named={name}
                    label={`${name}, ${line}`}
                    day={day}
                    line={line}
                    color={color}
                    pick={
                      opening || taken
                        ? undefined
                        : {
                            value: eventId,
                            picked: eventId === picked,
                            stop: anyPicked
                              ? eventId === picked
                              : row === pickable[0],
                            onPick: () => pick(eventId),
                          }
                    }
                    take={
                      opening
                        ? {
                            word: WORDS.open,
                            label: WORDS.openLabel(name),
                            track: "new-minutes: open",
                            unmet: null,
                            pending: false,
                            onPress: () => pick(eventId),
                          }
                        : null
                    }
                    quiet
                    href={opening ? minutesOpeningWebHref(opening) : undefined}
                    replace
                  />
                );
              })}
            </MeetingPicks>
          </section>
        ) : null}
        {rows || failed ? (
          <Group className="fr:max-w-ticket-column">
            <Row
              track="new-minutes: no meeting"
              title={WORDS.noMeeting}
              onOpen={() => void write(NO_MEETING)}
              trailing={<RowArrow />}
            />
          </Group>
        ) : null}
      </PaneBody>
    </Pane>
  );
}

const MEETINGS_CLASS =
  "fr:flex fr:w-full fr:max-w-ticket-column fr:shrink-0 fr:flex-col fr:gap-2.5";
