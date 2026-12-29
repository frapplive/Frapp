"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { CALENDAR_WORDS } from "@repo/hooks";
import {
  TASK_VIEW_WORDS,
  taskViewScopeOf,
  useCalendarTaskView,
  type TaskViewScope,
} from "@repo/hooks/calendar-task-view";
import { useKeptView } from "@repo/hooks/kept-view";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  TASK_CREATE_PERMISSIONS,
  WEB_ADDRESS_PARAMS,
  canAll,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import {
  CHAT_PATH,
  newIntentPath,
  PLACE_PATHS,
  shellPage,
} from "../shell/pages";
import { useCameBack, useSettleHere } from "../shell/place-address";
import { ReadOnlyRow } from "../shell/read-only-row";
import { TaskMenuHost } from "../tasks/task-menu";
import { CALENDAR_POSTING_PARAM, NEW_TASK_INTENT } from "../tasks/task-paths";
import { Pane, PaneBody } from "../ui/pane";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { ViewWord } from "@repo/ui/web/view-word";
import { useCalendarMoves } from "./calendar-moves";
import { openFromList, PANEL_LIST_MARK } from "./calendar-panel";
import { TasksView } from "./tasks-view";
import { useRouter } from "@repo/ui/web/page-move";

const NEW_TASK_PATH = newIntentPath(PLACE_PATHS.calendar, NEW_TASK_INTENT);

/**
 * Tasks (#9143), a page of its own under Calendar at `/events?view=tasks`, as
 * the phone's `calendar/tasks-screen.tsx`: whose they are is the word beside
 * its name, and its button is New task (`TASK_CREATE_PERMISSIONS`).
 * `?posting=<id>` opens it on All with that one held in Up for grabs
 * (#7713), and `?whose=chapter` on All.
 */
export function TasksPage({
  hidden = false,
}: {
  /** As `CalendarPage`'s. */
  hidden?: boolean;
} = {}) {
  const router = useRouter();
  const go = useCalendarMoves();
  const params = useSearchParams();
  const calendar = shellPage(PLACE_PATHS.calendar);
  const openPosting = params.get(CALENDAR_POSTING_PARAM)?.trim() || undefined;
  // What a link asked for is read once; the posting open now is read live.
  const [posting] = useState(openPosting);
  const whose = params.get(WEB_ADDRESS_PARAMS.events.whose);
  const cameBack = useCameBack();
  const [asked, setAsked] = useKeptView<TaskViewScope>(
    "calendar:tasks",
    "mine",
    cameBack
      ? undefined
      : posting
        ? "chapter"
        : whose !== null
          ? taskViewScopeOf(whose)
          : undefined,
  );
  const view = useCalendarTaskView(asked);
  const { permissions } = useShellLook().access;
  const settle = useSettleHere();
  const hold = usePaidWriteHold();
  const newTask =
    canAll(TASK_CREATE_PERMISSIONS, permissions) && !hold.chatOnly
      ? () => go.open(NEW_TASK_PATH)
      : undefined;
  return (
    <Pane
      hidden={hidden}
      onClickCapture={(event) => {
        settle();
        openFromList(event);
      }}
      {...{ [PANEL_LIST_MARK]: "" }}
    >
      <PaneHeader
        title={CALENDAR_WORDS.tasks}
        path={{
          from: calendar.title,
          onBack: go.leaveTasks,
        }}
        word={
          <ViewWord
            label={TASK_VIEW_WORDS.scope}
            views={view.scopes}
            value={view.scope}
            onChange={setAsked}
          />
        }
        action={
          newTask ? (
            <NewButton
              thing={CALENDAR_WORDS.task}
              unmet={hold.hold}
              onClick={newTask}
            />
          ) : undefined
        }
        onClose={calendar.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody keep={`tasks:${view.scope}`}>
        <ReadOnlyRow />
        <TaskMenuHost>
          <TasksView
            view={view}
            scope={view.scope}
            onNew={newTask}
            unmet={hold.hold}
            posting={posting}
            openPosting={openPosting}
          />
        </TaskMenuHost>
      </PaneBody>
    </Pane>
  );
}
