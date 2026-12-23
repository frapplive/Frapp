"use client";

import { useRouter } from "next/navigation";
import {
  CHANNEL_MEETING_WORDS,
  channelMeetingLine,
  channelMeetingLive,
  type ChannelMeetingEvent,
} from "@repo/hooks/channel-meeting";
import { useNowDate } from "@repo/hooks/use-now";
import { EVENT_PAGE_WORDS, useEventPage } from "@repo/hooks/event-page";
import { eventWebHref } from "@repo/validation";
import { EventAgenda } from "../events/event-agenda";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { usePaneHeaderNarrow } from "../ui/narrow";
import { IconButton } from "../ui/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { RecordBars } from "../ui/record-bars";
import { EmptyLine, ErrorCard } from "../ui/states";
import { S } from "../ui/symbol";

/**
 * A channel's next meeting beside its conversation (#7689): what it is,
 * when, and its agenda, where anyone invited adds an item without leaving
 * the chat. No board draws it; it follows the thread and pinned panes
 * (R6Thread, R15Messages) and holds the event page's own agenda
 * (`event-agenda.tsx`, R15Meetings), so an item reads and behaves the same
 * in both places. Slack opens a channel's canvas beside the conversation
 * the same way, and Notion Calendar docks an event's details beside the
 * day.
 *
 * It is the event's page cut to what a member does from chat: the name, the
 * when, where it is, and the agenda. Everything else about the event
 * (check-in, excuses, attendance, minutes) stays on its one page, which
 * Open in Calendar goes to.
 */
export function MeetingPane({
  eventId,
  onClose,
  back,
}: {
  eventId: string;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
}) {
  const router = useRouter();
  const page = useEventPage(eventId, { fromList: true });
  // Where, and once it is over how many came.
  const meta =
    page.status === "ready"
      ? [page.event.location?.trim(), page.cameLine].filter(Boolean).join(" · ")
      : "";
  return (
    <Pane
      width={back ? "fill" : "side"}
      aria-label={CHANNEL_MEETING_WORDS.paneTitle}
    >
      <PaneHeader
        compact
        title={CHANNEL_MEETING_WORDS.paneTitle}
        back={back}
        panes={
          <IconButton
            label={CHANNEL_MEETING_WORDS.openInCalendar}
            onClick={() => router.push(eventWebHref(eventId))}
          >
            <S.calendar aria-hidden="true" />
          </IconButton>
        }
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        {page.status === "loading" ? (
          <RecordBars label={EVENT_PAGE_WORDS.loading} />
        ) : page.status === "gone" ? (
          <EmptyLine>{EVENT_PAGE_WORDS.gone}</EmptyLine>
        ) : page.status === "error" ? (
          <ErrorCard
            title={EVENT_PAGE_WORDS.cantLoad}
            error={page.error}
            retrying={page.retrying}
            onRetry={page.retry}
          />
        ) : (
          <>
            <div className="fr:flex fr:flex-col fr:gap-1">
              <p className="fr:m-0 fr:text-title fr:text-text">
                {page.event.name}
              </p>
              {page.when ? (
                <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
                  {page.phase === "live" ? (
                    <>
                      <span className="fr:text-ok">{EVENT_PAGE_WORDS.now}</span>
                      {" · "}
                    </>
                  ) : null}
                  {page.when}
                </p>
              ) : null}
              {meta ? (
                <p className="fr:m-0 fr:text-label fr:text-text-muted">
                  {meta}
                </p>
              ) : null}
            </div>
            <EventAgenda page={page} />
          </>
        )}
      </PaneBody>
    </Pane>
  );
}

/**
 * The channel's next meeting in its header (#7689): the meeting's name over
 * when it is and how much is on its agenda, pressed while its pane is open.
 * While the meeting runs its line is green and says how far the agenda has
 * got. In a narrow header it folds to its symbol, as the header's search
 * and Filter do, so the channel's name keeps its room. Slack keeps a
 * channel's huddle and canvas in its header the same way, and Discord puts
 * a server's next event above its channels.
 */
export function MeetingHeaderCard({
  meeting,
  pressed,
  onPress,
}: {
  meeting: ChannelMeetingEvent;
  pressed: boolean;
  onPress: () => void;
}) {
  const narrow = usePaneHeaderNarrow();
  const now = useNowDate();
  const live = channelMeetingLive(meeting, now);
  if (narrow) {
    return (
      <IconButton
        track="meeting-pane: opens"
        label={CHANNEL_MEETING_WORDS.opens(meeting.name)}
        aria-pressed={pressed}
        onClick={onPress}
      >
        <S.calendar aria-hidden="true" />
      </IconButton>
    );
  }
  return (
    <button
      type="button"
      aria-label={CHANNEL_MEETING_WORDS.opens(meeting.name)}
      aria-pressed={pressed}
      onClick={onPress}
      className={cn(
        "fr:flex fr:h-control-large fr:max-w-sidebar fr:min-w-0 fr:shrink fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-group fr:border fr:px-control-inset fr:text-left",
        pressed
          ? "fr:border-line-strong fr:bg-fill-active"
          : "fr:border-line fr:bg-raised fr:hover:bg-fill-hover",
        FOCUS_CLASS,
      )}
    >
      <S.calendar
        aria-hidden="true"
        className={cn(
          "fr:size-icon-small fr:shrink-0",
          live ? "fr:text-ok" : "fr:text-text-muted",
        )}
      />
      <span className="fr:flex fr:min-w-0 fr:flex-col">
        <span className="fr:truncate fr:text-label fr:font-semibold fr:text-text">
          {meeting.name}
        </span>
        <span
          className={cn(
            "fr:truncate fr:text-meta",
            live ? "fr:text-ok" : "fr:text-text-muted",
          )}
        >
          {channelMeetingLine(meeting, now)}
        </span>
      </span>
    </button>
  );
}
