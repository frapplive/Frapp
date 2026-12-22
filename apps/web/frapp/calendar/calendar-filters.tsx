"use client";

import {
  CALENDAR_WORDS,
  isThisMonth,
  monthTitle,
  shiftMonth,
  type CalendarData,
  type CalendarScope,
} from "@repo/hooks";
import { localIsoDate } from "@repo/formatting";
import { Checkbox } from "../ui/checkbox";
import { Chip, EventDot } from "../ui/chip";
import { IconButton } from "../ui/icon-button";
import { Popover } from "../ui/popover";
import { LinkButton } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { S } from "../ui/symbol";

const SCOPES = [
  { value: "mine", label: CALENDAR_WORDS.mine },
  { value: "chapter", label: CALENDAR_WORDS.chapter },
] as const satisfies readonly { value: CalendarScope; label: string }[];

/**
 * The row under Calendar's header (R2Schedule, R2Month, R15Required): Mine
 * or Whole chapter, the Required chip, and at the end which event types
 * show, whose list is the legend and the filter (R2Phones' "Shown on
 * Calendar"), with Tasks and Birthdays under it. On Month, the month's name
 * and its arrows close the row, with Today before them on any other month:
 * the month stays where it was left (#8644), so this is the way home.
 */
export function CalendarFilters({
  data,
  month,
}: {
  data: CalendarData;
  month?: { value: string; onChange: (month: string) => void; now: Date };
}) {
  const { picks, setPicks, types } = data;
  const shown = types.filter((type) => !picks.hiddenTypes.has(type.id)).length;
  const toggleType = (id: string, on: boolean) => {
    const hidden = new Set(picks.hiddenTypes);
    if (on) hidden.delete(id);
    else hidden.add(id);
    setPicks({ hiddenTypes: hidden });
  };
  const title = month ? monthTitle(month.value, month.now) : null;

  return (
    <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2.5 fr:pointer-coarse:gap-y-4.5">
      <Choice
        label={CALENDAR_WORDS.scope}
        options={SCOPES}
        value={picks.scope}
        onChange={(scope) => setPicks({ scope })}
      />
      <Chip
        onPress={() => setPicks({ required: !picks.required })}
        pressed={picks.required}
      >
        {CALENDAR_WORDS.required}
      </Chip>
      <div className="fr:ml-auto fr:flex fr:items-center fr:gap-3">
        {types.length > 0 ? (
          <Popover
            align="end"
            label={CALENDAR_WORDS.filter}
            trigger={
              <LinkButton track="calendar-filters: types shown" size="meta">
                {CALENDAR_WORDS.typesShown(shown, types.length)}
              </LinkButton>
            }
          >
            <div className="fr:flex fr:flex-col fr:gap-3">
              {types.map((type) => (
                <Checkbox
                  key={type.id}
                  checked={!picks.hiddenTypes.has(type.id)}
                  onCheckedChange={(on) => toggleType(type.id, on)}
                >
                  <span className="fr:inline-flex fr:items-center fr:gap-2">
                    {type.color ? <EventDot type={type.color} /> : null}
                    {type.name}
                  </span>
                </Checkbox>
              ))}
              <hr className="fr:m-0 fr:border-0 fr:border-t fr:border-line" />
              <Checkbox
                checked={picks.showTasks}
                onCheckedChange={(showTasks) => setPicks({ showTasks })}
              >
                {CALENDAR_WORDS.showTasks}
              </Checkbox>
              <Checkbox
                checked={picks.showBirthdays}
                onCheckedChange={(showBirthdays) => setPicks({ showBirthdays })}
              >
                {CALENDAR_WORDS.showBirthdays}
              </Checkbox>
            </div>
          </Popover>
        ) : null}
        {month && title ? (
          <div className="fr:flex fr:items-center fr:gap-1">
            {/* Before the name, so the arrows stay under the pointer as it
                comes and goes. */}
            {isThisMonth(month.value, month.now) ? null : (
              <LinkButton
                track="calendar-filters: today"
                size="meta"
                className="fr:mr-2"
                onClick={() => month.onChange(localIsoDate(month.now))}
              >
                {CALENDAR_WORDS.today}
              </LinkButton>
            )}
            <h2 className="fr:m-0 fr:mr-2 fr:text-title">{title}</h2>
            <IconButton
              label={CALENDAR_WORDS.previousMonth}
              onClick={() => month.onChange(shiftMonth(month.value, -1))}
            >
              <S.back aria-hidden="true" />
            </IconButton>
            <IconButton
              label={CALENDAR_WORDS.nextMonth}
              onClick={() => month.onChange(shiftMonth(month.value, 1))}
            >
              <S.open aria-hidden="true" />
            </IconButton>
          </div>
        ) : null}
      </div>
    </div>
  );
}
