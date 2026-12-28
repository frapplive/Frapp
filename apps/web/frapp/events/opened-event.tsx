"use client";

import type { ComponentProps, ReactNode } from "react";
import type { EventFormDraft } from "@repo/chat-core/event-form";
import { useMemberDisplayNames } from "@repo/hooks";
import { EVENT_HEAD_EDIT_WORDS } from "@repo/hooks/event-head-edit";
import type { EventOver } from "@repo/hooks/event-over";
import type { EventPage } from "@repo/hooks/event-page";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import { OpenedDay } from "@repo/ui/web/day-ticket";
import { EventTicket } from "@repo/ui/web/event-ticket";
import {
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { FOCUS_CLASS, REACH_CLASS } from "@repo/ui/web/focus";
import { InPlaceSoon, InPlaceText } from "../ui/in-place";
import { pressAttributes } from "@repo/ui/web/press-name";
import { WhenInPlace, type EventHeadEditing } from "./event-head-edit";

/**
 * The event as its ticket, opened: when, where, who is here or how many
 * came, what it is and what it is about. Once it is over (`eventOver`) it is
 * its day's ticket, whose count opens who came where People is a page of its
 * own (`onPeople`). While someone records the meeting it says Recording, to
 * everyone who can open it (#8045). `children` is what is set on it. The
 * name is the header's `h1` too, read aloud there, so here it is drawn only.
 *
 * For whoever may edit it, the name, when, where and details are changed
 * where they are read (Paul, 2026-12-16): each fills and shows the pencil
 * on hover, and a press makes it a field in place (`InPlaceText`) or, for
 * when, opens When's controls under it (`WhenInPlace`). The rest of the
 * page stays as it is while one saves.
 */
export function OpenedEvent({
  page: { event, ticket, when, count, countComing, labels, description },
  over,
  editing,
  editingSoon,
  recording,
  onPeople,
  children,
}: {
  page: Extract<EventPage, { status: "ready" }>;
  over: EventOver | null;
  /** Whoever may edit it changes it in place; `null` for anyone else. */
  editing: EventHeadEditing | null;
  /** It may be changed in place as soon as its reads land. */
  editingSoon: boolean;
  recording: boolean;
  onPeople?: () => void;
  children?: ReactNode;
}) {
  useFailureToast(editing?.failure, { track: "event-page: edit failed" });
  const where = event.location?.trim() ?? "";
  const inPlace = (
    field: "name" | "where" | "details",
    asked: Pick<
      ComponentProps<typeof InPlaceText>,
      "value" | "label" | "placeholder" | "maxLength" | "multiline"
    >,
    change: (typed: string) => Partial<EventFormDraft>,
  ) => {
    // An event's name is on its bright end until it is over.
    const on = field === "name" && !over ? "end" : "ticket";
    if (editing) {
      const { problem } = editing;
      return function Changed(at: string) {
        return (
          <InPlaceText
            {...asked}
            at={at}
            on={on}
            problem={problem?.field === field ? problem.text : null}
            onOpen={editing.clearProblem}
            onCommit={(typed) =>
              editing.save(field, (draft) => ({ ...draft, ...change(typed) }))
            }
          />
        );
      };
    }
    if (editingSoon) {
      return function ChangedSoon(at: string) {
        return (
          <InPlaceSoon at={at} on={on}>
            {asked.value || asked.placeholder}
          </InPlaceSoon>
        );
      };
    }
    return null;
  };
  const name =
    inPlace(
      "name",
      {
        value: event.name,
        label: EVENT_HEAD_EDIT_WORDS.editName,
        maxLength: EVENT_NAME_MAX_LENGTH,
      },
      (typed) => ({ name: typed }),
    ) ??
    ((atClass: string) => (
      <p aria-hidden="true" className={atClass}>
        {event.name}
      </p>
    ));
  const place =
    inPlace(
      "where",
      {
        value: where,
        label: EVENT_HEAD_EDIT_WORDS.editWhere,
        placeholder: EVENT_HEAD_EDIT_WORDS.addWhere,
        maxLength: EVENT_LOCATION_MAX_LENGTH,
      },
      (location) => ({ location }),
    ) ?? where;
  const about =
    inPlace(
      "details",
      {
        value: event.description?.trim() ?? "",
        label: EVENT_HEAD_EDIT_WORDS.editDetails,
        placeholder: EVENT_HEAD_EDIT_WORDS.addDetails,
        maxLength: EVENT_DESCRIPTION_MAX_LENGTH,
        multiline: true,
      },
      (typed) => ({ description: typed }),
    ) ?? description;
  const aroundWhen = (drawn: ReactNode) =>
    editing && when ? (
      <WhenInPlace
        editing={editing}
        whenText={[when.day, when.time].filter(Boolean).join(" · ")}
      >
        {drawn}
      </WhenInPlace>
    ) : editingSoon ? (
      <InPlaceSoon>{drawn}</InPlaceSoon>
    ) : (
      drawn
    );
  const now = recording ? RECORDING_SCREEN_WORDS.recording : null;
  if (!over) {
    return (
      <EventTicket
        {...ticket}
        name={name}
        day={when?.day}
        time={when?.time}
        around={{ when: aroundWhen }}
        place={place}
        count={countComing ?? count}
        mark={now}
        labels={labels}
        about={about}
      >
        {children}
      </EventTicket>
    );
  }
  return (
    <OpenedDay
      {...over}
      name={name}
      place={place}
      faces={<CameFaces faces={over.faces} />}
      about={about}
      now={now}
      around={{
        when: aroundWhen,
        count: onPeople
          ? (drawn) => (
              <button
                type="button"
                {...pressAttributes("event-page: who came")}
                aria-label={over.count ?? undefined}
                onClick={onPeople}
                className={cn(COUNT_CLASS, FOCUS_CLASS, REACH_CLASS)}
              >
                {drawn}
              </button>
            )
          : undefined,
      }}
    >
      {children}
    </OpenedDay>
  );
}

const COUNT_CLASS =
  "fr:flex fr:cursor-pointer fr:flex-wrap fr:items-center fr:gap-2 fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:font-sans fr:transition-opacity fr:hover:opacity-over fr:active:opacity-pressed";

/** The first few who came, before how many. */
function CameFaces({ faces }: Pick<EventOver, "faces">) {
  const { avatarTintFor } = useMemberDisplayNames();
  if (faces.length === 0) return null;
  return (
    <FaceStack>
      {faces.map(({ userId, name, avatarUrl }) => (
        <Face
          key={userId}
          size="small"
          name={name}
          src={avatarUrl}
          tint={avatarTintFor(userId)}
        />
      ))}
    </FaceStack>
  );
}
