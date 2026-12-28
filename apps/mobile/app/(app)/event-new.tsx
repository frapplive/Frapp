import { useLocalSearchParams, useRouter } from "expo-router";
import { can, canAll, EVENT_CREATE_PERMISSIONS } from "@repo/validation";
import { FormGate } from "@/frapp/calendar/form-gate";
import { useEffect, useRef, useState } from "react";
import {
  EVENT_FORM_LABELS,
  eventFormDraftDuplicate,
  handEventFormPrefill,
  handedEventFormName,
} from "@repo/chat-core/event-form";
import { useEvent, useMyPermissions } from "@repo/hooks";
import { editableEventOf } from "@repo/hooks/event-edit-target";
import { handedFindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import { ScheduledNewEventScreen } from "@/frapp/chat/find-time-schedule-screen";
import { NewEventScreen } from "@/frapp/events/event-form-screen";
import { LastYearEventScreen } from "@/frapp/calendar/last-year";
import { errorToast } from "@repo/ui/phone/toast";
import {
  EVENT_DAY_PARAM,
  EVENT_DUPLICATE_PARAM,
  EVENT_LAST_YEAR_PARAM,
  EVENT_SCHEDULE_PARAM,
  EVENT_SUGGESTION_PARAM,
  TABS,
  eventPath,
} from "@/frapp/shell/places";
import {
  handSuggestionEvent,
  handedSuggestionEvent,
} from "@/frapp/events/suggestion-change";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * New event (3A9, #7008): `/event-new`, pushed over Calendar's New, or
 * `?day=<YYYY-MM-DD>` from a posted meeting's Add to Calendar, which hands
 * the date's words as its name (`handEventFormPrefill`), as web's
 * `/events?new=1&day=`. Or `?schedule=<key>` from a Find a time card's
 * Schedule (#7590), filled in from that card's time
 * (`ScheduledNewEventScreen`); a key nothing was handed under (the app was
 * reopened on it) opens the form empty. Or `?duplicate=<id>`, an event's
 * Duplicate (#7897): filled in from that event once it is read
 * (`eventFormDraftDuplicate`), as web's `?new=1&duplicate=`. Or
 * `?suggestion=<id>`, This time last year's Add to calendar (#7811),
 * filled in from last year's event (`LastYearEventScreen`). Or
 * `?made-from=suggestion`, a suggested task's Create event (#8159), opened
 * on what its card handed and gone back from once the event is made, so the
 * meeting's next suggestion is there. A made event otherwise opens its
 * screen in the form's place.
 */
export default function NewFrappEventNew() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [EVENT_DAY_PARAM]?: string | string[];
    [EVENT_SCHEDULE_PARAM]?: string | string[];
    [EVENT_DUPLICATE_PARAM]?: string | string[];
    [EVENT_LAST_YEAR_PARAM]?: string | string[];
    [EVENT_SUGGESTION_PARAM]?: string | string[];
  }>();
  const fromSuggestion = !!firstParam(params[EVENT_SUGGESTION_PARAM]);
  // Taken once as the screen opens, and let go of when it goes.
  const [suggested] = useState(() =>
    fromSuggestion ? handedSuggestionEvent() : null,
  );
  useEffect(
    () => () => {
      if (fromSuggestion) handSuggestionEvent(null);
    },
    [fromSuggestion],
  );
  const lastYear = firstParam(params[EVENT_LAST_YEAR_PARAM]) ?? null;
  const duplicateOf = firstParam(params[EVENT_DUPLICATE_PARAM]) ?? null;
  const read = useEvent(duplicateOf ?? "");
  const granted = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const original = editableEventOf(read.data);
  // An event that can't be read (deleted, not theirs to see, or the read
  // failed) says so and goes back, rather than a blank screen.
  const failed = !!duplicateOf && !original && read.isError;
  const day = firstParam(params[EVENT_DAY_PARAM]) ?? null;
  const schedule = handedFindTimeSchedule(
    firstParam(params[EVENT_SCHEDULE_PARAM]) ?? null,
  );
  const name = handedEventFormName(day);
  const leave = () => {
    handEventFormPrefill(null);
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(TABS.calendar.path));
  };
  const leaveRef = useRef(leave);
  useEffect(() => {
    leaveRef.current = leave;
  });
  useEffect(() => {
    if (!failed) return;
    errorToast({ line: EVENT_FORM_LABELS.cantOpen });
    leaveRef.current();
  }, [failed]);
  return (
    <FormGate
      allowed={(granted) => canAll(EVENT_CREATE_PERMISSIONS, granted)}
      fallback={TABS.calendar.path}
    >
      {fromSuggestion ? (
        suggested ? (
          <NewEventScreen
            seed={suggested.seed}
            seedIn="screen"
            onClose={leave}
            onCreated={(id, name) => {
              leave();
              suggested.onCreated(id, name);
            }}
          />
        ) : (
          <GoBack onBack={leave} />
        )
      ) : lastYear ? (
        <LastYearEventScreen
          suggestionId={lastYear}
          onLeave={leave}
          onMade={(id) => router.replace(asRoute(eventPath(id)))}
        />
      ) : duplicateOf ? (
        original ? (
          <NewEventScreen
            key={duplicateOf}
            template={{
              key: `duplicate:${duplicateOf}`,
              draft: eventFormDraftDuplicate(
                original,
                new Date(),
                can("events:update", granted),
              ),
              channelId: null,
              // No conversation: nothing is posted, so nothing is tracked.
              track: () => {
                throw new Error("A duplicate posts no card.");
              },
            }}
            onClose={leave}
            onCreated={(id) =>
              id ? router.replace(asRoute(eventPath(id))) : leave()
            }
          />
        ) : null
      ) : schedule ? (
        <ScheduledNewEventScreen
          schedule={schedule}
          onLeave={leave}
          onMade={(id) => router.replace(asRoute(eventPath(id)))}
        />
      ) : (
        <NewEventScreen
          prefill={{
            ...(day ? { date: day } : {}),
            ...(name ? { name } : {}),
          }}
          onClose={leave}
          onCreated={(id) => {
            if (!id) return leave();
            handEventFormPrefill(null);
            router.replace(asRoute(eventPath(id)));
          }}
        />
      )}
    </FormGate>
  );
}

/** Nothing handed (the app reopened on this address): goes back once. */
function GoBack({ onBack }: { onBack: () => void }) {
  useEffect(() => {
    onBack();
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
