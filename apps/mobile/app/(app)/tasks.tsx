import { useLocalSearchParams } from "expo-router";
import { TasksScreen } from "@/frapp/calendar/tasks-screen";
import { taskViewScopeOf } from "@repo/hooks/calendar-task-view";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { POSTING_ID_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

const WHOSE = WEB_ADDRESS_PARAMS.events.whose;

/**
 * Tasks (#9143), over Calendar. `?posting=<id>` opens it on Everyone's with
 * that one up for grabs held (#7713), and `?whose=<scope>` on that scope.
 */
export default function NewFrappTasks() {
  const params = useLocalSearchParams<{
    [POSTING_ID_PARAM]?: string | string[];
    [WHOSE]?: string | string[];
  }>();
  const whose = firstParam(params[WHOSE]);
  const posting = firstParam(params[POSTING_ID_PARAM])?.trim() || undefined;
  return (
    <TasksScreen
      key={posting ?? "tasks"}
      posting={posting}
      whose={whose ? taskViewScopeOf(whose) : undefined}
    />
  );
}
