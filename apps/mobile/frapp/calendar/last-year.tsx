import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { eventFormDraftLastYear } from "@repo/chat-core/event-form";
import { useAcceptAiSuggestion, useEvent, useMyPermissions } from "@repo/hooks";
import type { TaskViewRow } from "@repo/hooks/calendar-task-view";
import { editableEventOf } from "@repo/hooks/event-edit-target";
import {
  useLastYearDecide,
  useLastYearSuggestion,
} from "@repo/hooks/last-year-suggestions";
import { can, LAST_YEAR_COPY } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { NewEventScreen } from "../events/event-form-screen";
import { handSuggestionChange } from "../events/suggestion-change";
import { changeSuggestionPath, lastYearEventPath } from "../shell/places";
import { accent } from "../theme";
import type { MenuEntry } from "../ui/menu";
import { Row } from "../ui/row";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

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
  const say = async (outcome: Promise<{ line: string }>) =>
    toast({ line: (await outcome).line });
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
    {
      label:
        row.what === "event"
          ? LAST_YEAR_COPY.addEvent
          : LAST_YEAR_COPY.createTask,
      icon: row.what === "event" ? "addToCalendar" : "plus",
      onSelect: open,
    },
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
      onOpen={open}
      menu={menu}
      more
    />
  );
}

/**
 * Add to calendar (#7811), `/x/event-new?suggestion=<id>`: New event filled
 * in from last year's event (`eventFormDraftLastYear`), once the suggestion
 * and the event are read. Made, the suggestion records the new event and
 * is no longer offered; if that doesn't land, the weekly check sees the
 * event and takes the suggestion back. One no longer waiting, or an event
 * that can't be read, says so and goes back.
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
  const suggestion = useLastYearSuggestion(suggestionId);
  const item = suggestion.status === "ready" ? suggestion.item : null;
  const read = useEvent(item?.kind === "event" ? item.source.id : "");
  const granted = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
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
    leave.current();
  }, [failed, suggestion.status]);
  if (!event || !item) return null;
  return (
    <NewEventScreen
      key={suggestionId}
      template={{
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
      }}
      onClose={onLeave}
      onCreated={(id) => {
        if (!id) return onLeave();
        void accept
          .mutateAsync({ id: suggestionId, eventId: id })
          .catch(() => undefined);
        toast({ line: LAST_YEAR_COPY.eventAdded });
        onMade(id);
      }}
    />
  );
}
