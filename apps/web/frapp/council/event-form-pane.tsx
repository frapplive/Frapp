"use client";

import { Command } from "cmdk";
import { useState } from "react";
import {
  EVENT_FORM_LABELS,
  withEventFormDate,
  withEventFormEnd,
  withEventFormStart,
} from "@repo/chat-core/event-form";
import {
  COUNCIL_CHAPTERS_ALL,
  COUNCIL_CHAPTERS_NONE,
  COUNCIL_EVENT_NEED_OPTIONS,
  COUNCIL_EVENT_WORDS as WORDS,
  COUNCIL_NEED_MAX,
  councilChaptersPicked,
  councilChaptersPressed,
  councilRoleOffers,
  isCouncilChapterPicked,
  type CouncilEventDetail,
  type CouncilEventRow,
} from "@repo/hooks/council-events";
import { groupCouncilChapters, useCouncilChapters } from "@repo/hooks";
import { useCouncilEventForm } from "@repo/hooks/use-council-events";
import {
  COUNCIL_EVENT_DESCRIPTION_MAX,
  COUNCIL_EVENT_LOCATION_MAX,
  COUNCIL_EVENT_NAME_MAX,
  COUNCIL_EVENT_ROLE_MAX,
  COUNCIL_EVENT_ROLES_MAX,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { TextArea, TextField } from "../ui/field";
import {
  FormPane,
  FormTitle,
  PropertyRow,
  useFocusFirst,
} from "../ui/form-pane";
import { NumberField } from "../ui/number-field";
import {
  MultiPicker,
  OPTION_LIST_CLASS,
  OPTION_ROW_CLASS,
  OptionSearch,
  type PickerOption,
} from "../ui/picker";
import { Popover } from "../ui/popover";
import { Choice } from "../ui/segments";
import { S } from "../ui/symbol";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { MemberMark } from "./recruitment-tables";

/**
 * A council's New event, and Edit on one (#8909; board ce-1), beside the
 * calendar: when and where, which chapters come, and what each one sends (a
 * number of people, a percent of its members, or certain roles).
 */
export function CouncilEventFormPane({
  editing,
  onClose,
  onSaved,
  back,
}: {
  editing: CouncilEventRow | null;
  onClose: () => void;
  onSaved: (event: CouncilEventDetail) => void;
  /** In a narrow window the form takes the page, with a crumb back. */
  back?: { to: string; onBack: () => void };
}) {
  const form = useCouncilEventForm({
    editing,
    onSaved: (event) => {
      toast({
        line: editing ? WORDS.saved : WORDS.created(event.name),
        track: editing ? "council event: saved" : "council event: created",
      });
      onSaved(event);
    },
  });
  const { draft, set } = form;
  const guard = useUnsavedGuard({ changed: form.changed });
  const titleRef = useFocusFirst(editing === null);
  const members = groupCouncilChapters(useCouncilChapters().data ?? []).members;
  const chapters = members.filter((row) => row.link.status === "accepted");
  const options: PickerOption<string>[] = [
    {
      value: COUNCIL_CHAPTERS_ALL,
      label: councilChaptersPicked(null, chapters.length || null),
    },
    { value: COUNCIL_CHAPTERS_NONE, label: WORDS.councilOnly },
    ...chapters.map((row) => ({
      value: row.chapter.id,
      label: row.chapter.name,
      lead: <MemberMark chapter={row.chapter} />,
      group: WORDS.chapters,
    })),
  ];
  const councilOnly = draft.chapterIds?.length === 0;

  return (
    <FormPane
      heading={editing ? WORDS.editTitle : WORDS.newTitle}
      actionLabel={editing ? WORDS.save : WORDS.create}
      track={editing ? "Save council event" : "Create council event"}
      unmet={
        form.unmet ?? (editing && !form.changed ? WORDS.nothingChanged : null)
      }
      pending={form.pending}
      onAction={form.submit}
      onClose={onClose}
      back={back && { ...back, onBack: () => guard.attempt(back.onBack) }}
      restored={form.restored}
      onDiscard={form.discard}
      failure={form.failure}
      guard={guard}
      title={
        <FormTitle
          ref={titleRef}
          aria-label={WORDS.name}
          placeholder={WORDS.name}
          maxLength={COUNCIL_EVENT_NAME_MAX}
          value={draft.name}
          onChange={(event) => set({ name: event.target.value })}
        />
      }
      after={
        <TextArea
          aria-label={EVENT_FORM_LABELS.details}
          placeholder={EVENT_FORM_LABELS.detailsPlaceholder}
          maxLength={COUNCIL_EVENT_DESCRIPTION_MAX}
          value={draft.description}
          onChange={(event) => set({ description: event.target.value })}
        />
      }
    >
      <PropertyRow label={EVENT_FORM_LABELS.when} problem={form.problem}>
        <DateField
          label={EVENT_FORM_LABELS.day}
          value={draft.date || null}
          onChange={(date) => set((held) => withEventFormDate(held, date))}
        />
        <TimeField
          label={EVENT_FORM_LABELS.starts}
          value={draft.startTime || null}
          onChange={(time) => set((held) => withEventFormStart(held, time))}
        />
        <span className="fr:text-label fr:text-text-muted">
          {EVENT_FORM_LABELS.to}
        </span>
        <TimeField
          label={EVENT_FORM_LABELS.ends}
          value={draft.endTime || null}
          anchor={draft.startTime || undefined}
          onChange={(time) => set((held) => withEventFormEnd(held, time))}
        />
      </PropertyRow>
      <PropertyRow label={EVENT_FORM_LABELS.where}>
        <TextField
          aria-label={EVENT_FORM_LABELS.where}
          placeholder={EVENT_FORM_LABELS.wherePlaceholder}
          maxLength={COUNCIL_EVENT_LOCATION_MAX}
          value={draft.location}
          onChange={(event) => set({ location: event.target.value })}
        />
      </PropertyRow>
      <PropertyRow label={WORDS.chapters}>
        <MultiPicker
          label={WORDS.chapters}
          align="end"
          shown={councilChaptersPicked(
            draft.chapterIds,
            chapters.length || null,
          )}
          picked={(value) => isCouncilChapterPicked(draft.chapterIds, value)}
          onToggle={(value) =>
            set((held) => ({
              ...held,
              chapterIds: councilChaptersPressed(held.chapterIds, value),
            }))
          }
          options={options}
        />
      </PropertyRow>
      {councilOnly ? null : (
        <PropertyRow label={WORDS.eachSends} stacked>
          <Choice
            label={WORDS.eachSends}
            options={COUNCIL_EVENT_NEED_OPTIONS}
            value={draft.needKind}
            onChange={(needKind) => set({ needKind })}
            className="fr:self-start"
          />
          {draft.needKind === "number" ? (
            <NumberField
              label={WORDS.number}
              unit={WORDS.people}
              value={draft.number}
              min={1}
              max={COUNCIL_NEED_MAX.number}
              onChange={(number) => set({ number })}
            />
          ) : draft.needKind === "percent" ? (
            <NumberField
              label={WORDS.percent}
              unit={WORDS.ofMembers}
              value={draft.percent}
              min={1}
              max={COUNCIL_NEED_MAX.percent}
              onChange={(percent) => set({ percent })}
            />
          ) : draft.needKind === "roles" ? (
            <Roles roles={draft.roles} onChange={(roles) => set({ roles })} />
          ) : null}
        </PropertyRow>
      )}
    </FormPane>
  );
}

/** The roles each chapter sends: the usual ones to pick, or one typed. */
function Roles({
  roles,
  onChange,
}: {
  roles: string[];
  onChange: (roles: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const offers = councilRoleOffers(roles, query);
  return (
    <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5">
      {roles.map((role) => (
        <Chip
          key={role}
          removeLabel={WORDS.removeRole(role)}
          onRemove={() => onChange(roles.filter((each) => each !== role))}
        >
          {role}
        </Chip>
      ))}
      {roles.length < COUNCIL_EVENT_ROLES_MAX ? (
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setQuery("");
          }}
          width="content"
          padded={false}
          label={WORDS.roles}
          className="fr:min-w-menu"
          trigger={
            <Button
              size="small"
              track="Add council event role"
              glyph={<S.plus aria-hidden="true" />}
            >
              {WORDS.addRole}
            </Button>
          }
        >
          <Command
            label={WORDS.roles}
            shouldFilter={false}
            className="fr:outline-none"
          >
            <OptionSearch
              value={query}
              onValueChange={setQuery}
              maxLength={COUNCIL_EVENT_ROLE_MAX}
              placeholder={WORDS.findRole}
            />
            <Command.List className={OPTION_LIST_CLASS}>
              {offers.map((role) => (
                <Command.Item
                  key={role}
                  value={role}
                  onSelect={() => {
                    setQuery("");
                    onChange([...roles, role]);
                  }}
                  className={OPTION_ROW_CLASS}
                >
                  {role}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </Popover>
      ) : null}
    </div>
  );
}
