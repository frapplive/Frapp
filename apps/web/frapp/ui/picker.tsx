"use client";

import { Command } from "cmdk";
import {
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
} from "react";
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import { CONTROL_WORDS, nothingMatchesLine } from "@repo/validation";
import { cn } from "./cn";
import type { ControlSize } from "./control-size";
import { useFieldControl } from "./field";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { Popover } from "./popover";
import { S } from "./symbol";

/**
 * The pill a picked value sits in (the boards' `.chip.pk`): the value in
 * words and a chevron, on the field's fill. With nothing picked it is the
 * same pill, dashed, and says in muted words what could be added ("Add a
 * date", "Add someone"), as the boards' `.chip.pk.mty` draws it and the
 * phone's pill does (#6681). The `Picker`, the `DateField` and the `TimeField` all open from
 * it, so a value that is picked looks the same whatever it is.
 *
 * Inside a `Field` it takes the field's label; outside one, `label` names it
 * for a screen reader, which then reads "Sorted by, Name".
 */
const PILL_CLASS =
  "fr:inline-flex fr:max-w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-1 fr:rounded-button fr:border fr:font-sans fr:font-semibold fr:whitespace-nowrap fr:transition-colors fr:select-none fr:disabled:cursor-default fr:disabled:opacity-disabled fr:aria-invalid:border-bad-edge";

/**
 * A pill is drawn as the quiet button (#8315): its fill, no outline, the
 * pressed fill while open. Empty, it is the dashed edge with no fill. `cn`
 * doesn't merge, so each is its whole list.
 */
const PILL_LOOK_CLASSES = {
  picked:
    "fr:border-transparent fr:bg-fill-control fr:text-text fr:hover:bg-fill-control-hover fr:active:bg-fill-control-pressed fr:disabled:hover:bg-fill-control fr:data-[state=open]:bg-fill-control-pressed",
  empty:
    "fr:border-dashed fr:border-control-edge fr:bg-transparent fr:text-text-muted fr:hover:bg-fill-hover fr:active:bg-fill-active fr:disabled:hover:bg-transparent fr:data-[state=open]:bg-fill-active",
} as const;

const PILL_SIZE_CLASSES = {
  /** Beside a button or a field of `base`: a dropdown is a button (#8315). */
  base: "fr:h-control fr:pr-3 fr:pl-4 fr:text-label",
  small: "fr:h-control-small fr:pr-2.5 fr:pl-control-inset fr:text-label",
  /** In a dense row: a popover's own controls. */
  chip: "fr:h-chip fr:pr-2 fr:pl-2.5 fr:text-meta",
} as const satisfies Record<PickerSize, string>;

/**
 * A picker pill is `small` (32), `base` (36) beside a button or field of
 * that size, or `chip` (26) in a dense row.
 */
export type PickerSize = Extract<ControlSize, "chip" | "small" | "base">;

export type PickerPillProps = Omit<ComponentPropsWithRef<"button">, "value"> & {
  /** What is picked, in words; `null` when nothing is. */
  shown: string | null;
  /** What it says while empty: "Add a time". */
  placeholder?: string;
  /** What it picks, for a screen reader. Not needed inside a `Field`. */
  label?: string;
  size?: PickerSize;
  lead?: ReactNode;
};

export function PickerPill({
  shown,
  placeholder,
  label,
  size = "small",
  lead,
  className,
  id,
  ...props
}: PickerPillProps) {
  const field = useFieldControl();
  const empty = shown === null || shown === "";
  const words = empty ? placeholder : shown;
  const pillId = id ?? field?.id;
  return (
    <button
      type="button"
      id={pillId}
      aria-label={label && !field ? `${label}, ${words ?? ""}` : undefined}
      aria-labelledby={
        field && pillId ? `${field.labelId} ${pillId}-value` : undefined
      }
      aria-describedby={field?.describedBy}
      aria-invalid={field?.invalid ? true : undefined}
      data-empty={empty ? "" : undefined}
      className={cn(
        PILL_CLASS,
        PILL_SIZE_CLASSES[size],
        empty ? PILL_LOOK_CLASSES.empty : PILL_LOOK_CLASSES.picked,
        FOCUS_CLASS,
        REACH_CLASS,
        className,
      )}
      {...props}
    >
      {lead}
      <span
        id={field && pillId ? `${pillId}-value` : undefined}
        className="fr:truncate"
      >
        {words}
      </span>
      <S.expand
        aria-hidden="true"
        className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
      />
    </button>
  );
}

/**
 * A row in a picker's list: a menu's row, drawn for cmdk's attributes.
 * `./menu.tsx` holds the same look for Radix's.
 */
export const OPTION_ROW_CLASS =
  "fr:flex fr:min-h-menu-row fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-tile fr:px-2.5 fr:py-1.5 fr:text-label fr:font-medium fr:text-text fr:outline-none fr:select-none fr:data-[selected=true]:bg-fill-active fr:data-[disabled=true]:cursor-default fr:data-[disabled=true]:text-text-off";

