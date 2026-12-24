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
import { Header } from "../ui/header";
import { useAccent } from "../ui/provider";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonLine, SkeletonRow } from "../ui/states";
import type { MenuEntry } from "../ui/menu";
import { Row } from "../ui/row";
import { Symbol } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";

/**
 * A row of This time last year (#7811) in Calendar's Tasks view, web's
 * `LastYearRowView` (`apps/web/frapp/calendar/last-year.tsx`): last year's
 * event or task with the line saying when it was. A tap opens the form
 * filled in from it (Add to calendar, Create task); its "..." and a long
 * press have Already planned and Not this year, each saved at once with a
 * toast.
 */
export function LastYearRowView({
  row,
}: {
  row: Extract<TaskViewRow, { kind: "last-year" }>;
}) {
  const accept = useAcceptAiSuggestion();
  const decide = useLastYearDecide();
  const accent = useAccent();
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
    <Row
      size="base"
      lead={<Symbol name="history" tint={accent.text} />}
      title={row.title}
      meta={row.meta}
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
 * longer waiting, or an event that can't be read, says so and goes back.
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
  if (form.status !== "ready") {
    return (
      <Screen refreshable header={<Header lead="back" onLead={onLeave} />}>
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
      onCreated={(id) => {
        if (!id) return onLeave();
        form.made(id);
        toast({ line: LAST_YEAR_COPY.eventAdded });
        onMade(id);
      }}
    />
  );
}
