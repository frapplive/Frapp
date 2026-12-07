import { useCallback } from "react";
import { codeOf } from "@repo/api-sdk";
import {
  MEETING_COPY,
  MEETING_ENTRY_COPY,
  MINUTES_WITHOUT_MEETING_NAME,
  guessMeetingType,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import { useStartMeeting } from "./use-meetings";

/**
 * Starting minutes on an event with the type its name suggests, or with no
 * meeting (`spec/behavior/meetings.md` § Writing minutes by hand): the one
 * call behind the event's Minutes row, Activity's Minutes run and web's
 * live-meeting card, and the phone's + (#5287, #5949). Web's New minutes
 * panel (`start-minutes-panel.tsx`) is not one of them: the officer picks
 * the type there, so it calls `useStartMeeting` itself. Minutes belong to
 * one event at most, or to none until one is linked (Paul, 2026-11-20:
 * "No meeting · Link one later").
 */

/** What the minutes are started on. An event's id and name are all a start needs. */
export type MinutesStartChoice =
  | { kind: "event"; event: { id: string; name: string } }
  /** No meeting yet: the minutes start unlinked, and are linked later. */
  | { kind: "none" };

/** A start that didn't happen, with the line to show. */
export class MinutesStartError extends Error {
  constructor(
    message: string,
    /** The event already has minutes, which this member may not be able to read. */
    readonly alreadyStarted: boolean,
    /** What the start call answered, for a caller that words the failure itself. */
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "MinutesStartError";
  }
}

export type StartedMinutes = {
  id: string;
  eventName: string;
  /** The member's own draft, opened rather than started. */
  existing: boolean;
};

/**
 * Starts the minutes for `choice`, with the type the event's name suggests,
 * or opens this member's own draft on that event (`ownDraftFor`, by event
 * id). Throws {@link MinutesStartError}; on `alreadyStarted` the caller
 * re-reads its own minutes list, which leaves the stale offer out.
 */
export function useStartMinutes(): {
  start: (
    choice: MinutesStartChoice,
    ownDraftFor?: ReadonlyMap<string, string>,
  ) => Promise<StartedMinutes>;
  isPending: boolean;
} {
  const mutation = useStartMeeting();
  const { mutateAsync } = mutation;
  const start = useCallback(
    async (
      choice: MinutesStartChoice,
      ownDraftFor: ReadonlyMap<string, string> = new Map(),
    ): Promise<StartedMinutes> => {
      if (choice.kind === "event") {
        const own = ownDraftFor.get(choice.event.id);
        if (own) {
          return { id: own, eventName: choice.event.name, existing: true };
        }
      }
      try {
        const meeting =
          choice.kind === "event"
            ? await mutateAsync({
                event_id: choice.event.id,
                meeting_type: guessMeetingType(choice.event.name),
              })
            : // Neither an event nor a new one: the minutes start unlinked.
              await mutateAsync({ meeting_type: "other" });
        return {
          id: meeting.id,
          eventName:
            choice.kind === "event"
              ? choice.event.name
              : MINUTES_WITHOUT_MEETING_NAME,
          existing: false,
        };
      } catch (error) {
        if (codeOf(error) === "meeting.already_started") {
          throw new MinutesStartError(
            MEETING_ENTRY_COPY.alreadyStartedBody,
            true,
            error,
          );
        }
        throw new MinutesStartError(
          `${MEETING_ENTRY_COPY.startFailed}. ${errorCopy(error, MEETING_COPY.tryAgain)}`,
          false,
          error,
        );
      }
    },
    [mutateAsync],
  );
  return { start, isPending: mutation.isPending };
}
