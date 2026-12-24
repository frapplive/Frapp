import { useLocalSearchParams, useRouter } from "expo-router";
import { useEvent, useMyPermissions, useViewerUserId } from "@repo/hooks";
import { eventEditOpensFor } from "@repo/hooks/event-edit-target";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { FormGate } from "@/frapp/calendar/form-gate";
import { EditEventScreen } from "@/frapp/events/event-form-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { EVENT_ID_PARAM, TABS, eventPath } from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * An event's Edit (3A9, #7008): `/event-edit?id=<id>`, pushed over the
 * event's screen, as web's `/events?event=<id>&edit=1`. A save that may
 * have taken the event on screen away (a series rebuilt with new ids) goes
 * down to Calendar, as web's does.
 */
export default function NewFrappEventEdit() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [EVENT_ID_PARAM]?: string | string[];
  }>();
  const eventId = firstParam(params[EVENT_ID_PARAM]);
  // An `events:update` holder's, or whoever made the event (Paul,
  // 2026-12-16), as web's `/events?event=<id>&edit=1`.
  const read = useEvent(eventId ?? "");
  const viewerId = useViewerUserId();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  if (!eventId) return <GoneScreen line={EVENT_PAGE_WORDS.gone} />;
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(eventPath(eventId)));
  };
  return (
    <FormGate
      allowed={() =>
        eventEditOpensFor({
          permissions,
          viewerId,
          event: read.data,
          eventFailed: read.isError,
        })
      }
      fallback={eventPath(eventId)}
    >
      <EditEventScreen
        key={eventId}
        eventId={eventId}
        onClose={back}
        onSaved={(leave) =>
          leave ? router.dismissTo(asRoute(TABS.calendar.path)) : back()
        }
      />
    </FormGate>
  );
}
