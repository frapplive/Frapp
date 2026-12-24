import { useLocalSearchParams, useRouter } from "expo-router";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import {
  PostingEditScreen,
  TaskEditScreen,
} from "@/frapp/tasks/task-form-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import {
  POSTING_ID_PARAM,
  TASK_ID_PARAM,
  postingPath,
  taskPath,
} from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * A task's Edit (3A9, #7008): `/task-edit?id=<id>`, pushed over the
 * task's screen, as web's `/events?task=<id>&edit=1`. A posting up for
 * grabs's Edit (#7840) is `/task-edit?posting=<id>`, the same form in its
 * `posting` mode, as web's `&posting=<id>&edit=1`.
 */
export default function NewFrappTaskEdit() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [TASK_ID_PARAM]?: string | string[];
    [POSTING_ID_PARAM]?: string | string[];
  }>();
  const taskId = firstParam(params[TASK_ID_PARAM]);
  const postingId = firstParam(params[POSTING_ID_PARAM]);
  const backTo = (path: string) => () => {
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(path));
  };
  if (postingId) {
    return (
      <PostingEditScreen
        key={postingId}
        postingId={postingId}
        onClose={backTo(postingPath(postingId))}
      />
    );
  }
  if (!taskId) return <GoneScreen line={TASK_PAGE_WORDS.gone} />;
  return (
    <TaskEditScreen
      key={taskId}
      taskId={taskId}
      onClose={backTo(taskPath(taskId))}
    />
  );
}
