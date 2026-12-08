import { useLocalSearchParams } from "expo-router";
import { MINUTES_PAGE_EDITOR_COPY } from "@repo/validation";
import { MinutesEditorScreen } from "@/frapp/minutes/minutes-editor";
import { MINUTES_ID_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * One set of minutes in the one-page editor (#7288): `/x/minutes?id=<id>`,
 * pushed from a draft's Open or Write them by hand on its event's screen,
 * and from posted minutes' Edit minutes.
 */
export default function NewFrappMinutes() {
  const params = useLocalSearchParams<{
    [MINUTES_ID_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[MINUTES_ID_PARAM]);
  if (!id) return <EmptyLine line={MINUTES_PAGE_EDITOR_COPY.gone} />;
  return <MinutesEditorScreen key={id} meetingId={id} />;
}
