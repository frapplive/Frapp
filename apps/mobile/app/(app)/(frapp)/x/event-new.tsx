import { useLocalSearchParams, useRouter } from "expo-router";
import { canAll, EVENT_CREATE_PERMISSIONS } from "@repo/validation";
import { FormGate } from "@/frapp/calendar/form-gate";
import {
  handEventFormPrefill,
  handedEventFormName,
} from "@repo/chat-core/event-form";
import { handedFindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import { ScheduledNewEventScreen } from "@/frapp/chat/find-time-schedule-screen";
import { NewEventScreen } from "@/frapp/events/event-form-screen";
import {
  EVENT_DAY_PARAM,
  EVENT_SCHEDULE_PARAM,
  TABS,
  eventPath,
} from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * New event (3A9, #7008): `/x/event-new`, pushed over Calendar's New, or
 * `?day=<YYYY-MM-DD>` from a posted meeting's Add to Calendar, which hands
 * the date's words as its name (`handEventFormPrefill`), as web's
 * `/events?new=1&day=`. Or `?schedule=<key>` from a Find a time card's
 * Schedule (#7590), filled in from that card's time
 * (`ScheduledNewEventScreen`); a key nothing was handed under (the app was
 * reopened on it) opens the form empty. A made event opens its screen in
 * the form's place.
 */
export default function NewFrappEventNew() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [EVENT_DAY_PARAM]?: string | string[];
    [EVENT_SCHEDULE_PARAM]?: string | string[];
  }>();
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
  return (
    <FormGate
      allowed={(granted) => canAll(EVENT_CREATE_PERMISSIONS, granted)}
      fallback={TABS.calendar.path}
    >
      {schedule ? (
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
