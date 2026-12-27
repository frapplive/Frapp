"use client";

import { Command } from "cmdk";
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentPropsWithRef,
  type ReactNode,
} from "react";
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import { CONTROL_WORDS, nothingMatchesLine } from "@repo/validation";
import { cn } from "./cn";
import type { ControlSize } from "./control-size";
import { useFieldControl } from "./field";
import {
  FIELD_FOCUS_CLASS,
  FIELD_LINE_CLASS,
  FIELD_REST_CLASS,
} from "./filled-field";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { PLATE_FOCUS_CLASSES, useOnPlate } from "./on-plate";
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

/** On a plate the pill is a shade of the card, its words in the card's ink. */
const PILL_NIGHT_CLASSES = {
  picked:
    "fr:border-transparent fr:bg-paper-label-night fr:text-paper-ink-light fr:hover:bg-paper-label-task fr:disabled:hover:bg-paper-label-night fr:data-[state=open]:bg-paper-label-task",
  empty:
    "fr:border-dashed fr:border-paper-ink-light-muted fr:bg-transparent fr:text-paper-ink-light fr:hover:bg-paper-label-task fr:disabled:hover:bg-transparent fr:data-[state=open]:bg-paper-label-task",
} as const;
const PILL_ON_PLATE_CLASSES = {
  rest: PILL_NIGHT_CLASSES,
  night: PILL_NIGHT_CLASSES,
  day: {
    picked:
      "fr:border-transparent fr:bg-paper-label fr:text-paper-ink fr:data-[state=open]:border-paper-ink",
    empty:
      "fr:border-dashed fr:border-paper-ink fr:bg-transparent fr:text-paper-ink fr:data-[state=open]:bg-paper-label",
  },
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
  const plate = useOnPlate();
  const lookClasses = plate ? PILL_ON_PLATE_CLASSES[plate] : PILL_LOOK_CLASSES;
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
        empty ? lookClasses.empty : lookClasses.picked,
        plate ? PLATE_FOCUS_CLASSES[plate] : FOCUS_CLASS,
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
        className={cn(
          "fr:size-icon-small fr:shrink-0",
          !plate && "fr:text-text-muted",
        )}
      />
    </button>
  );
}

/**
 * A row in a picker's list: a menu's row, drawn for cmdk's attributes.
 * `./menu.tsx` holds the same look for Radix's.
 */
const OPTION_ROW_SHAPE_CLASS =
  "fr:flex fr:min-h-menu-row fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-tile fr:px-2.5 fr:py-1.5 fr:text-label fr:font-medium fr:text-text fr:outline-none fr:select-none fr:data-[disabled=true]:cursor-default fr:data-[disabled=true]:text-text-off";
export const OPTION_ROW_CLASS = `${OPTION_ROW_SHAPE_CLASS} fr:data-[selected=true]:bg-fill-active`;

/**
 * The picked row of a list whose pick isn't its commit (Add to Documents'
 * folders, which wait for Add): in the chapter's colour, so it still shows
 * once the pointer or the arrows have moved on.
 */
export const OPTION_ROW_PICKED_CLASS = `${OPTION_ROW_SHAPE_CLASS} fr:bg-accent-subtle-bg`;

/** The list a picker scrolls: eight rows tall at most. */
export const OPTION_LIST_CLASS =
  "fr:max-h-picker-list fr:overflow-y-auto fr:p-1.5 fr:outline-none";

/**
 * The search line at the top of a long picker's list: a field like every
 * other, set in as the rows under it are (the phone's picker draws the same).
 */
export function OptionSearch(
  props: Omit<ComponentProps<typeof Command.Input>, "className">,
) {
  return (
    <div className="fr:shrink-0 fr:px-1.5 fr:pt-1.5 fr:pb-1">
      <Command.Input
        {...props}
        className={cn(
          "fr:h-control fr:w-full fr:px-control-inset fr:font-sans fr:text-label fr:text-text fr:outline-none fr:placeholder:text-text-faint",
          FIELD_LINE_CLASS,
          FIELD_REST_CLASS,
          FIELD_FOCUS_CLASS,
        )}
      />
    </div>
  );
}

export const OPTION_EMPTY_CLASS =
  "fr:px-2.5 fr:py-2 fr:text-label fr:text-text-muted";

/** Past this many options a picker shows its search line. */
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
  /** How many it holds, after its words: a role's members. */
  count?: number;
  /** All of the row for a screen reader, when its label and count aren't. */
  spoken?: string;
  /**
   * Why picking it does nothing now (the last role a `MultiPicker` keeps).
   * Said under the option once it is pressed.
   */
  held?: string;
  /**
   * The heading of the run of options it starts or continues: Ask's event
   * list reads "Coming up", then "Earlier".
   */
  group?: string;
};

/**
 * Picks one value from a list: the pill shows the current
 * value, and its list marks the current one with a check. Picking is the
 * commit: there is no Save, no Cancel and no title. Past eight options a
 * search line appears, so a long list (roles, members, channels) is never a
 * flat list to scroll. Never a native select.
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

/**
 * Picks several values from a list, which stays open and ticks each one as it
 * is pressed; every press is its own commit. `shown` is what the pill says of
 * them: the one picked by name, or how many. Otherwise it is a `Picker`.
 */