/** The list a picker scrolls: eight rows tall at most. */
export const OPTION_LIST_CLASS =
  "fr:max-h-picker-list fr:overflow-y-auto fr:p-1.5 fr:outline-none";

/** The search line at the top of a long picker's list. */
export const OPTION_SEARCH_CLASS =
  "fr:h-control-large fr:w-full fr:border-0 fr:border-b fr:border-line fr:bg-transparent fr:px-control-inset fr:font-sans fr:text-label fr:text-text fr:outline-none fr:placeholder:text-text-faint";

export const OPTION_EMPTY_CLASS =
  "fr:px-2.5 fr:py-2 fr:text-label fr:text-text-muted";

/** Past this many options a picker shows its search line (rulebook § 9). */
export const PICKER_SEARCH_PAST = 8;

/**
 * Focuses the list when it has no search line, so the arrow keys work the
 * moment it opens. It runs before the popover looks for something to focus,
 * and the popover leaves focus where it finds it.
 */
function useFocusOnOpen<T extends HTMLElement>(enabled: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (enabled) ref.current?.focus();
  }, [enabled]);
  return ref;
}

export type PickerOption<T extends string> = {
  value: T;
  label: string;
  /** A second, quieter line. */
  detail?: string;
  /** A dot, a face, a symbol. */
  lead?: ReactNode;
};

/**
 * Picks one value from a list (rulebook § 9): the pill shows the current
 * value, and its list marks the current one with a check. Picking is the
 * commit: there is no Save, no Cancel and no title. Past eight options a
 * search line appears, so a long list (roles, members, channels) is never a
 * flat list to scroll (P5.6). Never a native select.
 */
export function Picker<T extends string>({
  value,
  onChange,
  options,
  placeholder,
  label,
  size = "small",
  disabled = false,
  align = "start",
  says,
  className,
}: {
  value: T | null;
  onChange: (value: T) => void;
  options: readonly PickerOption<T>[];
  /** What the dashed pill says while nothing is picked. */
  placeholder?: string;
  /**
   * What the pill says for the picked option, where that isn't the option's
   * own words: a filter names itself ("From", "From Ravi Shah") while its
   * list reads "Anyone", "Ravi Shah" (R15Messages).
   */
  says?: (option: PickerOption<T>) => string;
  /** What it picks, for a screen reader: "Sorted by". */
  label?: string;
  size?: PickerSize;
  disabled?: boolean;
  align?: "start" | "center" | "end";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // Inside a `Field`, its label names the list the pill opens.
  const field = useFieldControl();
  const name = label ?? field?.label;
  const current = options.find((option) => option.value === value) ?? null;
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align={align}
      width="content"
      padded={false}
      label={name}
      className="fr:min-w-menu"
      trigger={
        <PickerPill
          shown={current ? (says ? says(current) : current.label) : null}
          lead={current?.lead}
          placeholder={placeholder}
          label={name}
          size={size}
          disabled={disabled}
          aria-haspopup="listbox"
          className={className}
        />
      }
    >
      <PickerList
        value={value}
        options={options}
        label={name}
        onPick={(picked) => {
          setOpen(false);
          if (picked !== value) onChange(picked);
        }}
      />
    </Popover>
  );
}

function PickerList<T extends string>({
  value,
  options,
  label,
  onPick,
}: {
  value: T | null;
  options: readonly PickerOption<T>[];
  label?: string;
  onPick: (value: T) => void;
}) {
  const searchable = options.length > PICKER_SEARCH_PAST;
  const [query, setQuery] = useState("");
  const root = useFocusOnOpen<HTMLDivElement>(!searchable);
  // The match is ours, not cmdk's: its scorer finds letters in order anywhere
  // and re-sorts by its score. `optionMatchesSearch` is what the phone's
  // `Picker` asks too, so the same letters leave the same rows in both apps
  // (P6.3), in the order they were given.
  const shown = options.filter((option) => optionMatchesSearch(option, query));
  return (
    <Command
      ref={root}
      tabIndex={-1}
      label={label}
      defaultValue={value ?? undefined}
      shouldFilter={false}
      className="fr:outline-none"
    >
      {searchable ? (
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder={CONTROL_WORDS.search}
          className={OPTION_SEARCH_CLASS}
        />
      ) : null}
      <Command.List className={OPTION_LIST_CLASS}>
        <Command.Empty className={OPTION_EMPTY_CLASS}>
          {nothingMatchesLine(query)}
        </Command.Empty>
        {shown.map((option) => (
          <Command.Item
            key={option.value}
            value={option.value}
            onSelect={() => onPick(option.value)}
            className={OPTION_ROW_CLASS}
          >
            {option.lead}
            <span className="fr:min-w-0 fr:flex-1">
              <span className="fr:block fr:truncate">{option.label}</span>
              {option.detail ? (
                <span className="fr:block fr:truncate fr:text-small fr:font-regular fr:text-text-faint">
                  {option.detail}
                </span>
              ) : null}
            </span>
            {option.value === value ? (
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
