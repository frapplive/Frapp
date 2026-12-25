"use client";

import { useState } from "react";
import {
  CALENDAR_WORDS,
  calendarKinds,
  calendarShown,
  type CalendarData,
  type CalendarKind,
  type CalendarScope,
} from "@repo/hooks";
import type { TicketColour } from "@repo/theme/paper";
import { Picture } from "@repo/ui/web/drawing";
import { cn } from "../ui/cn";
import { FOCUS_INSIDE_CLASS } from "../ui/focus";
import { PickerList } from "../ui/picker";
import { Popover } from "../ui/popover";
import { pressAttributes } from "../ui/press-name";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { ShownWord } from "../ui/view-word";

const SCOPES = [
  { value: "mine", label: CALENDAR_WORDS.mine },
  { value: "chapter", label: CALENDAR_WORDS.chapter },
] as const satisfies readonly { value: CalendarScope; label: string }[];

/** A kind's dot, as on the days: its ring, and its fill while it shows. */
const RING_CLASSES: Record<TicketColour, string> = {
  plain: "fr:border-dot-plain",
  amber: "fr:border-dot-amber",
  coral: "fr:border-dot-coral",
  sky: "fr:border-dot-sky",
  pink: "fr:border-dot-pink",
  sand: "fr:border-dot-sand",
  lime: "fr:border-dot-lime",
  teal: "fr:border-dot-teal",
  green: "fr:border-dot-green",
};
const FILL_CLASSES: Record<TicketColour, string> = {
  plain: "fr:bg-dot-plain",
  amber: "fr:bg-dot-amber",
  coral: "fr:bg-dot-coral",
  sky: "fr:bg-dot-sky",
  pink: "fr:bg-dot-pink",
  sand: "fr:bg-dot-sand",
  lime: "fr:bg-dot-lime",
  teal: "fr:bg-dot-teal",
  green: "fr:bg-dot-green",
};

const RULED_CLASS = "fr:border-0 fr:border-t fr:border-line";
const ROW_CLASS =
  "fr:flex fr:min-h-control-large fr:w-full fr:items-center fr:gap-3 fr:px-4 fr:text-label fr:font-medium fr:text-text";

/**
 * Calendar's word beside its name (#9143), the phone's
 * `calendar/shown-menu.tsx` on web: whose it shows, and in the list it opens,
 * what else is on it. Each kind of thing is its picture over the dot it has on
 * the days, so the list says what the dots mean as well as hiding them. Whose
 * closes it; the rest stay for another.
 */
export function ShownMenu({
  data,
  onTasks,
}: {
  data: CalendarData;
  /** To the Tasks page. */
  onTasks: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { picks, setPicks } = data;
  const shown = calendarShown(picks);
  return (
    <Popover
      track="Calendar shown"
      open={open}
      onOpenChange={setOpen}
      padded={false}
      label={CALENDAR_WORDS.shown}
      trigger={
        <ShownWord
          words={shown.word}
          lit={shown.lit}
          label={CALENDAR_WORDS.shown}
          track="Calendar shown"
        />
      }
    >
      <PickerList
        value={picks.scope}
        options={SCOPES}
        label={CALENDAR_WORDS.whose}
        onPick={(scope) => {
          setOpen(false);
          setPicks({ scope });
        }}
      />
      <div className={cn(ROW_CLASS, RULED_CLASS)}>
        <span className="fr:flex-1">{CALENDAR_WORDS.requiredOnly}</span>
        <Switch
          label={CALENDAR_WORDS.requiredOnly}
          checked={picks.required}
          onCheckedChange={(required) => setPicks({ required })}
        />
      </div>
      <section className={cn(RULED_CLASS, "fr:px-1.5 fr:pt-2.5 fr:pb-1.5")}>
        <h2 className="fr:m-0 fr:px-2.5 fr:text-meta fr:font-regular fr:text-text-muted">
          {CALENDAR_WORDS.shown}
        </h2>
        <div className="fr:grid fr:grid-cols-4">
          {calendarKinds(data).map((kind) => (
            <Kind key={kind.key} kind={kind} />
          ))}
        </div>
      </section>
      <button
        type="button"
        {...pressAttributes("Calendar to Tasks")}
        onClick={() => {
          setOpen(false);
          onTasks();
        }}
        className={cn(
          ROW_CLASS,
          RULED_CLASS,
          "fr:cursor-pointer fr:bg-transparent fr:font-sans fr:hover:bg-fill-hover",
          FOCUS_INSIDE_CLASS,
        )}
      >
        <span className="fr:flex-1 fr:text-left">
          {CALENDAR_WORDS.goToTasks}
        </span>
        <S.open
          aria-hidden="true"
          className="fr:size-icon-small fr:text-text-muted"
        />
      </button>
    </Popover>
  );
}

function Kind({ kind }: { kind: CalendarKind }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={kind.on}
      aria-label={kind.name}
      {...pressAttributes("Calendar kind")}
      onClick={() => kind.show(!kind.on)}
      className={cn(
        "fr:flex fr:min-h-touch fr:min-w-0 fr:cursor-pointer fr:flex-col fr:items-center fr:gap-1 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-0.5 fr:py-2 fr:text-center fr:font-sans fr:text-small fr:hover:bg-fill-hover",
        kind.on ? "fr:text-text" : "fr:text-text-muted",
        FOCUS_INSIDE_CLASS,
      )}
    >
      <Picture
        name={kind.picture}
        className={cn("fr:size-face-large", !kind.on && "fr:opacity-disabled")}
      />
      <span className="fr:line-clamp-2 fr:w-full">{kind.name}</span>
      <span
        aria-hidden="true"
        className={cn(
          "fr:mt-auto fr:size-dot fr:rounded-full fr:border",
          RING_CLASSES[kind.dot],
          kind.on && FILL_CLASSES[kind.dot],
        )}
      />
    </button>
  );
}
