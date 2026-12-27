"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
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
import type { MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { Skeleton, SkeletonLine, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { PressedTask } from "../ui/task-card";
import { errorToast, toast } from "../ui/toast";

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
              row.what === "event" ? (
                <Symbol name="calendar" />
              ) : (
                <Symbol name="plus" />
              ),
            onSelect: () => router.push(form),
          },
        ]
      : []),
    {
      label: LAST_YEAR_COPY.alreadyDoing,
      icon: <Symbol name="check" />,
      disabled: decide.pending !== null,
      onSelect: () => void say(decide.alreadyPlanned(row.suggestionId)),
    },
    {
      label: LAST_YEAR_COPY.dismiss,
      icon: <Symbol name="close" />,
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
      menu={entries}
      menuLabel={LAST_YEAR_COPY.more(row.title)}
      more
    />
  );
}

/** What shows while a form reads its suggestion: the form's own frame. */
function FormLoading() {
  return (
    <Pane>
      <PaneBody>
        <Skeleton label={LAST_YEAR_COPY.loading}>
          <SkeletonLine />
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
      </PaneBody>
    </Pane>
  );
}

/** Says why a form can't open, once, and leaves. */
function useLeaveOnFailure(line: string | null, onLeave: () => void) {
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  });
  useEffect(() => {
    if (!line) return;
    errorToast({ line, track: "last-year: line" });
    leave.current();
  }, [line]);
}

/**
 * Add to calendar (#7811, `?new=1&suggestion=<id>`): New event filled in
 * from last year's event, once it is read (`useLastYearEventForm`). Made,
 * the suggestion records the new event and the new event's page opens. A
 * suggestion no longer waiting, or an event that can't be read, says so
 * and leaves.
 */
export function LastYearEventPlace({
  suggestionId,
  onLeave,
}: {
  suggestionId: string;
  onLeave: (createdId: string | null) => void;
}) {
  const form = useLastYearEventForm(suggestionId);
  useLeaveOnFailure(form.status === "failed" ? form.line : null, () =>
    onLeave(null),
  );
  if (form.status !== "ready") return <FormLoading />;
  return (
    <NewEventPane
      width="fill"
      template={form.template}
      onClose={() => onLeave(null)}
      onCreated={(id) => {
        if (id) {
          form.made(id);
          toast({ line: LAST_YEAR_COPY.eventAdded });
        }
        onLeave(id);
      }}
    />
  );
}

/**
 * Create task (#7811, `?new=task&suggestion=<id>`): New task's form on
 * last year's task, whose Create task accepts the suggestion with what the
 * form holds, as Change before creating does for the minutes'.
 */
export function LastYearTaskPlace({
  suggestionId,
  onLeave,
}: {
  suggestionId: string;
  onLeave: () => void;
}) {
  const suggestion = useLastYearSuggestion(suggestionId);
  const seed =
    suggestion.status === "ready" ? lastYearTaskSeed(suggestion.item) : null;
  const failure =
    suggestion.status === "gone" || (suggestion.status === "ready" && !seed)
      ? LAST_YEAR_COPY.gone
      : suggestion.status === "error"
        ? LAST_YEAR_COPY.cantLoad
        : null;
  useLeaveOnFailure(failure, onLeave);
  if (!seed) return <FormLoading />;
  return (
    <SuggestionTaskPane seed={seed} onClose={onLeave} onCreated={onLeave} />
  );
}
