"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  EVENT_FORM_LABELS,
  eventFormDraftDuplicate,
  handEventFormPrefill,
  handedEventFormName,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import { useEvent, useMyPermissions, useViewerUserId } from "@repo/hooks";
import {
  editableEventOf,
  eventEditOpensFor,
} from "@repo/hooks/event-edit-target";
import { useTaskDuplicate } from "@repo/hooks/use-task-form";
import { useTaskPage } from "@repo/hooks/use-task-page";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import {
  can,
  canAll,
  EVENT_CREATE_PERMISSIONS,
  eventWebHref,
  TASK_CREATE_PERMISSIONS,
  ONE_SHOT_ADDRESS_PARAMS,
  WEB_ADDRESS_PARAMS,
  isMinutesPart,
} from "@repo/validation";
import {
  CalendarPanelHost,
  calendarDayPath,
  panelAddress,
  postingPanelAddress,
  validDayParam,
  type PanelItem,
} from "../calendar/calendar-panel";
import { besideTasks, useCalendarMoves } from "../calendar/calendar-moves";
import { CalendarPage } from "../calendar/calendar-page";
import { TasksPage } from "../calendar/tasks-page";
import { LastYearEventPlace, LastYearTaskPlace } from "../calendar/last-year";
import { MinutesEditorPage } from "../minutes/minutes-editor";
import { PLACE_PATHS } from "../shell/pages";
import { useReturnTo } from "../shell/place-address";
import { useWindowForm } from "../shell/use-window-form";
import { EditPostingPane, EditTaskPane, NewTaskPane } from "../tasks/task-form";
import { PostingPage } from "../tasks/posting-page";
import { usePostingPage } from "@repo/hooks/posting-page";
import {
  CALENDAR_POSTING_PARAM,
  CALENDAR_TASKS_PATH,
  CALENDAR_TASKS_VIEW,
  NEW_TASK_INTENT,
  taskFullPagePath,
  taskPagePath,
} from "../tasks/task-paths";
import { TaskPage } from "../tasks/task-page";
import { errorToast } from "@repo/ui/web/toast";
import { EditEventPane, NewEventPane } from "./event-form";
import { eventFullPagePath } from "./event-menu";
import { EventPage } from "./event-page";
import { CouncilVisitPage } from "./council-visit-page";
import { MeetingMinutesPage } from "./meeting-minutes-page";
import { MinutesPartPage } from "./minutes-part";

/**
 * What `/events` shows in the new look: minutes in the one-page editor
 * (`?minutes=<id>`, #7288), posted minutes with no event on their own page
 * (`?meeting=<id>`, #7809), a part of an event's minutes on its own page
 * (`&part=transcript`, #7287), an event's or a task's Edit (`&edit=1`, 3A9
 * #7008), the event its address names (`?event=<id>`; beside Calendar's
 * list, #8138, or on its own page with `&full=1`), the task it names
 * (`?task=<id>`, 3A8 #7007; beside Calendar's list, #8003, or on its own
 * page with `&full=1`), New event (`?new=1`, with `&day=` for its
 * day) or New task (`?new=task`), or Calendar, or its Tasks page
 * (`?view=tasks`). New event or New task with `&suggestion=<id>` is
 * This time last year's Add to calendar or Create task (#7811). A council's
 * event (`?council=<id>`, #8909) opens beside the list too.
 */
