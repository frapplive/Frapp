"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  eventFormDraftLastYear,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import {
  useAcceptAiSuggestion,
  useEvent,
  useMyPermissions,
} from "@repo/hooks";
import type { TaskViewRow } from "@repo/hooks/calendar-task-view";
import { editableEventOf } from "@repo/hooks/event-edit-target";
import {
  lastYearTaskSeed,
  useLastYearDecide,
  useLastYearSuggestion,
} from "@repo/hooks/last-year-suggestions";
import { can, LAST_YEAR_COPY } from "@repo/validation";
import { NewEventPane } from "../events/event-form";
import { SuggestionTaskPane } from "../tasks/task-form";
import { lastYearFormPath } from "../tasks/task-paths";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Row } from "../ui/row";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";

/**
 * A row of This time last year (#7811) in Calendar's Tasks view: last
 * year's event or task, with the line saying when it was. The row opens
 * the form filled in from it (Add to calendar, Create task); its ⋯ has
 * Already planned and Not this year, each saved at once with a toast. The
 * phone's `apps/mobile/frapp/calendar/last-year.tsx` draws the same.
 */
export function LastYearRowView({
  row,
}: {
  row: Extract<TaskViewRow, { kind: "last-year" }>;
}) {
  const router = useRouter();
  const decide = useLastYearDecide();
  const form = lastYearFormPath(row.what, row.suggestionId);
  const say = async (outcome: Promise<{ line: string }>) =>
    toast({ line: (await outcome).line });
  const entries: MenuEntry[] = [
    {
      label: row.what === "event" ? LAST_YEAR_COPY.addEvent : LAST_YEAR_COPY.createTask,
      icon: row.what === "event" ? <S.calendar /> : <S.plus />,
      onSelect: () => router.push(form),
    },
    {
      label: LAST_YEAR_COPY.alreadyDoing,
      icon: <S.check />,
      disabled: decide.pending !== null,
      onSelect: () => void say(decide.alreadyPlanned(row.suggestionId)),
    },
    {
      label: LAST_YEAR_COPY.dismiss,
      icon: <S.close />,
      disabled: decide.pending !== null,
      onSelect: () => void say(decide.notThisYear(row.suggestionId)),
    },
  ];
  return (
    <Row
      lead={
        <S.history
          aria-hidden="true"
          className="fr:size-icon fr:shrink-0 fr:text-accent-text"
        />
      }
      title={row.title}
      meta={row.meta}
      href={form}
      menu={entries}
      menuLabel={LAST_YEAR_COPY.more(row.title)}
      trailing={
        <MoreMenu
          size="small"
          label={LAST_YEAR_COPY.more(row.title)}
          entries={entries}
        />
      }
    />
  );
}

/**
 * Add to calendar (#7811, `?new=1&suggestion=<id>`): New event filled in
 * from last year's event (`eventFormDraftLastYear`), once the suggestion
 * and the event are read. Made, the suggestion records the new event and
 * is no longer offered; if that doesn't land, the weekly check sees the
 * event and takes the suggestion back. A suggestion no longer waiting, or
 * an event that can't be read, says so and leaves.
 */
export function LastYearEventPlace({
  suggestionId,
  onLeave,
  waiting,
}: {
  suggestionId: string;
  /** Drawn while it reads: Calendar, as Duplicate's is. */
  waiting: ReactNode;
  onLeave: (createdId: string | null) => void;
}) {
  const suggestion = useLastYearSuggestion(suggestionId);
  const item = suggestion.status === "ready" ? suggestion.item : null;
  const read = useEvent(item?.kind === "event" ? item.source.id : "");
  const granted = useMyPermissions().data?.permissions;
  const accept = useAcceptAiSuggestion();
  const event = editableEventOf(read.data);
  const failed =
    suggestion.status === "gone" ||
    (item !== null && item.kind !== "event") ||
    (!event && read.isError);
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  });
  useEffect(() => {
    if (!failed) return;
    toast({
      line:
        suggestion.status === "gone"
          ? LAST_YEAR_COPY.gone
          : LAST_YEAR_COPY.openFailed,
    });
    leave.current(null);
  }, [failed, suggestion.status]);
  if (!event || !item) return <>{waiting}</>;
  const template: EventFormTemplateOpening = {
    key: `last-year:${suggestionId}`,
    draft: eventFormDraftLastYear(
      event,
      new Date(),
      can("events:update", granted),
    ),
    channelId: null,
    // No conversation: nothing is posted, so nothing is tracked.
    track: () => {
      throw new Error("Last year's event posts no card.");
    },
  };
  return (
    <NewEventPane
      width="fill"
      template={template}
      onClose={() => onLeave(null)}
      onCreated={(id) => {
        if (id) {
          void accept
            .mutateAsync({ id: suggestionId, eventId: id })
            .catch(() => undefined);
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
  waiting,
}: {
  suggestionId: string;
  /** Drawn while it reads: Calendar. */
  waiting: ReactNode;
  onLeave: () => void;
}) {
  const suggestion = useLastYearSuggestion(suggestionId);
  const seed =
    suggestion.status === "ready" ? lastYearTaskSeed(suggestion.item) : null;
  const failed =
    suggestion.status === "gone" ||
    (suggestion.status === "ready" && !seed);
  const leave = useRef(onLeave);
  useEffect(() => {
    leave.current = onLeave;
  });
  useEffect(() => {
    if (!failed) return;
    toast({ line: LAST_YEAR_COPY.gone });
    leave.current();
  }, [failed]);
  if (!seed) return <>{waiting}</>;
  return (
    <SuggestionTaskPane seed={seed} onClose={onLeave} onCreated={onLeave} />
  );
}
