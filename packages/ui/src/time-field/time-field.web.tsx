"use client";

import { nothingMatchesLine } from "@repo/validation";
import { useCallback, useState } from "react";
import { useFieldControl } from "../field-control/field-control.web";
import { Option, OptionList, OptionNote } from "../option-list/option-list.web";
import { PickerPill, type PickerSize } from "../picker-pill/picker-pill.web";
import { Popover } from "../popover/popover.web";
import { scrollWithin } from "../scroll-within/scroll-within.web";
import {
  EVENING,
  formatTimeLabel,
  quarterOf,
  type TimeFieldProps,
  timeOptions,
} from "./time-field.model";

/**
 * A time on a pill, which opens a list of the day's quarter hours with a line
 * to type in. Typing narrows the list (`timeOptions`).
 */
export function TimeField({
  value,
  onChange,
  label,
  placeholder,
  anchor,
  size = "small",
  disabled = false,
}: TimeFieldProps & { size?: PickerSize }) {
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
        />
      }
    >
      <TimeList
        value={value}
        anchor={anchor ?? value ?? EVENING}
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
  // centered on it would slice the first one under the search field.
  const first = times[Math.max(0, times.indexOf(start) - ROWS_ABOVE)];
  const reveal = useCallback((node: HTMLDivElement | null) => {
    scrollWithin(node, { block: "start" });
  }, []);
  return (
    <OptionList
      label={label}
      at={times.includes(active) ? active : (times[0] ?? "")}
      onAt={setActive}
      search={{
        value: query,
        onChange: (next) => {
          setQuery(next);
          // What was typed leads the list, so Enter takes it.
          setActive(timeOptions(next, anchor)[0] ?? "");
        },
        placeholder: formatTimeLabel(anchor) || placeholder || "",
      }}
    >
      {times.length === 0 ? (
        <OptionNote line={nothingMatchesLine(query)} />
      ) : null}
      {times.map((time) => (
        <Option
          key={time}
          value={time}
          ref={!query && time === first ? reveal : undefined}
          onPick={() => onPick(time)}
          label={formatTimeLabel(time)}
          checked={time === value}
        />
      ))}
    </OptionList>
  );
}