export function EventsPlace() {
  const go = useCalendarMoves();
  const params = useSearchParams();
  // A form closes to where it was opened from (#8644).
  const returnTo = useReturnTo();
  // Each form opens only for who may save it, as its button is drawn (and
  // as today's page let an address open its editor); anyone else, or while
  // the grants load, gets the page underneath.
  const granted = useMyPermissions().data?.permissions;
  const eventId = params.get(WEB_ADDRESS_PARAMS.events.event);
  const part = params.get(WEB_ADDRESS_PARAMS.events.part);
  const minutesId = params.get(WEB_ADDRESS_PARAMS.events.minutes);
  const meetingId = params.get(WEB_ADDRESS_PARAMS.events.meeting);
  const taskId = params.get(WEB_ADDRESS_PARAMS.events.task);
  const editing = params.get(WEB_ADDRESS_PARAMS.events.edit) !== null;
  const intent = params.get(ONE_SHOT_ADDRESS_PARAMS.new);
  const narrow = useWindowForm() !== "wide";
  // Calendar's days, or its Tasks page: a posting is listed in Tasks only.
  // A form's address doesn't say, so the one drawn last stays under it.
  const [list, setList] = useState<"days" | "tasks" | null>(null);
  const shown =
    params.get(WEB_ADDRESS_PARAMS.events.view) === CALENDAR_TASKS_VIEW ||
    params.get(CALENDAR_POSTING_PARAM) !== null
      ? "tasks"
      : "days";
  if (list !== shown && intent === null && !minutesId && !meetingId) {
    setList(shown);
  }
  const List = list === "tasks" ? TasksPage : CalendarPage;
  /** The event a form made, in the form's place beside the same list. */
  const showMade = (id: string) =>
    go.step(
      list === "tasks" ? besideTasks(eventWebHref(id)) : eventWebHref(id),
    );
  if (minutesId) {
    // Other minutes start the page afresh: no typing carries over.
    return <MinutesEditorPage key={minutesId} meetingId={minutesId} />;
  }
  if (meetingId) {
    // Posted minutes with no event (#7809), and a part of them.
    if (isMinutesPart(part)) {
      return (
        <MinutesPartPage
          key={`${meetingId}-${part}`}
          meetingId={meetingId}
          part={part}
        />
      );
    }
    return <MeetingMinutesPage key={meetingId} meetingId={meetingId} />;
  }
  /** Calendar with `node` open beside it, or in its place when narrow. */
  const beside = (item: PanelItem | null, node: ReactNode, keys = true) => (
    <CalendarPanelHost open={item} keys={keys}>
      <List hidden={narrow && node !== null} />
      {node}
    </CalendarPanelHost>
  );
  /** A form in Calendar's place, over it when it was opened from there. */
  const inPlace = (form: ReactNode) => (
    <CalendarPanelHost open={null} keys={false}>
      {list ? <List hidden /> : null}
      {form}
    </CalendarPanelHost>
  );
  // `&full=1` is the event or task on its own page, the panel's expand.
  const full = params.get(WEB_ADDRESS_PARAMS.events.full) !== null;
  // An event opens beside Calendar's list (#8138), as a task does.
  const eventBeside = eventId ? (
    <EventPage key={eventId} eventId={eventId} side narrow={narrow} />
  ) : null;
  if (eventId) {
    if (isMinutesPart(part)) {
      return (
        <MinutesPartPage
          key={`${eventId}-${part}`}
          eventId={eventId}
          part={part}
        />
      );
    }
    // A new event or task starts its page afresh: no dialog carries over.
    const page = full ? <EventPage key={eventId} eventId={eventId} /> : null;
    if (editing) {
      return (
        <EventEditPlace key={eventId} eventId={eventId} full={full}>
          {page ?? beside({ kind: "event", id: eventId }, eventBeside)}
        </EventEditPlace>
      );
    }
    if (page) return page;
  }
  const visitId = params.get(WEB_ADDRESS_PARAMS.events.council);
  if (visitId) {
    return beside(
      { kind: "council", id: visitId },
      <CouncilVisitPage key={visitId} eventId={visitId} narrow={narrow} />,
    );
  }
  const openWho = params.get(WEB_ADDRESS_PARAMS.events.who) !== null;
  // `&full=1` is the task on its own page (#8003, the panel's expand).
  if (taskId && full) {
    if (editing) {
      return (
        <EditTaskPlace key={taskId} taskId={taskId} openWho={openWho} full />
      );
    }
    return <TaskPage key={taskId} taskId={taskId} />;
  }
  const day = validDayParam(params.get(WEB_ADDRESS_PARAMS.events.day));
  const fromSuggestion = params.get(WEB_ADDRESS_PARAMS.events.suggestion);
  if (intent === NEW_TASK_INTENT && canAll(TASK_CREATE_PERMISSIONS, granted)) {
    if (fromSuggestion) {
      return (
        <LastYearTaskPlace
          key={fromSuggestion}
          suggestionId={fromSuggestion}
          onLeave={() => go.close(returnTo(CALENDAR_TASKS_PATH))}
        />
      );
    }
    const duplicateOf = params.get(WEB_ADDRESS_PARAMS.events.duplicate);
    if (duplicateOf) {
      return (
        <DuplicateTaskPlace
          key={duplicateOf}
          taskId={duplicateOf}
          onLeave={() => go.close(returnTo(CALENDAR_TASKS_PATH))}
          reading={<List />}
        />
      );
    }
    return inPlace(
      <NewTaskPane
        width="fill"
        prefill={day ? { due: day } : undefined}
        onClose={() =>
          go.close(returnTo(day ? calendarDayPath(day) : CALENDAR_TASKS_PATH))
        }
      />,
    );
  }
  if (
    intent !== null &&
    intent !== NEW_TASK_INTENT &&
    canAll(EVENT_CREATE_PERMISSIONS, granted)
  ) {
    if (fromSuggestion) {
      return (
        <LastYearEventPlace
          key={fromSuggestion}
          suggestionId={fromSuggestion}
          onLeave={(id) =>
            id ? showMade(id) : go.close(returnTo(CALENDAR_TASKS_PATH))
          }
        />
      );
    }
    const duplicateOf = params.get(WEB_ADDRESS_PARAMS.events.duplicate);
    if (duplicateOf) {
      return (
        <DuplicateEventPlace
          key={duplicateOf}
          eventId={duplicateOf}
          onLeave={(id) =>
            id ? showMade(id) : go.close(returnTo(PLACE_PATHS.calendar))
          }
          reading={<List />}
        />
      );
    }
    const rawDay = params.get(WEB_ADDRESS_PARAMS.events.day);
    const name = handedEventFormName(rawDay);
    const leavePath = day ? calendarDayPath(day) : PLACE_PATHS.calendar;
    return inPlace(
      <NewEventPane
        width="fill"
        prefill={{
          ...(rawDay ? { date: rawDay } : {}),
          ...(name ? { name } : {}),
        }}
        onClose={() => {
          handEventFormPrefill(null);
          go.close(returnTo(leavePath));
        }}
        onCreated={(id) => {
          handEventFormPrefill(null);
          if (!id) go.close(returnTo(leavePath));
          else if (day) go.step(panelAddress(params, { kind: "event", id }));
          else showMade(id);
        }}
      />,
    );
  }
  // A task opens beside the list (#8003), and its Edit there too; in a
  // narrow window it takes the list's place, which stays as it was under it.
  // Calendar is drawn in the same place either way, so opening and closing
  // a task keeps its view, its scope and where it was scrolled. A posting
  // up for grabs opens there the same way (`&posting=<id>`, #7840), and so
  // does its Edit, for a manager.
  const postingId =
    taskId || eventId ? null : params.get(CALENDAR_POSTING_PARAM);
  const open: PanelItem | null = eventId
    ? { kind: "event", id: eventId }
    : taskId
      ? { kind: "task", id: taskId }
      : postingId
        ? { kind: "posting", id: postingId }
        : null;
  const side = eventBeside ? (
    eventBeside
  ) : taskId ? (
    editing ? (
      <EditTaskPlace
        key={`${taskId}:edit`}
        taskId={taskId}
        openWho={openWho}
        narrow={narrow}
      />
    ) : (
      <TaskPage key={taskId} taskId={taskId} side narrow={narrow} />
    )
  ) : postingId ? (
    editing ? (
      <EditPostingPlace
        key={`${postingId}:edit`}
        postingId={postingId}
        narrow={narrow}
      />
    ) : (
      <PostingPage key={postingId} postingId={postingId} narrow={narrow} />
    )
  ) : null;
  return beside(open, side, !editing);
}

