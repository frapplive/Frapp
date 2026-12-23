"use client";

import { Command } from "cmdk";
import { useCallback, useState } from "react";
import {
  formatDueTimeLabel,
  parseTimeEntry,
  TIME_OF_DAY,
} from "@repo/formatting";
import { nothingMatchesLine } from "@repo/validation";
import { useFieldControl } from "./field";
import { PickerPill, type PickerSize } from "./picker";
import {
  OPTION_EMPTY_CLASS,
  OPTION_LIST_CLASS,
  OPTION_ROW_CLASS,
  OptionSearch,
} from "./picker";
import { Popover } from "./popover";
import { scrollWithin } from "./scroll-within";
import { S } from "./symbol";

/**
 * A time is picked, never typed into a native input.
 * The pill reads the time as a clock writes it ("6:30 PM") and opens a list
 * of the day's quarter hours with a line to type in.
 *
 * Typing narrows the list, and a time that reads as one ("648", "6:48 pm",
 * "18:48", "noon") is offered first even when it is not on a quarter hour:
 * times are not locked to steps. A bare hour has no AM or PM, so it is read
 * as whichever is nearer the time already picked (or `anchor`, for an end
 * field that follows its start), as Google Calendar's time box does.
 */

/**
 * `HH:mm` as the time field writes it: "6:30 PM", "9:00 PM". The words both
 * apps share (`formatDueTimeLabel`), with the minutes always written as the
 * boards draw a time field, and never the browser's locale: the list is
 * matched against what is typed in English ("5p"), so it must read in
 * English. Empty for anything else.
 */
export function formatTimeLabel(time: string | null | undefined): string {
  if (!isClockTime(time)) return "";
  return formatDueTimeLabel(time, { minutes: "always" });
}

/** `HH:mm` (the shared shape) that is also a time a clock can show. */
function isClockTime(time: string | null | undefined): time is string {
  if (!time || !TIME_OF_DAY.test(time)) return false;
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours < 24 && minutes < 60;
}

/** Every quarter hour of the day, `00:00` to `23:45`. */
export const QUARTER_HOURS: readonly string[] = Array.from(
  { length: 96 },
  (_, index) =>
    `${String(Math.floor(index / 4)).padStart(2, "0")}:${String((index % 4) * 15).padStart(2, "0")}`,
);

/** Letters and digits only, so "6:3", "630pm" and "6 30 PM" all compare. */
const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The times to offer for what was typed: the typed time itself first when it
 * reads as one, then every quarter hour whose label starts the same way.
 * Nothing typed offers the whole day.
 */
export function timeOptions(query: string, anchor?: string): string[] {
  const typed = squash(query);
  if (!typed) return [...QUARTER_HOURS];
  const parsed = parseTimeEntry(query, anchor);
  const matches = QUARTER_HOURS.filter(
    (time) =>
      time !== parsed &&
      (squash(formatTimeLabel(time)).startsWith(typed) ||
        squash(time).startsWith(typed)),
  );
  return parsed ? [parsed, ...matches] : matches;
}

/** The quarter hour at or before `time`: where the open list starts. */
function quarterOf(time: string): string {
  if (!isClockTime(time)) return time;
  const [hours = "00", minutes = "00"] = time.split(":");
  const quarter = Math.floor(Number(minutes) / 15) * 15;
  return `${hours}:${String(quarter).padStart(2, "0")}`;
}

export function TimeField({
  value,
  onChange,
  label,
  placeholder,
  anchor,
  size = "small",
  disabled = false,
  className,
}: {
  /** The picked time, `HH:mm` on the 24-hour clock, or `null`. */
  value: string | null;
  onChange: (time: string) => void;
  /** What the time is, for a screen reader: "Starts". Inside a `Field`, its label. */
  label?: string;
  /** What the dashed pill says while no time is picked: "Add a time". */
  placeholder?: string;
  /**
   * `HH:mm` a bare typed hour is read nearest to, and where an empty field's
   * list opens. Defaults to the picked time, then to the evening.
   */
  anchor?: string;
  size?: PickerSize;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // Inside a `Field`, its label names the pill (`PickerPill` reads it) and
  // what the pill opens; its error marks the pill and is read with it.
  const field = useFieldControl();
  const name = label ?? field?.label;
  return (
    <Popover
      track="time-field: name"
      open={open}
      onOpenChange={setOpen}
      width="content"
      padded={false}
      label={name}
      className="fr:w-menu"
      trigger={
        <PickerPill
          shown={value ? formatTimeLabel(value) : null}
          placeholder={placeholder}
          label={name}
          size={size}
          disabled={disabled}
          aria-haspopup="listbox"
          className={className}
        />
      }
    >
      <TimeList
        value={value}
        anchor={anchor ?? value ?? "19:00"}
        label={name}
        placeholder={placeholder}
        onPick={(time) => {
          setOpen(false);
          if (time !== value) onChange(time);
        }}
      />
    </Popover>
  );
}

/** How many earlier times show above the one the list opens on. */
const ROWS_ABOVE = 3;

function TimeList({
  value,
  anchor,
  label,
  placeholder,
  onPick,
}: {
  value: string | null;
  anchor: string;
  label?: string;
  placeholder?: string;
  onPick: (time: string) => void;
}) {
  const [query, setQuery] = useState("");
  const times = timeOptions(query, anchor);
  // The row the list opens on: the picked time, or the anchor's quarter hour.
  const start = value && times.includes(value) ? value : quarterOf(anchor);
  const [active, setActive] = useState(start);
  // Opened with a few times above it, and a whole row at the top: a list
  // centred on it would slice the first one under the search field.
  const first = times[Math.max(0, times.indexOf(start) - ROWS_ABOVE)];
  const reveal = useCallback((node: HTMLDivElement | null) => {
    scrollWithin(node, { block: "start" });
  }, []);
  return (
    <Command
      label={label}
      shouldFilter={false}
      value={times.includes(active) ? active : (times[0] ?? "")}
      onValueChange={setActive}
      className="fr:outline-none"
    >
      <OptionSearch
        value={query}
        onValueChange={(next) => {
          setQuery(next);
          // What was typed leads the list, so Enter takes it.
          setActive(timeOptions(next, anchor)[0] ?? "");
        }}
        placeholder={formatTimeLabel(anchor) || placeholder}
      />
      <Command.List className={OPTION_LIST_CLASS}>
        <Command.Empty className={OPTION_EMPTY_CLASS}>
          {nothingMatchesLine(query)}
        </Command.Empty>
        {times.map((time) => (
          <Command.Item
            key={time}
            value={time}
            ref={!query && time === first ? reveal : undefined}
            onSelect={() => onPick(time)}
            className={OPTION_ROW_CLASS}
          >
            <span className="fr:flex-1 fr:tabular-nums">
              {formatTimeLabel(time)}
            </span>
            {time === value ? (
              <S.check
                aria-hidden="true"
                className="fr:size-icon-small fr:shrink-0"
              />
            ) : null}
          </Command.Item>
        ))}
      </Command.List>
    </Command>
  );
}
