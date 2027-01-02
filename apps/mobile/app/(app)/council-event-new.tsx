import { useLocalSearchParams, useRouter } from "expo-router";
import { can } from "@repo/validation";
import {
  councilEventIsGone,
  useCouncilEvent,
} from "@repo/hooks/use-council-events";
import { FormGate } from "@/frapp/calendar/form-gate";
import { CouncilEventFormScreen } from "@/frapp/council/event-form-screen";
import {
  COUNCIL_EVENT_PARAM,
  councilEventPath,
  EVENT_DAY_PARAM,
  PLACE_PATHS,
} from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * A council's New event, and Edit on the one `event` names (#8909), web's
 * `/council-events?new=1` and `?council-event=<id>&edit=1`.
 */
export default function NewFrappCouncilEventForm() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [COUNCIL_EVENT_PARAM]?: string | string[];
    [EVENT_DAY_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[COUNCIL_EVENT_PARAM]) || null;
  const { data: event, error } = useCouncilEvent(id);
  const under = id ? councilEventPath(id) : PLACE_PATHS.calendar;
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(under));
  };
  return (
    <FormGate
      allowed={(permissions) =>
        !can("council:calendar_manage", permissions)
          ? false
          : councilEventIsGone(error)
            ? false
            : id === null || event !== undefined || undefined
      }
      fallback={under}
    >
      <CouncilEventFormScreen
        key={id ?? "new"}
        editing={event ?? null}
        day={firstParam(params[EVENT_DAY_PARAM]) ?? undefined}
        onClose={back}
        onSaved={(saved) =>
          id ? back() : router.replace(asRoute(councilEventPath(saved.id)))
        }
      />
    </FormGate>
  );
}
