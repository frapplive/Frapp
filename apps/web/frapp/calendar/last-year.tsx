"use client";

import { EVENT_FORM_LABELS } from "@repo/chat-core/event-form";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { useMyPermissions } from "@repo/hooks";
import type { TaskViewRow } from "@repo/hooks/calendar-task-view";
import {
  lastYearTaskSeed,
  useLastYearDecide,
  type LastYearOutcome,
  useLastYearEventForm,
  useLastYearSuggestion,
} from "@repo/hooks/last-year-suggestions";
import {
  canAll,
  EVENT_CREATE_PERMISSIONS,
  LAST_YEAR_COPY,
} from "@repo/validation";
import { NewEventPane } from "../events/event-form";
import { SuggestionTaskPane } from "../tasks/task-form";
import { lastYearFormPath } from "../tasks/task-paths";
import type { MenuEntry } from "@repo/ui/web/menu";
import {
  leavesDecided,
  OpeningForm,
  useLeaveUnopened,
} from "../shell/opening-form";
import { useAddress, useOpenId } from "../shell/use-address";
import { errorToast, toast } from "@repo/ui/web/toast";
import { PressedTask } from "@repo/ui/web/task-card";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * A card of This time last year (#7811) on the Tasks page: last
 * year's event or task, with the line saying when it was. The card opens
 * the form filled in from it (Add to calendar, Create task); its ⋯ has
 * Already planned and Not this year, each saved at once with a toast. An
 * event's offers Add to calendar only to who may create events (an
 * officer may edit events without it); the rest still decide it from the
 * ⋯. The phone's `apps/mobile/frapp/calendar/last-year.tsx` draws the same.
 */
export function LastYearCard({
  row,
}: {
  row: Extract<TaskViewRow, { kind: "last-year" }>;
}) {
  const router = useRouter();
  const decide = useLastYearDecide();
  const granted = useMyPermissions().data?.permissions;
  const opens =
    row.what === "task" || canAll(EVENT_CREATE_PERMISSIONS, granted);
  const form = opens ? lastYearFormPath(row.what, row.suggestionId) : null;
  const say = async (outcome: Promise<LastYearOutcome>) => {
    const { ok, line } = await outcome;
    (ok ? toast : errorToast)({ line, track: "last-year: line" });
  };
  const entries: MenuEntry[] = [
    ...(form
      ? [
          {
            label:
              row.what === "event"
                ? LAST_YEAR_COPY.addEvent
                : LAST_YEAR_COPY.createTask,
            icon:
              row.what === "event" ? ("calendar" as const) : ("plus" as const),
            onSelect: () => router.push(form),
          },
        ]
      : []),
    {
      label: LAST_YEAR_COPY.alreadyDoing,
      icon: "check",
      disabled: decide.pending !== null,
      onSelect: () => void say(decide.alreadyPlanned(row.suggestionId)),
    },
    {
      label: LAST_YEAR_COPY.dismiss,
      icon: "close",
      disabled: decide.pending !== null,
      onSelect: () => void say(decide.notThisYear(row.suggestionId)),
    },
  ];
  return (
    <PressedTask
      track="Tasks last year"
      icon={"history"}
      title={row.title}
      line={row.meta}
      href={form ?? undefined}
      current={useOpenId("new-event", "new-task") === row.suggestionId}
      menu={entries}
      menuLabel={LAST_YEAR_COPY.more(row.title)}
      more
    />
  );
}

/**
 * Add to calendar (#7811, `?new=1&suggestion=<id>`): New event filled in
 * from last year's event, once it is read (`useLastYearEventForm`). Made,
 * the suggestion records the new event and the new event's page opens. A
 * suggestion no longer waiting, decided while the form is open too, or an
 * event that can't be read, says so and leaves.
 */
export function LastYearEventForm({
  suggestionId,
  onCreated,
}: {
  suggestionId: string;
  onCreated: (eventId: string | null) => void;
}) {
  const { finish } = useAddress();
  const form = useLastYearEventForm(suggestionId);
  useLeaveUnopened(
    form.status === "ready"
      ? leavesDecided(form.decided)
      : form.status === "failed"
        ? form.line
        : null,
  );
  if (form.status !== "ready") {
    return <OpeningForm heading={EVENT_FORM_LABELS.newTitle} />;
  }
  return (
    <NewEventPane
      template={form.template}
      onClose={() => finish()}
      onCreated={(id) => {
        if (id) {
          form.made(id);
          toast({ line: LAST_YEAR_COPY.eventAdded });
        }
        onCreated(id);
      }}
    />
  );
}

/**
 * Create task (#7811, `?new=task&suggestion=<id>`): New task's form on
 * last year's task, whose Create task accepts the suggestion with what the
 * form holds, as Change before creating does for the minutes'.
 */
export function LastYearTaskForm({ suggestionId }: { suggestionId: string }) {
  const { finish } = useAddress();
  const suggestion = useLastYearSuggestion(suggestionId);
  const seed =
    suggestion.status === "ready" ? lastYearTaskSeed(suggestion.item) : null;
  const failure =
    suggestion.status === "gone" || (suggestion.status === "ready" && !seed)
      ? LAST_YEAR_COPY.gone
      : suggestion.status === "error"
        ? LAST_YEAR_COPY.cantLoad
        : null;
  useLeaveUnopened(failure);
  if (suggestion.status !== "ready" || !seed) {
    return <OpeningForm heading={TASK_FORM_LABELS.newTitle} />;
  }
  return (
    <SuggestionTaskPane
      seed={seed}
      decided={suggestion.decided}
      onClose={() => finish()}
      onCreated={() => finish()}
    />
  );
}
