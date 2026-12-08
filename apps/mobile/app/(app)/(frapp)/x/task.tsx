import { useLocalSearchParams } from "expo-router";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { TaskScreen } from "@/frapp/tasks/task-screen";
import { TASK_ID_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * One task's screen (#7007): `/x/task?id=<id>`, pushed over Calendar, a
 * chat card or a link.
 */
export default function NewFrappTask() {
  const params = useLocalSearchParams<{
    [TASK_ID_PARAM]?: string | string[];
  }>();
  const taskId = firstParam(params[TASK_ID_PARAM]);
  if (!taskId) return <EmptyLine line={TASK_PAGE_WORDS.gone} />;
  return <TaskScreen key={taskId} taskId={taskId} />;
}
