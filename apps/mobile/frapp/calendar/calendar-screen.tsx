import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { localIsoDate, parseBareDateLocalNoon } from "@repo/formatting";
import {
  CALENDAR_WORDS,
  calendarFilterCount,
  clearCalendarFilters,
  useCalendarData,
  useCalendarSchedule,
  useNow,
  type CalendarData,
  type CalendarScope,
  type CalendarViewKey,
} from "@repo/hooks";
import {
  useCalendarTaskView,
  type TaskViewScope,
} from "@repo/hooks/calendar-task-view";
import { useKeptView } from "@repo/hooks/kept-view";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  EVENT_CREATE_PERMISSIONS,
  SHELL_PLACE_NAMES,
  TASK_CREATE_PERMISSIONS,
  canAll,
  newThingLabel,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SHELL_PATHS, newEventPath } from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { color, size, space, text } from "@repo/theme/phone";
import { Checkbox } from "../ui/checkbox";
import { Chip, EventDot } from "../ui/chip";
import { FilterButton } from "../ui/filter-button";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { Choice, ViewSwitch } from "../ui/segments";
import { ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { ScheduleBars } from "./calendar-bars";
import { MonthView } from "./month-view";
import { ScheduleView } from "./schedule-view";
import { TaskMenuHost } from "../tasks/task-menu";
import { TasksView } from "./tasks-view";

const VIEWS = [
  { value: "schedule", label: CALENDAR_WORDS.schedule },
  { value: "month", label: CALENDAR_WORDS.month },
  { value: "tasks", label: CALENDAR_WORDS.tasks },
] as const satisfies readonly { value: CalendarViewKey; label: string }[];

const SCOPES = [
  { value: "mine", label: CALENDAR_WORDS.mine },
  { value: "chapter", label: CALENDAR_WORDS.chapter },
] as const satisfies readonly { value: CalendarScope; label: string }[];

/**
 * "Shown on Calendar" (R2Phones, R15Required), web's
 * `calendar/calendar-filters.tsx` in the phone's filter sheet: Mine or
 * Whole chapter, Required only, the event types (the legend and the
 * filter), then Tasks and Birthdays. Each takes effect as it is set.
 */
function CalendarFilterSheet({ data }: { data: CalendarData }) {
  const { picks, setPicks, types } = data;
  const toggleType = (id: string, on: boolean) => {
    const hidden = new Set(picks.hiddenTypes);
    if (on) hidden.delete(id);
    else hidden.add(id);
    setPicks({ hiddenTypes: hidden });
  };
  return (
    <View style={styles.sheet}>
      <Choice
        label={CALENDAR_WORDS.scope}
        options={SCOPES}
        value={picks.scope}
        onChange={(scope) => setPicks({ scope })}
      />
      <View style={styles.switchRow}>
        <Text style={styles.switchWords}>{CALENDAR_WORDS.requiredOnly}</Text>
        <Switch
          label={CALENDAR_WORDS.requiredOnly}
          checked={picks.required}
          onCheckedChange={(required) => setPicks({ required })}
        />
      </View>
      {types.length > 0 ? (
        <View style={[styles.group, styles.ruled]}>
          {types.map((type) => (
            <Checkbox
              track="calendar-screen: type name"
              key={type.id}
              checked={!picks.hiddenTypes.has(type.id)}
              onCheckedChange={(on) => toggleType(type.id, on)}
              lead={type.color ? <EventDot type={type.color} /> : undefined}
            >
              {type.name}
            </Checkbox>
          ))}
        </View>
      ) : null}
      <View style={[styles.group, styles.ruled]}>
        <Checkbox
          checked={picks.showTasks}
          onCheckedChange={(showTasks) => setPicks({ showTasks })}
        >
          {CALENDAR_WORDS.showTasks}
        </Checkbox>
        <Checkbox
          checked={picks.showBirthdays}
          onCheckedChange={(showBirthdays) => setPicks({ showBirthdays })}
        >
          {CALENDAR_WORDS.showBirthdays}
        </Checkbox>
      </View>
    </View>
  );
}

/**
 * Calendar on the phone (R2Phones, R15Required; #7002, #7003), the second
 * tab: web's `calendar/calendar-page.tsx`. Schedule, Month and Tasks under
 * the title, the filter sheet beside it, and Required, while it is on, as a
 * chip under the views that clears it. What each view lists is worked out
 * once for both apps (`@repo/hooks/calendar-view`); Tasks (3A5, #7004) is
 * its own reads (`TasksView`, `@repo/hooks/calendar-task-view`).
 *
 * New event pushes its form (`/event-new`, 3A9 #7008), drawn only for who
 * may make one (`EVENT_CREATE_PERMISSIONS`) and greyed while the chapter's
 * plan holds writes; on Tasks it is New task (`/task-new`,
 * `TASK_CREATE_PERMISSIONS`), as web's.
 *
 * `initialPosting` (`?posting=<id>`, #7713) opens Tasks on Whole chapter
 * with that posting up for grabs held, as web's `?posting=`.
 */
export function CalendarScreen({
  initialView,
  initialDay,
  initialPosting,
}: {
  /** The view a link asks for; the one it was left on if none (#8644). */
  initialView?: CalendarViewKey;
  /** The day Month opens on, `YYYY-MM-DD` (an old day's link). */
  initialDay?: string;
  /** A posting up for grabs to hold in Tasks, on Whole chapter. */
  initialPosting?: string;
} = {}) {
  const router = useRouter();
  const now = new Date(useNow());
  // As this phone last saw them until the live ones land (#8691), so New
  // doesn't arrive late and take the filter's place. The form it opens checks
  // the live ones.
  const { permissions } = useShellLook().access;
  const canCreate = canAll(EVENT_CREATE_PERMISSIONS, permissions);
  const canGive = canAll(TASK_CREATE_PERMISSIONS, permissions);
  const hold = usePaidWriteHold();
  const [view, setView] = useKeptView<CalendarViewKey>(
    "calendar:view",
    "schedule",
    initialPosting ? "tasks" : initialView,
  );
  const [taskScope, setTaskScope] = useKeptView<TaskViewScope>(
    "calendar:tasks",
    "mine",
    initialPosting ? "chapter" : undefined,
  );
  const taskView = useCalendarTaskView(taskScope, {
    enabled: view === "tasks",
  });
  const today = localIsoDate(now);
  const [month, setMonth] = useKeptView("calendar:month", today, initialDay);
  const [selected, setSelected] = useKeptView(
    "calendar:day",
    today,
    initialDay,
  );
  const data = useCalendarData(now, parseBareDateLocalNoon(month) ?? now);
  const schedule = useCalendarSchedule(data, now);

  const newEvent =
    canCreate && !hold.chatOnly
      ? (day?: string) => router.push(newEventPath(day))
      : undefined;
  const newTask =
    canGive && !hold.chatOnly
      ? () => router.push(SHELL_PATHS.taskNew)
      : undefined;
  // What the bar's button makes: the view's own kind of thing.
  const make =
    view === "tasks"
      ? newTask && {
          thing: CALENDAR_WORDS.task,
          track: "New task",
          symbol: "task" as const,
          open: newTask,
        }
      : newEvent && {
          thing: CALENDAR_WORDS.event,
          track: "New event",
          symbol: "addToCalendar" as const,
          open: () => newEvent(),
        };

  let body;
  if (view === "tasks") {
    body = (
      <TasksView
        view={taskView}
        scope={taskScope}
        onScope={setTaskScope}
        onNew={newTask}
        unmet={hold.hold}
        posting={initialPosting}
      />
    );
  } else if (data.failed) {
    body = (
      <ErrorCard
        title={CALENDAR_WORDS.cantLoad}
        retrying={data.retrying}
        onRetry={data.retry}
      />
    );
  } else if (data.loading && view === "schedule") {
    body = <ScheduleBars />;
  } else if (view === "schedule") {
    body = (
      <ScheduleView
        schedule={schedule}
        waiting={data.tasksLoading}
        onOverdue={() => setView("tasks")}
        onNew={newEvent}
        unmet={hold.hold}
        onClearFilters={clearCalendarFilters(data)}
      />
    );
  } else {
    body = (
      <MonthView
        data={data}
        now={now}
        month={month}
        onMonth={setMonth}
        selected={selected}
        onSelect={setSelected}
        onNew={newEvent}
        unmet={hold.hold}
      />
    );
  }

  return (
    <Screen
      bar={{
        main: make
          ? {
              label: newThingLabel(make.thing),
              track: make.track,
              symbol: make.symbol,
              unmet: hold.hold,
              onPress: () => make.open(),
            }
          : null,
      }}

      refreshable
      header={
        <Header
          title={SHELL_PLACE_NAMES.calendar}
          filter={
            <FilterButton
              title={CALENDAR_WORDS.shown}
              count={calendarFilterCount(data.picks)}
            >
              <CalendarFilterSheet data={data} />
            </FilterButton>
          }
          views={
            <ViewSwitch
              label={CALENDAR_WORDS.views}
              views={VIEWS}
              value={view}
              onChange={setView}
            />
          }
        />
      }
    >
      <View style={styles.body}>
        <ReadOnlyRow />
        {data.picks.required && view !== "tasks" ? (
          <View style={styles.chip}>
            <Chip
              label={CALENDAR_WORDS.required}
              onRemove={() => data.setPicks({ required: false })}
              removeLabel={CALENDAR_WORDS.clearRequired}
            />
          </View>
        ) : null}
        {/* A task row's long press is the task's menu (#8003). */}
        <TaskMenuHost>{body}</TaskMenuHost>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3] },
  chip: { paddingHorizontal: size.screenInset },
  sheet: { gap: space[3] },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
  },
  switchWords: { ...text("body"), color: color.text, flex: 1 },
  group: { gap: space[0.5] },
  ruled: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
    paddingTop: space[2],
  },
});