export function MultiPicker<T extends string>({
  shown,
  picked,
  onToggle,
  options,
  placeholder,
  label,
  disabled = false,
  align = "start",
}: {
  shown: string | null;
  picked: (value: T) => boolean;
  onToggle: (value: T) => void;
  options: readonly PickerOption<T>[];
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  align?: "start" | "center" | "end";
}) {
  const field = useFieldControl();
  const name = label ?? field?.label;
  return (
    <Popover
      track="picker: name"
      align={align}
      width="content"
      padded={false}
      label={name}
      className="fr:min-w-menu"
      trigger={
        <PickerPill
          shown={shown}
          placeholder={placeholder}
          label={name}
          disabled={disabled}
          aria-haspopup="listbox"
        />
      }
    >
      <PickerList
        value={null}
        options={options}
        label={name}
        checked={picked}
        onPick={onToggle}
      />
    </Popover>
  );
}

/**
 * A picker's list: the options, a check on the picked one, and the search
 * line past eight. Also the list a field's plus opens over it (Ask's
 * attach), which ticks every option already on the field, searches
 * whatever its length, and says what it holds when it holds nothing.
 */
export function PickerList<T extends string>({
  value,
  options,
  label,
  onPick,
  checked,
  search,
  empty,
}: {
  value: T | null;
  options: readonly PickerOption<T>[];
  label?: string;
  onPick: (value: T) => void;
  /** Ticks each option this says is picked, in place of `value`'s one. */
  checked?: (value: T) => boolean;
  /** The search line's words, shown whatever the list's length. */
  search?: string;
  /**
   * What the list says when it holds nothing at all; empty while what it
   * holds is still on its way.
   */
  empty?: string;
}) {
  const searchable =
    search !== undefined || options.length > PICKER_SEARCH_PAST;
  const [query, setQuery] = useState("");
  // The held option that was pressed, which then says why it is held.
  const [asked, setAsked] = useState<T | null>(null);
  const root = useFocusOnOpen<HTMLDivElement>(!searchable);
  // The match is ours, not cmdk's: its scorer finds letters in order anywhere
  // and re-sorts by its score. `optionMatchesSearch` is what the phone's
  // `Picker` asks too, so the same letters leave the same rows in both apps, in
  // the order they were given.
  const shown = options.filter((option) => optionMatchesSearch(option, query));
  const isChecked = checked ?? ((option: T) => option === value);
  const emptyLine =
    query.trim() || empty === undefined ? nothingMatchesLine(query) : empty;
  // The check's room is kept, so counts line up down the list.
  const counts = options.some((option) => option.count !== undefined);
  const row = (option: PickerOption<T>) => {
    const detail =
      option.held && asked === option.value ? option.held : option.detail;
    return (
      <Command.Item
        key={option.value}
        value={option.value}
        aria-label={
          option.spoken &&
          [option.spoken, option.held].filter(Boolean).join(". ")
        }
        aria-checked={checked ? isChecked(option.value) : undefined}
        onSelect={() => {
          setAsked(option.held ? option.value : null);
          if (!option.held) onPick(option.value);
        }}
        className={OPTION_ROW_CLASS}
      >
        {option.lead}
        <span className="fr:min-w-0 fr:flex-1">
          <span className="fr:block fr:truncate">{option.label}</span>
          {detail ? (
            <span className="fr:block fr:truncate fr:text-small fr:font-regular fr:text-text-faint">
              {detail}
            </span>
          ) : null}
        </span>
        {option.count === undefined ? null : (
          <span className="fr:shrink-0 fr:font-regular fr:text-text-muted">
            {option.count}
          </span>
        )}
        {isChecked(option.value) ? (
          <S.check
            aria-hidden="true"
            className="fr:size-icon-small fr:shrink-0"
          />
        ) : counts ? (
          <span className="fr:size-icon-small fr:shrink-0" />
        ) : null}
      </Command.Item>
    );
  };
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
        <OptionSearch
          autoFocus={search !== undefined}
          value={query}
          onValueChange={setQuery}
          placeholder={search ?? CONTROL_WORDS.search}
        />
      ) : null}
      <Command.List className={OPTION_LIST_CLASS}>
        {emptyLine ? (
          <Command.Empty className={OPTION_EMPTY_CLASS}>
            {emptyLine}
          </Command.Empty>
        ) : null}
        {runs(shown).map((run) =>
          run.group === undefined ? (
            run.options.map(row)
          ) : (
            <Command.Group
              key={run.group}
              heading={run.group}
              className={OPTION_GROUP_CLASS}
            >
              {run.options.map(row)}
            </Command.Group>
          ),
        )}
      </Command.List>
    </Command>
  );
}

/** A heading over a run of options, as a menu's quiet line. */
export const OPTION_GROUP_CLASS =
  "fr:[&_[cmdk-group-heading]]:px-2.5 fr:[&_[cmdk-group-heading]]:pt-2 fr:[&_[cmdk-group-heading]]:pb-1 fr:[&_[cmdk-group-heading]]:text-meta fr:[&_[cmdk-group-heading]]:font-semibold fr:[&_[cmdk-group-heading]]:text-text-muted";

/** The options in runs of one group each, in their order. */
function runs<T extends string>(
  options: readonly PickerOption<T>[],
): { group: string | undefined; options: PickerOption<T>[] }[] {
  const out: { group: string | undefined; options: PickerOption<T>[] }[] = [];
  for (const option of options) {
    const last = out.at(-1);
    if (last && last.group === option.group) last.options.push(option);
    else out.push({ group: option.group, options: [option] });
  }
  return out;
}
