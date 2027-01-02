"use client";

import { useState } from "react";
import {
  CALENDAR_WORDS,
  calendarKinds,
  calendarShown,
  type CalendarData,
  type CalendarScope,
} from "@repo/hooks";
import { cn } from "../ui/cn";
import { KindTile } from "@repo/ui/web/kind-tile";
import { PickerList } from "@repo/ui/web/picker";
import { Popover } from "@repo/ui/web/popover";
import { Switch } from "@repo/ui/web/switch";
import { ShownWord } from "@repo/ui/web/view-word";

const SCOPES = [
  { value: "mine", label: CALENDAR_WORDS.mine },
  { value: "chapter", label: CALENDAR_WORDS.chapter },
] as const satisfies readonly { value: CalendarScope; label: string }[];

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
export function ShownMenu({ data }: { data: CalendarData }) {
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
            <KindTile
              key={kind.key}
              name={kind.name}
              picture={kind.picture}
              dot={kind.dot}
              on={kind.on}
              onPress={() => kind.show(!kind.on)}
            />
          ))}
        </div>
      </section>
    </Popover>
  );
}
