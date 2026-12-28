"use client";

import { Command } from "cmdk";
import { type ReactNode, type Ref, useEffect, useRef } from "react";
import { EmptyLine } from "../empty-line/empty-line.web";
import { LIST_SEARCH_CLASS } from "../field/field.web";
import {
  MenuHeading,
  menuRowClass,
  OptionBody,
  type OptionSaid,
} from "../menu-row/menu-row.web";
import { pressAttributes } from "../press-name/press-name.web";

const LIST_CLASSES = {
  /** Eight rows tall at most. */
  upTo: "fr:max-h-picker-list",
  /** Its height stays as a search narrows it, so what it is in doesn't jump. */
  steady: "fr:h-picker-list",
  /** What is over and under it stays in view in a short window. */
  gives: "fr:min-h-14 fr:max-h-picker-list",
} as const;

const ROOT_CLASS = "fr:flex fr:min-h-0 fr:flex-col fr:outline-none";
/**
 * The search and the list are the popover's own column, so what is short of
 * room is the list alone, and past its least the popover scrolls.
 */
const GIVING_ROOT_CLASS = "fr:contents";

export type OptionSearchProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  maxLength?: number;
};

/**
 * A list to pick from, by the pointer or the arrow keys, with a search over it
 * or none. What a search leaves is the caller's to say, by the rule the phone
 * asks too (`optionMatchesSearch`): the same letters leave the same rows in
 * both apps, in the order they were given.
 */
export function OptionList({
  label,
  search,
  at,
  onAt,
  startsAt,
  loop,
  height = "upTo",
  children,
}: {
  /** What is being picked, for a screen reader. */
  label?: string;
  search?: OptionSearchProps;
  /** The option it points at, where the caller moves it. */
  at?: string;
  onAt?: (value: string) => void;
  /** The option it opens on. */
  startsAt?: string;
  /** Past the last is the first. */
  loop?: boolean;
  height?: keyof typeof LIST_CLASSES;
  children: ReactNode;
}) {
  // With no search to type in, the list takes the arrow keys the moment it
  // opens: before the popover looks for something to focus, which it leaves
  // where it finds it.
  const root = useRef<HTMLDivElement>(null);
  const searches = search !== undefined;
  useEffect(() => {
    if (!searches) root.current?.focus();
  }, [searches]);
  return (
    <Command
      ref={root}
      tabIndex={-1}
      label={label}
      shouldFilter={false}
      loop={loop}
      value={at}
      onValueChange={onAt}
      defaultValue={startsAt}
      className={height === "gives" ? GIVING_ROOT_CLASS : ROOT_CLASS}
    >
      {search ? (
        <div className="fr:shrink-0 fr:px-1.5 fr:pt-1.5 fr:pb-1">
          <Command.Input
            value={search.value}
            onValueChange={search.onChange}
            placeholder={search.placeholder}
            autoFocus={search.autoFocus}
            maxLength={search.maxLength}
            className={LIST_SEARCH_CLASS}
          />
        </div>
      ) : null}
      <Command.List
        className={`fr:overflow-y-auto fr:p-1.5 fr:outline-none ${LIST_CLASSES[height]}`}
      >
        {children}
      </Command.List>
    </Command>
  );
}

/** One option of an `OptionList`. */
export function Option({
  value,
  onPick,
  says,
  ticks = false,
  track,
  ref,
  ...said
}: OptionSaid & {
  value: string;
  onPick: () => void;
  /** All of the row for a screen reader, when its words aren't. */
  says?: string;
  /** After its words, for a screen reader: ", chosen". */
  spoken?: string;
  /** Its check is one of several, which a screen reader hears as a tick. */
  ticks?: boolean;
  track?: string;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <Command.Item
      {...(track ? pressAttributes(track) : undefined)}
      ref={ref}
      value={value}
      disabled={said.disabled}
      aria-label={says}
      aria-checked={ticks ? Boolean(said.checked) : undefined}
      onSelect={onPick}
      className={menuRowClass({ disabled: said.disabled })}
    >
      <OptionBody {...said} />
    </Command.Item>
  );
}

/** A run of options under a heading, or under none. */
export const OptionGroup = ({
  heading,
  children,
}: {
  heading?: string | null;
  children: ReactNode;
}) =>
  heading ? (
    <Command.Group heading={<MenuHeading>{heading}</MenuHeading>}>
      {children}
    </Command.Group>
  ) : (
    <>{children}</>
  );

/** What a list says in place of options, from where a row's words start. */
export const OptionNote = ({ line }: { line: string }) => (
  <div role="status" className="fr:px-2.5">
    <EmptyLine line={line} flush />
  </div>
);