/**
 * An event's Edit (`&edit=1`, 3A9, #7008), for an `events:update` holder or
 * whoever made the event (Paul, 2026-12-16; `eventEditOpensFor`). Anyone
 * else, and everyone while that is still being read, gets the event's page.
 */
function EventEditPlace({
  eventId,
  full,
  children,
}: {
  eventId: string;
  /** Opened from the event's own page (`&full=1`): it goes back there. */
  full: boolean;
  /** What anyone the form doesn't open for gets: the event, as it was. */
  children: ReactNode;
}) {
  const { close } = useCalendarMoves();
  const returnTo = useReturnTo();
  const read = useEvent(eventId);
  const opens = eventEditOpensFor({
    permissions: useMyPermissions().data?.permissions as
      readonly string[] | undefined,
    viewerId: useViewerUserId(),
    event: read.data,
    eventFailed: read.isError,
  });
  if (!opens) return <>{children}</>;
  const back = () =>
    close(full ? eventFullPagePath(eventId) : returnTo(eventWebHref(eventId)));
  return (
    <EditEventPane
      eventId={eventId}
      onClose={back}
      // A series save can rebuild the meeting on screen with a new id.
      onSaved={(leave) => (leave ? close(PLACE_PATHS.calendar) : back())}
    />
  );
}

