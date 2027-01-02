"use client";

import { useEffect, useState } from "react";
import {
  EVENT_FORM_LABELS,
  eventFormDraftDuplicate,
  handEventFormPrefill,
  handedEventFormName,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { useEvent, useMyPermissions, useViewerUserId } from "@repo/hooks";
import {
  editableEventOf,
  eventEditOpensFor,
} from "@repo/hooks/event-edit-target";
import { usePostingPage } from "@repo/hooks/posting-page";
import { useTaskDuplicate } from "@repo/hooks/use-task-form";
import { useTaskPage } from "@repo/hooks/use-task-page";
import {
  can,
  canAll,
  EVENT_CREATE_PERMISSIONS,
  eventWebHref,
  isMinutesPart,
  TASK_CREATE_PERMISSIONS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "@repo/ui/web/page-move";
import { AskEditForm, AskNewEventForm } from "../ask/ask-drafted-form";
import { validDayParam } from "../calendar/calendar-address";
import { LastYearEventForm, LastYearTaskForm } from "../calendar/last-year";
import { MinutesEditorPage } from "../minutes/minutes-editor";
import { recordAt } from "../shell/opens-as";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { useAddress, useNamesOpener } from "../shell/use-address";
import { PostingPage } from "../tasks/posting-page";
import { EditPostingPane, EditTaskPane, NewTaskPane } from "../tasks/task-form";
import { TaskPage } from "../tasks/task-page";
import { CouncilVisitPage } from "./council-visit-page";
import { EditEventPane, NewEventPane } from "./event-form";
import { EventPage } from "./event-page";
import {
  MinutesItemForm,
  SuggestedEventForm,
  SuggestedTaskForm,
} from "./minutes-forms";
import { MinutesPartPage } from "./minutes-part";

const P = WEB_ADDRESS_PARAMS.events;

/**
 * What Calendar's address opens over a page (`shell/opens-as.ts`): an event
 * or a part of its minutes, a council's event, a task, a task up for grabs,
 * the form each is changed in, New event and New task, and minutes being
 * written. Calendar needn't be the page under it.
 */
export function CalendarRecord() {
  const params = useSearchParams();
  const record = recordAt(`${usePathname()}?${params}`);
  const id = record?.id ?? "";
  switch (record?.kind) {
    case "event": {
      const part = params.get(P.part);
      // Another event starts its page afresh: no dialog carries over.
      return isMinutesPart(part) ? (
        <MinutesPartPage key={`${id}-${part}`} eventId={id} part={part} />
      ) : (
        <EventPage key={id} eventId={id} />
      );
    }
    case "edit-event": {
      const drafted = params.get(P.ask);
      return drafted ? (
        <AskEditForm key={drafted} suggestionId={drafted} eventId={id} />
      ) : (
        <EditEvent key={id} eventId={id} />
      );
    }
    case "new-event":
      return <NewEvent />;
    case "council-visit":
      return <CouncilVisitPage key={id} eventId={id} />;
    case "task":
      return <TaskPage key={id} taskId={id} />;
    case "edit-task":
      return <EditTask key={id} taskId={id} openWho={params.has(P.who)} />;
    case "new-task":
      return <NewTask />;
    case "posting":
      return <PostingPage key={id} postingId={id} />;
    case "edit-posting":
      return <EditPosting key={id} postingId={id} />;
    case "edit-minutes":
      // Other minutes start the page afresh: no typing carries over.
      return <MinutesEditorPage key={id} meetingId={id} />;
    default:
      return null;
  }
}

/**
 * Whether the viewer may use a form their address opened: it opens only for
 * who may save it, as its button is drawn. Anyone else leaves it.
 */
function useFormOpens(needs: Parameters<typeof canAll>[0]): boolean {
  const read = useMyPermissions();
  const granted = read.data?.permissions;
  const opens = canAll(needs, granted);
  useLeaveUnopened(!opens && (granted !== undefined || read.isError));
  return opens;
}

/** New event (`?new=1`), on `&day=`'s day, or filled in from another. */
function NewEvent() {
  const params = useSearchParams();
  const router = useRouter();
  const { finish } = useAddress();
  const opens = useFormOpens(EVENT_CREATE_PERMISSIONS);
  const rawDay = params.get(P.day);
  // What a month's square or a chat handed the form, once.
  const [name] = useState(() => handedEventFormName(rawDay));
  useEffect(() => () => handEventFormPrefill(null), []);
  if (!opens) return <OpeningForm heading={EVENT_FORM_LABELS.newTitle} />;
  /** The event it made, in the form's place. */
  const made = (id: string | null) =>
    id ? router.replace(eventWebHref(id)) : finish();
  const suggestion = params.get(P.suggestion);
  const minutes = params.get(P.minutes);
  if (suggestion) {
    return minutes ? (
      <SuggestedEventForm meetingId={minutes} suggestionId={suggestion} />
    ) : (
      <LastYearEventForm suggestionId={suggestion} onCreated={made} />
    );
  }
  const drafted = params.get(P.ask);
  if (drafted) {
    return <AskNewEventForm suggestionId={drafted} onCreated={made} />;
  }
  const duplicateOf = params.get(P.duplicate);
  if (duplicateOf) {
    return <DuplicateEvent eventId={duplicateOf} onCreated={made} />;
  }
  return (
    <NewEventPane
      prefill={{
        ...(rawDay ? { date: rawDay } : {}),
        ...(name ? { name } : {}),
      }}
      onClose={() => finish()}
      onCreated={made}
    />
  );
}

/**
 * An event's Duplicate (#7897, `?new=1&duplicate=<id>`): New event filled
 * in from it once it is read, as a one-time event a week at a time ahead of
 * now (`eventFormDraftDuplicate`), kept under its own key so it never takes
 * Calendar's blank draft. An event that can't be read (deleted, not theirs
 * to see, or the read failed) says so and leaves.
 */
function DuplicateEvent({
  eventId,
  onCreated,
}: {
  eventId: string;
  onCreated: (createdId: string | null) => void;
}) {
  const { finish } = useAddress();
  const read = useEvent(eventId);
  const granted = useMyPermissions().data?.permissions;
  const event = editableEventOf(read.data);
  useLeaveUnopened(!event && read.isError ? EVENT_FORM_LABELS.cantOpen : null);
  if (!event) return <OpeningForm heading={EVENT_FORM_LABELS.newTitle} />;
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
      template={template}
      onClose={() => finish()}
      onCreated={onCreated}
    />
  );
}

/**
 * An event's Edit (`&edit=1`, 3A9, #7008), for an `events:update` holder or
 * whoever made the event (Paul, 2026-12-16; `eventEditOpensFor`).
 */
function EditEvent({ eventId }: { eventId: string }) {
  const { finish } = useAddress();
  const read = useEvent(eventId);
  const granted = useMyPermissions();
  const opens = eventEditOpensFor({
    permissions: granted.data?.permissions as readonly string[] | undefined,
    viewerId: useViewerUserId(),
    event: read.data,
    eventFailed: read.isError,
  });
  useLeaveUnopened(
    opens === false || (granted.data === undefined && granted.isError),
  );
  if (!opens) return <OpeningForm heading={EVENT_FORM_LABELS.editTitle} />;
  return (
    <EditEventPane
      eventId={eventId}
      onClose={() => finish()}
      // A series save can rebuild the meeting on screen with a new id.
      onSaved={(rebuilt) => finish({ opener: rebuilt ? "event" : undefined })}
    />
  );
}

/** New task (`?new=task`), due on `&day=`'s day, or filled in from another. */
function NewTask() {
  const params = useSearchParams();
  const { finish } = useAddress();
  const opens = useFormOpens(TASK_CREATE_PERMISSIONS);
  if (!opens) return <OpeningForm heading={TASK_FORM_LABELS.newTitle} />;
  const suggestion = params.get(P.suggestion);
  const minutes = params.get(P.minutes);
  if (suggestion) {
    return minutes ? (
      <SuggestedTaskForm meetingId={minutes} suggestionId={suggestion} />
    ) : (
      <LastYearTaskForm suggestionId={suggestion} />
    );
  }
  const item = params.get(P.item);
  if (minutes && item) {
    return (
      <MinutesItemForm
        key={`${minutes}:${item}`}
        meetingId={minutes}
        index={Number(item)}
      />
    );
  }
  const duplicateOf = params.get(P.duplicate);
  if (duplicateOf) return <DuplicateTask taskId={duplicateOf} />;
  const day = validDayParam(params.get(P.day));
  return (
    <NewTaskPane
      prefill={day ? { due: day } : undefined}
      onClose={() => finish()}
    />
  );
}

/**
 * A task's Duplicate (#7897, `?new=task&duplicate=<id>`): New task filled
 * in from it once its page has read it (`useTaskDuplicate`). A task that
 * can't be read says so and leaves.
 */
function DuplicateTask({ taskId }: { taskId: string }) {
  const { finish } = useAddress();
  const { page, duplicate } = useTaskDuplicate(taskId);
  useLeaveUnopened(
    page.status === "gone" || page.status === "error"
      ? TASK_FORM_LABELS.cantOpen
      : null,
  );
  return duplicate ? (
    <NewTaskPane duplicate={duplicate} onClose={() => finish()} />
  ) : (
    <OpeningForm heading={TASK_FORM_LABELS.newTitle} />
  );
}

/** A task's Edit. A Reassign (`&who=1`) opens it with the people picker open. */
function EditTask({ taskId, openWho }: { taskId: string; openWho: boolean }) {
  const { finish } = useAddress();
  const page = useTaskPage(taskId);
  const ready = page.status === "ready" ? page : null;
  useLeaveUnopened(page.status !== "loading" && !ready?.controls.edit);
  useNamesOpener(ready?.task.title);
  return ready?.controls.edit ? (
    <EditTaskPane
      task={ready.task}
      onClose={() => finish()}
      openWho={openWho}
    />
  ) : (
    <OpeningForm heading={TASK_FORM_LABELS.editTitle} />
  );
}

/** Edit on a task up for grabs (#7840), for a manager. */
function EditPosting({ postingId }: { postingId: string }) {
  const { finish } = useAddress();
  const page = usePostingPage(postingId);
  const ready = page.status === "ready" ? page : null;
  useLeaveUnopened(page.status !== "loading" && !ready?.canManage);
  useNamesOpener(ready?.posting.title);
  return ready?.canManage ? (
    <EditPostingPane posting={ready.posting} onClose={() => finish()} />
  ) : (
    <OpeningForm heading={TASK_FORM_LABELS.editTitle} />
  );
}
