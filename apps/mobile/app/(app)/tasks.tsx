import { useLocalSearchParams } from "expo-router";
import { TasksScreen } from "@/frapp/calendar/tasks-screen";
import { POSTING_ID_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Tasks (#9143), over Calendar. `?posting=<id>` opens it on Everyone's with
 * that one up for grabs held (#7713).
 */
export default function NewFrappTasks() {
  const params = useLocalSearchParams<{
    [POSTING_ID_PARAM]?: string | string[];
  }>();
  const posting = firstParam(params[POSTING_ID_PARAM])?.trim() || undefined;
  return <TasksScreen key={posting ?? "tasks"} posting={posting} />;
}
