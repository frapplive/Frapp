import { useRouter } from "expo-router";
import { NewTaskScreen } from "@/frapp/tasks/task-form-screen";
import { CALENDAR_TASKS_PATH } from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";

/**
 * New task (3A9, #7008): `/x/task-new`, pushed over Calendar's Tasks, as
 * web's `/events?new=task`.
 */
export default function NewFrappTaskNew() {
  const router = useRouter();
  return (
    <NewTaskScreen
      onClose={() => {
        if (router.canGoBack()) router.back();
        else router.replace(asRoute(CALENDAR_TASKS_PATH));
      }}
    />
  );
}
