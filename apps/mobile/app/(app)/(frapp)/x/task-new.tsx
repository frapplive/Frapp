import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { canAll, TASK_CREATE_PERMISSIONS } from "@repo/validation";
import { FormGate } from "@/frapp/calendar/form-gate";
import {
  handActionItemTask,
  handedActionItemTask,
  handedSuggestionChange,
  handSuggestionChange,
} from "@/frapp/events/suggestion-change";
import {
  ActionItemTaskScreen,
  DuplicateTaskScreen,
  NewTaskScreen,
  SuggestionTaskScreen,
} from "@/frapp/tasks/task-form-screen";
import {
  CALENDAR_TASKS_PATH,
  EVENT_DUPLICATE_PARAM,
  TASK_ITEM_PARAM,
  TASK_SUGGESTION_PARAM,
} from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * New task (3A9, #7008): `/x/task-new`, pushed over Calendar's Tasks, as
 * web's `/events?new=task`. Or `?duplicate=<id>`, a task's Duplicate
 * (#7897): filled in from that task once it is read, as web's
 * `?new=task&duplicate=`. Or `?suggestion=1`, a suggested task's Change
 * before creating (#7976), pushed over its meeting so Back returns there:
 * opened on what the card handed, and gone back from when nothing was
 * handed (the app reopened on this address). Or `?item=1`, a minutes
 * row's Make a task (#6062), the same way over its action item.
 */
export default function NewFrappTaskNew() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [EVENT_DUPLICATE_PARAM]?: string | string[];
    [TASK_SUGGESTION_PARAM]?: string | string[];
    [TASK_ITEM_PARAM]?: string | string[];
  }>();
  const duplicateOf = firstParam(params[EVENT_DUPLICATE_PARAM]) ?? null;
  const suggesting = !!firstParam(params[TASK_SUGGESTION_PARAM]);
  // Taken once as the screen opens, and let go of when it goes, however
  // it goes (a swipe too), so no later visit opens on a suggestion already
  // dealt with.
  const [suggestion] = useState(() =>
    suggesting ? handedSuggestionChange() : null,
  );
  useEffect(
    () => () => {
      if (suggesting) handSuggestionChange(null);
    },
    [suggesting],
  );
  const making = !suggesting && !!firstParam(params[TASK_ITEM_PARAM]);
  const [item] = useState(() => (making ? handedActionItemTask() : null));
  useEffect(
    () => () => {
      if (making) handActionItemTask(null);
    },
    [making],
  );
  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(CALENDAR_TASKS_PATH));
  };
  if (suggesting) {
    // The suggestion's card decides who may accept it (only someone who
    // could create its task is shown one), so no gate of New task's own.
    return suggestion ? (
      <SuggestionTaskScreen
        seed={suggestion.seed}
        onCreate={suggestion.create}
        onClose={close}
      />
    ) : (
      <GoBack onBack={close} />
    );
  }
  if (making) {
    // The row offers it only to someone who may give tasks, and the route
    // holds them to it.
    return item ? (
      <ActionItemTaskScreen
        meetingId={item.meetingId}
        row={item.row}
        onClose={close}
      />
    ) : (
      <GoBack onBack={close} />
    );
  }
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

/** Nothing to open: goes back once, drawing nothing. */
function GoBack({ onBack }: { onBack: () => void }) {
  useEffect(() => {
    onBack();
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
