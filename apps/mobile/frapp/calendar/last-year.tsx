import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { useAcceptAiSuggestion, useMyPermissions } from "@repo/hooks";
import type { TaskViewRow } from "@repo/hooks/calendar-task-view";
import {
  useLastYearDecide,
  type LastYearOutcome,
  useLastYearEventForm,
} from "@repo/hooks/last-year-suggestions";
import {
  canAll,
  EVENT_CREATE_PERMISSIONS,
  LAST_YEAR_COPY,
} from "@repo/validation";
import { asRoute } from "@/lib/href";
import { NewEventScreen } from "../events/event-form-screen";
import { handSuggestionChange } from "../events/suggestion-change";
import { changeSuggestionPath, lastYearEventPath } from "../shell/places";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonLine, SkeletonRow } from "@repo/ui/phone/skeleton";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { PressedTask } from "@repo/ui/phone/task-card";

/**
 * A card of This time last year (#7811) on the Tasks page, web's
 * `LastYearCard` (`apps/web/frapp/calendar/last-year.tsx`): last year's
 * event or task with the line saying when it was. A tap opens the form
 * filled in from it (Add to calendar, Create task); its "..." and a long
 * press have Already planned and Not this year, each saved at once with a
 * toast.
 */
export function LastYearCard({
  row,
}: {
  row: Extract<TaskViewRow, { kind: "last-year" }>;
}) {
  const accept = useAcceptAiSuggestion();
  const decide = useLastYearDecide();
  const granted = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  // Add to calendar only for who may create events (an officer may edit
  // events without it); the rest still decide it from the "...".
  const opens =
    row.what === "task" || canAll(EVENT_CREATE_PERMISSIONS, granted);
  const say = async (outcome: Promise<LastYearOutcome>) => {
    const { ok, line } = await outcome;
    (ok ? toast : errorToast)({ line, track: "last-year: line" });
  };
  const open = () => {
    if (row.what === "event") {
      router.push(asRoute(lastYearEventPath(row.suggestionId)));
      return;
    }
    const seed = row.seed;
    if (!seed) return;
    // New task's own screen over Calendar, as Change before creating opens
    // one from the minutes: its Create task accepts the suggestion.
    handSuggestionChange({
      seed,
      create: async (task) => {
        await accept.mutateAsync({ id: seed.suggestionId, task });
      },
    });
    router.push(asRoute(changeSuggestionPath()));
  };
  const menu: MenuEntry[] = [
    ...(opens
      ? [
          {
            label:
              row.what === "event"
                ? LAST_YEAR_COPY.addEvent
                : LAST_YEAR_COPY.createTask,
            icon:
              row.what === "event"
                ? ("addToCalendar" as const)
                : ("plus" as const),
            onSelect: open,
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
      symbol="history"
      title={row.title}
      line={row.meta}
      onOpen={opens ? open : undefined}
      menu={menu}
      more
    />
  );
}

/**
 * Add to calendar (#7811), `/event-new?suggestion=<id>`: New event filled
 * in from last year's event once it is read (`useLastYearEventForm`, which
 * web's form reads too), the screen's own frame and a skeleton until then.
 * Made, the suggestion records the new event and its screen opens. One no
 * longer waiting, or an event that can't be read, says so and goes back. One
 * someone else decides while the form is open is said and the form stays:
 * its card is gone, so nothing would open what was typed again.
 */
export function LastYearEventScreen({
  suggestionId,
  onLeave,
  onMade,
}: {
  suggestionId: string;
  onLeave: () => void;
  onMade: (eventId: string) => void;
}) {
  const form = useLastYearEventForm(suggestionId);
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  });
  const failure = form.status === "failed" ? form.line : null;
  useEffect(() => {
    if (!failure) return;
    errorToast({ line: failure, track: "last-year: failure" });
    leave.current();
  }, [failure]);
  const decided = form.status === "ready" && form.decided === "elsewhere";
  useEffect(() => {
    if (!decided) return;
    errorToast({ line: LAST_YEAR_COPY.gone, track: "last-year: decided" });
  }, [decided]);
  if (form.status !== "ready") {
    return (
      <Screen bar={{ onBack: onLeave }} refreshable>
        <Skeleton label={LAST_YEAR_COPY.loading}>
          <SkeletonLine />
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
      </Screen>
    );
  }
  return (
    <NewEventScreen
      key={suggestionId}
      template={form.template}
      onClose={onLeave}
      onCreated={(id) => (id ? onMade(id) : onLeave())}
      settle={(id) => {
        if (!id) return;
        form.made(id);
        toast({ line: LAST_YEAR_COPY.eventAdded });
      }}
    />
  );
}
