"use client";

import { Command } from "cmdk";
import { useState } from "react";
import {
  CHANNEL_EDIT_WORDS,
  channelAccessChoices,
  withAccessEntry,
  withoutAccessEntry,
  type ChannelAccessPill,
} from "@repo/hooks";
import {
  CHANNEL_ACCESS_MODE_LABELS,
  channelAccessKindHeading,
  type ChannelAccessOption,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import { nothingMatchesLine, roleColorOrNull } from "@repo/validation";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { IconButton } from "../ui/icon-button";
import {
  OPTION_EMPTY_CLASS,
  OPTION_LIST_CLASS,
  OPTION_ROW_CLASS,
  OPTION_SEARCH_CLASS,
} from "../ui/picker";
import { Popover } from "../ui/popover";
import { S } from "../ui/symbol";

/**
 * Who can see a channel, or post in it, as pills in each role's own colour
 * (#7833; Paul, 12-13: "the roles should show up as pills ... they should
 * inherit their color"). Everyone reads them; whoever may manage channels
 * gets an X on each and a + after them, which opens a searchable list.
 *
 * The last pill has no X: the API refuses an empty list, so "Open to
 * everyone", the list's first row, is how a channel opens up again.
 */
export function RolePills({
  question,
  pills,
  options,
  everyone,
  onChange,
  disabled = false,
}: {
  question: ChannelAccessQuestion;
  pills: readonly ChannelAccessPill[];
  /** What the + offers; unused without `onChange`. */
  options: readonly ChannelAccessOption[];
  /** The list is `null`: everyone (who can see it). */
  everyone: boolean;
  /** Changes the list, `null` for everyone. Without it the pills only read. */
  onChange?: (list: string[] | null) => void;
  disabled?: boolean;
}) {
  const list = everyone ? null : pills.map((pill) => pill.entry);
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5">
      {everyone ? (
        <span className="fr:text-label fr:text-text">
          {CHANNEL_ACCESS_MODE_LABELS[question].everyone}
        </span>
      ) : (
        pills.map((pill) => (
          <RolePill
            key={pill.entry}
            pill={pill}
            onRemove={
              onChange && pills.length > 1 && !disabled
                ? () => onChange(withoutAccessEntry(list ?? [], pill.entry))
                : undefined
            }
          />
        ))
      )}
      {onChange ? (
        <RoleAddPicker
          question={question}
          list={list}
          options={options}
          disabled={disabled}
          onPick={(entry) =>
            onChange(entry === null ? null : withAccessEntry(list, entry))
          }
        />
      ) : null}
    </div>
  );
}

/** One role, tier or pledge class, as a chip in its colour. */
function RolePill({
  pill,
  onRemove,
}: {
  pill: ChannelAccessPill;
  onRemove?: () => void;
}) {
  const paint = roleColorOrNull(pill.color);
  return (
    <Chip
      tint={paint}
      lead={
        <span
          aria-hidden="true"
          className={cn(
            "fr:block fr:size-dot fr:shrink-0 fr:rounded-full",
            paint ? null : "fr:border fr:border-line",
          )}
          style={paint ? { backgroundColor: paint } : undefined}
        />
      }
      onRemove={onRemove}
      removeLabel={CHANNEL_EDIT_WORDS.remove(pill.name)}
      className="fr:max-w-full"
    >
      <span className="fr:truncate">{pill.name}</span>
    </Chip>
  );
}

/**
 * The + after a list's pills: every tier, role and pledge class it doesn't
 * hold, searchable, each with its colour, and first "Open to everyone"
 * while the list is protected.
 */
function RoleAddPicker({
  question,
  list,
  options,
  disabled,
  onPick,
}: {
  question: ChannelAccessQuestion;
  list: readonly string[] | null;
  options: readonly ChannelAccessOption[];
  disabled: boolean;
  /** An entry to add, or `null` to open the list to everyone. */
  onPick: (entry: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const choices = channelAccessChoices(list, options, query);
  const label = CHANNEL_EDIT_WORDS.addTo(question);
  const pick = (entry: string | null) => {
    setOpen(false);
    setQuery("");
    onPick(entry);
  };
  return (
    <Popover
      track="role-pills: label"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      align="start"
      width="content"
      padded={false}
      label={label}
      className="fr:min-w-menu"
      trigger={
        <IconButton
          track="role-pills: label"
          size="small"
          label={label}
          disabled={disabled}
        >
          <S.plus aria-hidden="true" />
        </IconButton>
      }
    >
      <Command label={label} shouldFilter={false} className="fr:outline-none">
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder={CHANNEL_EDIT_WORDS.findRole}
          className={OPTION_SEARCH_CLASS}
        />
        <Command.List className={OPTION_LIST_CLASS}>
          <Command.Empty className={OPTION_EMPTY_CLASS}>
            {nothingMatchesLine(query)}
          </Command.Empty>
          {list !== null && !query ? (
            <Command.Item
              value="everyone"
              onSelect={() => pick(null)}
              className={OPTION_ROW_CLASS}
            >
              <S.public
                aria-hidden="true"
                className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
              />
              <span className="fr:min-w-0 fr:flex-1 fr:truncate">
                {CHANNEL_EDIT_WORDS.openToEveryone[question]}
              </span>
            </Command.Item>
          ) : null}
          {choices.map((option, index) => {
            const heading =
              option.kind !== choices[index - 1]?.kind
                ? channelAccessKindHeading(option.kind)
                : null;
            const paint = roleColorOrNull(option.color);
            return (
              <div key={option.entry}>
                {heading ? (
                  <div className="fr:px-2.5 fr:pt-2 fr:pb-1 fr:text-small fr:font-semibold fr:text-text-faint">
                    {heading}
                  </div>
                ) : null}
                <Command.Item
                  value={option.entry}
                  onSelect={() => pick(option.entry)}
                  className={OPTION_ROW_CLASS}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "fr:block fr:size-dot fr:shrink-0 fr:rounded-full",
                      paint ? null : "fr:border fr:border-line",
                    )}
                    style={paint ? { backgroundColor: paint } : undefined}
                  />
                  <span className="fr:min-w-0 fr:flex-1 fr:truncate">
                    {option.name}
                  </span>
                </Command.Item>
              </div>
            );
          })}
        </Command.List>
      </Command>
    </Popover>
  );
}
