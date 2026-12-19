"use client";

import { useState } from "react";
import {
  REPEAT_PANEL_WORDS,
  repeatDayChips,
  repeatEndChoices,
  repeatMenuChoices,
  repeatMonthly,
  repeatPanel,
  repeatPanelCaption,
  repeatPanelSummary,
  repeatUnitChoices,
  type RepeatOwner,
} from "@repo/chat-core/repeat-panel";
import type { RepeatDraft, RepeatEditSeries } from "@repo/validation";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { TextField } from "../ui/field";
import { OPTION_ROW_CLASS, Picker, PickerPill } from "../ui/picker";
import { S } from "../ui/symbol";
import { Popover } from "../ui/popover";
import { LinkButton } from "../ui/section-header";
import { Choice } from "../ui/segments";

/**
 * Repeats: a pill that says how it repeats ("Does not repeat", "Every week
 * on Sunday") and opens a small menu in place (#7976), as Apple Calendar's
 * and Google Calendar's Repeat do: the common repeats written out, then
 * Custom, which turns the same popover into the whole panel (Every N week
 * or month, the days written out, and how it ends). The same menu serves
 * New event and New task (`owner`); the phone has its twin
 * (`apps/mobile/frapp/calendar/repeat-row.tsx`). The lines are
 * `repeatMenuChoices` and each press is `@repo/chat-core/repeat-panel`.
 */
export function RepeatPicker({
  owner,
  draft,
  start,
  series,
  onChange,
  label,
  disabled,
}: {
  owner: RepeatOwner;
  draft: RepeatDraft;
  /** The first event or the task's due, for the weekday and day of month. */
  start: Date;
  /** On an edit, the series a change applies to. */
  series?: RepeatEditSeries;
  onChange: (draft: RepeatDraft) => void;
  label: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const lines = repeatMenuChoices(owner, draft, start, series);
  const repeats = draft.preset !== "NONE";
  const caption = repeats
    ? repeatPanelCaption(owner, draft, start, series)
    : null;
  const monthly =
    draft.preset === "MONTHLY" ? repeatMonthly(draft, start) : null;
  return (
    <Popover
      track="repeat-picker: label"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setCustom(false);
      }}
      label={label}
      align="end"
      trigger={
        <PickerPill
          label={label}
          shown={repeatPanelSummary(owner, draft, start, series)}
          disabled={disabled}
          className={repeats ? "fr:text-accent-text" : undefined}
        />
      }
    >
      {custom ? null : (
        <div role="menu" aria-label={label} className="fr:flex fr:flex-col">
          {lines.map((line) => (
            <button
              key={line.key}
              type="button"
              role="menuitemradio"
              aria-checked={line.on}
              className={cn(OPTION_ROW_CLASS, "fr:hover:bg-fill-hover")}
              onClick={() => {
                if (line.draft !== draft) onChange(line.draft);
                if (line.key === "CUSTOM") {
                  setCustom(true);
                  return;
                }
                setOpen(false);
              }}
            >
              <span className="fr:min-w-0 fr:flex-1 fr:text-left">
                {line.label}
              </span>
              {line.on ? (
                <S.check
                  aria-hidden="true"
                  className="fr:size-icon-small fr:shrink-0"
                />
              ) : null}
            </button>
          ))}
        </div>
      )}
      {custom ? (
        <div className="fr:flex fr:flex-col fr:gap-3">
          <div className="fr:flex fr:items-center fr:gap-2">
            {repeats ? (
              <>
                <span className="fr:text-label fr:text-text-muted">
                  {REPEAT_PANEL_WORDS.every}
                </span>
                <TextField
                  size="base"
                  inputMode="numeric"
                  aria-label={REPEAT_PANEL_WORDS.everyLabel}
                  value={draft.intervalInput}
                  maxLength={3}
                  onChange={(event) =>
                    onChange(repeatPanel.interval(draft, event.target.value))
                  }
                  className="fr:w-14 fr:text-center"
                />
              </>
            ) : null}
            <Picker
              size="small"
              label={REPEAT_PANEL_WORDS.unit}
              value={draft.preset}
              options={repeatUnitChoices(draft.intervalInput)}
              onChange={(preset) => onChange(repeatPanel.unit(draft, preset))}
            />
          </div>
          {draft.preset === "WEEKLY" ? (
            <div
              role="group"
              aria-label={REPEAT_PANEL_WORDS.on}
              className="fr:flex fr:flex-wrap fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5"
            >
              {repeatDayChips(draft, start).map((chip) => (
                <Chip
                  key={chip.day}
                  pressed={chip.on}
                  onPress={() =>
                    onChange(repeatPanel.day(draft, chip.day, start))
                  }
                >
                  {chip.label}
                </Chip>
              ))}
            </div>
          ) : null}
          {monthly && monthly.choices.length > 1 ? (
            <Choice
              label={REPEAT_PANEL_WORDS.on}
              value={monthly.picked}
              options={monthly.choices.map((choice) => ({
                value: choice.by,
                label: choice.label,
              }))}
              onChange={(by) => onChange(repeatPanel.monthly(draft, by))}
            />
          ) : null}
          {repeats ? (
            <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
              <span className="fr:text-label fr:text-text-muted">
                {REPEAT_PANEL_WORDS.ends}
              </span>
              <Picker
                size="small"
                label={REPEAT_PANEL_WORDS.ends}
                value={draft.endKind}
                options={repeatEndChoices(owner)}
                onChange={(endKind) =>
                  onChange(repeatPanel.end(draft, endKind, start))
                }
              />
              {draft.endKind === "until" ? (
                <DateField
                  size="small"
                  label={REPEAT_PANEL_WORDS.endsOn}
                  value={draft.until || null}
                  onChange={(until) =>
                    onChange(repeatPanel.until(draft, until))
                  }
                />
              ) : null}
              {draft.endKind === "count" ? (
                <span className="fr:flex fr:items-center fr:gap-2">
                  <TextField
                    size="base"
                    inputMode="numeric"
                    aria-label={REPEAT_PANEL_WORDS.endsAfter}
                    value={draft.countInput}
                    maxLength={3}
                    onChange={(event) =>
                      onChange(repeatPanel.count(draft, event.target.value))
                    }
                    className="fr:w-14 fr:text-center"
                  />
                  <span className="fr:text-label fr:text-text-muted">
                    {REPEAT_PANEL_WORDS.times(owner)}
                  </span>
                </span>
              ) : null}
            </div>
          ) : null}
          {caption ? (
            <p
              role={caption.problem ? "alert" : undefined}
              className={cn(
                "fr:m-0 fr:text-meta",
                caption.problem ? "fr:text-bad" : "fr:text-text-muted",
              )}
            >
              {caption.text}
            </p>
          ) : null}
          {repeats ? (
            <LinkButton
              size="meta"
              className="fr:self-start"
              onClick={() => {
                onChange(repeatPanel.unit(draft, "NONE"));
                // Closed from here, Radix calls no onOpenChange: the next open
                // starts on the menu again.
                setCustom(false);
                setOpen(false);
              }}
            >
              {REPEAT_PANEL_WORDS.stop}
            </LinkButton>
          ) : null}
        </div>
      ) : null}
    </Popover>
  );
}
