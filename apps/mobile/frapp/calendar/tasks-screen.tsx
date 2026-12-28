import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { CALENDAR_WORDS } from "@repo/hooks";
import {
  TASK_VIEW_WORDS,
  useCalendarTaskView,
  type TaskViewScope,
} from "@repo/hooks/calendar-task-view";
import { useKeptView } from "@repo/hooks/kept-view";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  SHELL_PLACE_NAMES,
  TASK_CREATE_PERMISSIONS,
  canAll,
  newThingLabel,
} from "@repo/validation";
import { space } from "@repo/theme/phone";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SHELL_PATHS } from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { TaskMenuHost } from "../tasks/task-menu";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { ViewWord } from "@repo/ui/phone/view-word";
import { TasksView } from "./tasks-view";

/**
 * Tasks (#9143), a page of its own over Calendar: whose they are is the word
 * under its name, and its button is New task (`TASK_CREATE_PERMISSIONS`).
 */
export function TasksScreen({
  posting,
  whose,
}: {
  /** One up for grabs an address holds (`?posting=<id>`, #7713). */
  posting?: string;
  /** The scope an address asks for; the one left on without it. */
  whose?: TaskViewScope;
}) {
  const router = useRouter();
  const { permissions } = useShellLook().access;
  const hold = usePaidWriteHold();
  const [asked, setAsked] = useKeptView<TaskViewScope>(
    "calendar:tasks",
    "mine",
    posting ? "chapter" : whose,
  );
  const view = useCalendarTaskView(asked);
  const newTask =
    canAll(TASK_CREATE_PERMISSIONS, permissions) && !hold.chatOnly
      ? () => router.push(SHELL_PATHS.taskNew)
      : undefined;
  return (
    <Screen
      bar={{
        backTo: SHELL_PLACE_NAMES.calendar,
        main: newTask
          ? {
              label: newThingLabel(CALENDAR_WORDS.task),
              track: "New task",
              symbol: "task",
              unmet: hold.hold,
              onPress: newTask,
            }
          : null,
      }}
      keep={`tasks:${view.scope}`}
      refreshable
      header={
        <Header
          title={CALENDAR_WORDS.tasks}
          picture="taskCards"
          view={
            <ViewWord
              label={TASK_VIEW_WORDS.scope}
              views={view.scopes}
              value={view.scope}
              onChange={setAsked}
            />
          }
        />
      }
    >
      <View style={styles.body}>
        <ReadOnlyRow />
        <TaskMenuHost>
          <TasksView
            view={view}
            scope={view.scope}
            onNew={newTask}
            unmet={hold.hold}
            posting={posting}
          />
        </TaskMenuHost>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ body: { gap: space[3] } });
