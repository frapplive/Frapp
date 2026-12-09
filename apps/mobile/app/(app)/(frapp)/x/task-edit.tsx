import { useLocalSearchParams, useRouter } from "expo-router";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { TaskEditScreen } from "@/frapp/tasks/task-form-screen";
import { TASK_ID_PARAM, taskPath } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * A task's Edit (3A9, #7008): `/x/task-edit?id=<id>`, pushed over the
 * task's screen, as web's `/events?task=<id>&edit=1`.
 */
export default function NewFrappTaskEdit() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [TASK_ID_PARAM]?: string | string[];
  }>();
  const taskId = firstParam(params[TASK_ID_PARAM]);
  if (!taskId) return <EmptyLine line={TASK_PAGE_WORDS.gone} />;
  return (
    <TaskEditScreen
      key={taskId}
      taskId={taskId}
      onClose={() => {
        if (router.canGoBack()) router.back();
        else router.replace(asRoute(taskPath(taskId)));
      }}
    />
  );
}
