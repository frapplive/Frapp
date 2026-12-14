import { useLocalSearchParams, useRouter } from "expo-router";
import { canAll, TASK_CREATE_PERMISSIONS } from "@repo/validation";
import { FormGate } from "@/frapp/calendar/form-gate";
import {
  DuplicateTaskScreen,
  NewTaskScreen,
} from "@/frapp/tasks/task-form-screen";
import {
  CALENDAR_TASKS_PATH,
  EVENT_DUPLICATE_PARAM,
} from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * New task (3A9, #7008): `/x/task-new`, pushed over Calendar's Tasks, as
 * web's `/events?new=task`. Or `?duplicate=<id>`, a task's Duplicate
 * (#7897): filled in from that task once it is read, as web's
 * `?new=task&duplicate=`.
 */
export default function NewFrappTaskNew() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [EVENT_DUPLICATE_PARAM]?: string | string[];
  }>();
  const duplicateOf = firstParam(params[EVENT_DUPLICATE_PARAM]) ?? null;
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(CALENDAR_TASKS_PATH));
  };
  return (
    <FormGate
      allowed={(granted) => canAll(TASK_CREATE_PERMISSIONS, granted)}
      fallback={CALENDAR_TASKS_PATH}
    >
      {duplicateOf ? (
        <DuplicateTaskScreen
          key={duplicateOf}
          taskId={duplicateOf}
          onClose={close}
        />
      ) : (
        <NewTaskScreen onClose={close} />
      )}
    </FormGate>
  );
}
