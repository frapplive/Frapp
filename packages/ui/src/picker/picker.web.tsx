"use client";

import { type ReactNode, useState } from "react";
import { CONTROL_WORDS } from "@repo/validation";
import { useFieldControl } from "../field-control/field-control.web";
import {
  Option,
  OptionGroup,
  OptionList,
  OptionNote,
} from "../option-list/option-list.web";
import { IconButton } from "../icon-button/icon-button.web";
import { PickerPill, type PickerSize } from "../picker-pill/picker-pill.web";
import { Popover } from "../popover/popover.web";
import {
  AGREE_WORD,
  PICKER_SEARCH_PAST,
  pickedOption,
  type PickerListSaid,
  pickerListOf,
  type PickerOneSaid,
  type PickerOption,
  type PickerSaid,
  pickOne,
  pillSays,
} from "./picker.model";

export { PICKER_SEARCH_PAST };
export type { PickerOption, PickerSize };

type Opens = {
  /** What it picks, for a screen reader: "Sort by". Not needed in a `Field`. */
  label?: string;
  size?: PickerSize;
  align?: "start" | "center" | "end";
};

/** A picker's pill and the list it opens, named by the `Field` it is in. */
function PillAndList({
  shown,
  guess = false,
  lead,
  placeholder,
  label,
  size,
  disabled,
  align = "start",
  list,
}: Opens &
  Pick<PickerSaid<string>, "placeholder" | "disabled"> & {
    shown: string | null;
    guess?: boolean;
    lead?: ReactNode;
    list: (label: string | undefined, close: () => void) => ReactNode;
  }) {
  const [open, setOpen] = useState(false);
  const field = useFieldControl();
  const name = label ?? field?.label;
  return (
    <Popover
      track="picker: name"
      open={open}
      onOpenChange={setOpen}
      align={align}
      width="content"
      padded={false}
      label={name}
      className="fr:min-w-menu"
      trigger={
        <PickerPill
          {...pillSays(shown, guess)}
          lead={lead}
          placeholder={placeholder}
          label={name}
          size={size}
          disabled={disabled}
          aria-haspopup="listbox"
        />
      }
    >
      {list(name, () => setOpen(false))}
    </Popover>
  );
}

/**
 * Picks one value from a list: the pill shows the current value, and its list
 * marks it with a check. Picking is the commit: there is no Save, no Cancel
 * and no title. Past eight options a search line comes with them, so a long
 * list (roles, members, channels) is never a flat one to scroll. Never a
 * native select.
 */
export function Picker<T extends string>({
  value,
  onChange,
  onAgree,
  options,
  says,
  search,
  adds,
  ...opens
}: PickerOneSaid<T> &
  Opens & {
    /**
     * What the pill says for the picked option, where that isn't the option's
     * own words: a filter names itself ("From Ravi Shah") while its list reads
     * "Ravi Shah".
     */
    says?: (option: PickerOption<T>) => string;
  }) {
  const { current, shown } = pickedOption(options, value, says);
  const guess = !!shown && !!onAgree;
  const picker = (
    <PillAndList
      {...opens}
      shown={shown}
      guess={guess}
      lead={current?.lead}
      list={(label, close) => (
        <PickerList
          value={value}
          options={options}
          label={label}
          search={search}
          adds={adds}
          onPick={pickOne({ value, onChange, onAgree, close })}
        />
      )}
    />
  );
  if (!guess) return picker;
  return (
    <span className="fr:inline-flex fr:max-w-full fr:min-w-0 fr:items-center fr:gap-1">
      {picker}
      <IconButton
        symbol="check"
        size="small"
        label={`${AGREE_WORD}: ${shown}`}
        word={AGREE_WORD}
        onClick={onAgree}
      />
    </span>
  );
}

/**
 * Picks several values from a list, which stays open and ticks each one as it
 * is pressed; every press is its own commit. `shown` is what the pill says of
 * them: the one picked by name, or how many. Otherwise it is a `Picker`.
 */
export function MultiPicker<T extends string>({
  picked,
  onToggle,
  options,
  ...opens
}: PickerSaid<T> &
  Omit<Opens, "size"> & {
    shown: string | null;
    picked: (value: T) => boolean;
    onToggle: (value: T) => void;
  }) {
  return (
    <PillAndList
      {...opens}
      list={(label) => (
        <PickerList
          value={null}
          options={options}
          label={label}
          checked={picked}
          onPick={onToggle}
        />
      )}
    />
  );
}

/**
 * A picker's list: the options, a check on the picked one, and the search line
 * past eight. Also the list a field's plus opens over it (Ask's attach), which
 * ticks every option already on the field, searches whatever its length, and
 * says what it holds when it holds nothing.
 */
export function PickerList<T extends string>({
  onPick,
  ...said
}: PickerListSaid<T>) {
  const [query, setQuery] = useState("");
  // The held option that was pressed, which then says why it is held.
  const [asked, setAsked] = useState<T | null>(null);
  const { value, label, search, checked } = said;
  const { searches, runs, note, row } = pickerListOf(said, { query, asked });
  return (
    <OptionList
      label={label}
      startsAt={value ?? undefined}
      search={
        searches
          ? {
              value: query,
              onChange: setQuery,
              placeholder: search ?? CONTROL_WORDS.search,
              autoFocus: search !== undefined,
            }
          : undefined
      }
    >
      {note ? <OptionNote line={note} /> : null}
      {runs.map((run, at) => (
        <OptionGroup key={at} heading={run.group}>
          {run.options.map((option) => (
            <Option
              key={option.value}
              value={option.value}
              ticks={checked !== undefined}
              says={
                option.spoken &&
                [option.spoken, option.held].filter(Boolean).join(". ")
              }
              onPick={() => {
                setAsked(option.held ? option.value : null);
                if (!option.held) onPick(option.value);
              }}
              {...row(option)}
            />
          ))}
        </OptionGroup>
      ))}
    </OptionList>
  );
}