/**
 * A task's Duplicate (#7897, `?new=task&duplicate=<id>`): New task filled
 * in from it once its page has read it (`useTaskDuplicate`). A task that
 * can't be read says so and leaves.
 */
function DuplicateTaskPlace({
  taskId,
  onLeave,
  reading,
}: {
  taskId: string;
  onLeave: () => void;
  /** What shows while it reads: the list it was picked from. */
  reading: ReactNode;
}) {
  const { page, duplicate } = useTaskDuplicate(taskId);
  const failed = page.status === "gone" || page.status === "error";
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  });
  useEffect(() => {
    if (!failed) return;
    errorToast({ line: TASK_FORM_LABELS.cantOpen });
    leave.current();
  }, [failed]);
  if (!duplicate) return <>{reading}</>;
  return <NewTaskPane width="fill" duplicate={duplicate} onClose={onLeave} />;
}

/**
 * A task's Edit, once its page has read it; back to where it was opened
 * from after, the task's page when that was a link. A
 * Reassign (`&who=1`) opens it with the people picker open.
 */
function EditTaskPlace({
  taskId,
  openWho,
  full = false,
  narrow = false,
}: {
  taskId: string;
  openWho: boolean;
  /** On the task's own page (`&full=1`), not beside the list. */
  full?: boolean;
  narrow?: boolean;
}) {
  const { close } = useCalendarMoves();
  const returnTo = useReturnTo();
  const page = useTaskPage(taskId);
  const back = () =>
    close(full ? taskFullPagePath(taskId) : returnTo(taskPagePath(taskId)));
  const side = !full;
  if (page.status !== "ready" || !page.controls.edit) {
    return <TaskPage taskId={taskId} side={side} narrow={narrow} />;
  }
  return (
    <EditTaskPane
      task={page.task}
      onClose={back}
      openWho={openWho}
      width={side && !narrow ? "side" : "fill"}
    />
  );
}

/**
 * A posting's Edit (#7840), once its page has read it and for a manager;
 * back to the page after. Anyone else, or while it reads, gets the page.
 */
function EditPostingPlace({
  postingId,
  narrow,
}: {
  postingId: string;
  narrow: boolean;
}) {
  const { close } = useCalendarMoves();
  const params = useSearchParams();
  const page = usePostingPage(postingId);
  if (page.status !== "ready" || !page.canManage) {
    return <PostingPage postingId={postingId} narrow={narrow} />;
  }
  return (
    <EditPostingPane
      posting={page.posting}
      onClose={() => close(postingPanelAddress(params, postingId))}
      width={narrow ? "fill" : "side"}
    />
  );
}

/**
 * An event's Duplicate (#7897, `?new=1&duplicate=<id>`): New event filled
 * in from it once it is read, as a one-time event a week at a time ahead of
 * now (`eventFormDraftDuplicate`), kept under its own key so it never takes
 * Calendar's blank draft.
 */
function DuplicateEventPlace({
  eventId,
  onLeave,
  reading,
}: {
  eventId: string;
  onLeave: (createdId: string | null) => void;
  /** As `DuplicateTaskPlace`'s. */
  reading: ReactNode;
}) {
  const read = useEvent(eventId);
  const granted = useMyPermissions().data?.permissions;
  const event = editableEventOf(read.data);
  // An event that can't be read (deleted, not theirs to see, or the read
  // failed) says so and leaves, rather than waiting on Calendar forever.
  const failed = !event && read.isError;
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  });
  useEffect(() => {
    if (!failed) return;
    errorToast({ line: EVENT_FORM_LABELS.cantOpen });
    leave.current(null);
  }, [failed]);
  if (!event) return <>{reading}</>;
  const template: EventFormTemplateOpening = {
    key: `duplicate:${eventId}`,
    draft: eventFormDraftDuplicate(
      event,
      new Date(),
      can("events:update", granted),
    ),
    channelId: null,
    // No conversation: nothing is posted, so nothing is tracked.
    track: () => {
      throw new Error("A duplicate posts no card.");
    },
  };
  return (
    <NewEventPane
      width="fill"
      template={template}
      onClose={() => onLeave(null)}
      onCreated={(id) => onLeave(id)}
    />
  );
}
