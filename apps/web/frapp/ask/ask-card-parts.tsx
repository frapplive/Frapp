"use client";

import { useState } from "react";
import { X } from "lucide-react";
import {
  FOLLOWER_HEADINGS,
  listedFollowers,
  type FollowerChoice,
} from "@repo/hooks/task-follower-choices";
import {
  allRoles,
  pickerMode,
  personTicked,
  setTick,
  toggleChapter,
  chapterTick,
  togglePerson,
  toggleSet,
  whoLabel,
  whoMatches,
  withMode,
  EVERYONE_IN_CHAPTER,
  WHO_PICKER_COPY,
  type WhoDirectory,
  type WhoMode,
  type WhoSet,
} from "@repo/hooks/task-who-picker";
import { useMemberDisplayNames } from "@repo/hooks";
import { ACT_COPY, TASK_FOLLOWER_COPY, type TaskWho } from "@repo/validation";
import { Checkbox } from "../ui/checkbox";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { Picker, PickerPill, type PickerOption } from "../ui/picker";
import { Popover } from "../ui/popover";
import { Choice } from "../ui/segments";
import { EmptyLine } from "../ui/states";

/**
 * The controls a waiting Ask card holds (#7367): who a task is for, the
 * group it is from, and the members a points change reaches. Each is the
 * new tree's own pill, list or chip, drawn from `@repo/hooks`' models that
 * today's task form and the phone read too.
 */

/**
 * Who a task card is for (2026-11-22): one person, several, or everyone or
 * one person in a role, tier, class or group, as New task picks it. A pill
 * that says who, opening a search over people, then roles and classes,
 * each ticked or not, with Each does it or One claims it once it is more
 * than one person.
 */
export function TaskWhoPill({
  who,
  onChange,
  directory,
  loading,
  invalid,
  disabled,
}: {
  who: TaskWho | null;
  onChange: (who: TaskWho | null) => void;
  directory: WhoDirectory;
  loading: boolean;
  /** Confirm was pressed with nobody picked. */
  invalid: boolean;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [held, setHeld] = useState<WhoMode>("each");
  const mode = pickerMode(who, held);
  const people = directory.people.filter((person) =>
    whoMatches(person.name, query),
  );
  const sets: WhoSet[] = [...allRoles(directory), ...directory.groups].filter(
    (set) => set.memberIds.length > 0 && whoMatches(set.name, query),
  );
  const everyone = whoMatches(EVERYONE_IN_CHAPTER, query);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
      label={WHO_PICKER_COPY.title}
      align="end"
      trigger={
        <PickerPill
          shown={whoLabel(who, directory)}
          placeholder={ACT_COPY.pick_member}
          label={ACT_COPY.field_for}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-haspopup="dialog"
          className={cn(invalid && "fr:border-bad")}
        />
      }
    >
      <div className="fr:flex fr:max-h-picker-list fr:flex-col fr:gap-3">
        <SearchField
          size="base"
          autoFocus
          label={WHO_PICKER_COPY.search}
          placeholder={WHO_PICKER_COPY.search}
          value={query}
          onChange={setQuery}
        />
        {who && who.kind !== "person" ? (
          <Choice
            label={WHO_PICKER_COPY.title}
            options={[
              { value: "each", label: WHO_PICKER_COPY.each },
              { value: "someone", label: WHO_PICKER_COPY.someone },
            ]}
            value={mode}
            onChange={(next: WhoMode) => {
              setHeld(next);
              onChange(withMode(who, next));
            }}
          />
        ) : null}
        <div className="fr:flex fr:min-h-0 fr:flex-col fr:gap-3 fr:overflow-y-auto">
          {loading ? <EmptyLine>{WHO_PICKER_COPY.loading}</EmptyLine> : null}
          {!loading && people.length === 0 && sets.length === 0 && !everyone ? (
            <EmptyLine>{WHO_PICKER_COPY.noMatch}</EmptyLine>
          ) : null}
          {sets.length > 0 || everyone ? (
            <WhoGroup heading={WHO_PICKER_COPY.rolesAndClasses}>
              {everyone ? (
                <Checkbox
                  checked={chapterTick(who, directory) === "all"}
                  onCheckedChange={() =>
                    onChange(toggleChapter(who, mode, directory))
                  }
                >
                  {EVERYONE_IN_CHAPTER}
                </Checkbox>
              ) : null}
              {sets.map((set) => (
                <Checkbox
                  key={`${set.kind}:${set.id}`}
                  checked={setTick(who, set, directory) === "all"}
                  onCheckedChange={() =>
                    onChange(toggleSet(who, set, mode, directory))
                  }
                >
                  {`${set.name} · ${set.memberIds.length}`}
                </Checkbox>
              ))}
            </WhoGroup>
          ) : null}
          {people.length > 0 ? (
            <WhoGroup heading={WHO_PICKER_COPY.people}>
              {people.map((person) => (
                <Checkbox
                  key={person.userId}
                  checked={personTicked(who, person.userId, directory)}
                  onCheckedChange={() =>
                    onChange(togglePerson(who, person.userId, mode, directory))
                  }
                >
                  {person.name}
                </Checkbox>
              ))}
            </WhoGroup>
          ) : null}
        </div>
      </div>
    </Popover>
  );
}

function WhoGroup({
  heading,
  children,
}: {
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={heading}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">{heading}</p>
      {children}
    </div>
  );
}

/** "Just you" in From's list: a picker's value can't be "". */
const JUST_YOU = "__just_you";

/**
 * From (#5473): Just you, or a tier, role or group the viewer is in, each
 * kind under its own words. A task already from one the viewer isn't in
 * keeps it listed, by the name its read carries.
 */
export function TaskFromPicker({
  value,
  currentName,
  choices,
  onChange,
  disabled,
}: {
  value: string | null;
  currentName: string | null;
  choices: FollowerChoice[];
  onChange: (entry: string | null) => void;
  disabled: boolean;
}) {
  const listed = listedFollowers(choices, value, currentName);
  const options: PickerOption<string>[] = [
    { value: JUST_YOU, label: TASK_FOLLOWER_COPY.justYou },
    ...listed.map((choice) => ({
      value: choice.entry,
      label: choice.name,
      detail:
        choice.count > 0
          ? `${FOLLOWER_HEADINGS[choice.kind]} · ${choice.count}`
          : FOLLOWER_HEADINGS[choice.kind],
    })),
  ];
  return (
    <Picker
      value={value ?? JUST_YOU}
      onChange={(next) => onChange(next === JUST_YOU ? null : next)}
      options={options}
      label={TASK_FOLLOWER_COPY.field}
      disabled={disabled}
      align="end"
    />
  );
}

/**
 * The members a points card reaches, as faces with names, each with its X
 * (take a member off), and Add a member: what a request leaves unsaid
 * (#718). A long list folds behind Show members.
 */
export function PointsMembers({
  targets,
  addable,
  nameOf,
  flagged,
  disabled,
  onRemove,
  onAdd,
}: {
  targets: readonly string[];
  /** Members who can still be added, by id, in the roster's order. */
  addable: readonly string[];
  nameOf: (userId: string) => string;
  /** Confirm was pressed with nobody left. */
  flagged: boolean;
  disabled: boolean;
  onRemove: (userId: string) => void;
  onAdd: (userId: string) => void;
}) {
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const [shown, setShown] = useState(false);
  const folds = targets.length > 5;
  const open = shown || !folds;
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      {folds ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setShown((was) => !was)}
          className={cn(
            "fr:w-fit fr:cursor-pointer fr:rounded-mark fr:border-0 fr:bg-transparent fr:p-0 fr:text-meta fr:text-text-muted fr:hover:text-text",
            FOCUS_CLASS,
          )}
        >
          {open ? ACT_COPY.hide_members : ACT_COPY.show_members}
        </button>
      ) : null}
      {open && targets.length > 0 ? (
        <ul
          aria-label={ACT_COPY.field_members}
          className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-1.5 fr:p-0"
        >
          {targets.map((userId) => {
            const name = nameOf(userId);
            return (
              <li
                key={userId}
                className="fr:flex fr:h-control-small fr:items-center fr:gap-1.5 fr:rounded-full fr:border fr:border-line-strong fr:bg-fill-field fr:pr-1 fr:pl-1"
              >
                <Face
                  size="small"
                  name={name}
                  src={avatarFor(userId)}
                  tint={avatarTintFor(userId)}
                />
                <span className="fr:truncate fr:text-meta fr:text-text">
                  {name}
                </span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemove(userId)}
                  aria-label={`${ACT_COPY.remove_member} ${name}`}
                  className={cn(
                    "fr:flex fr:size-icon fr:cursor-pointer fr:items-center fr:justify-center fr:rounded-full fr:border-0 fr:bg-transparent fr:text-text-muted fr:hover:text-text fr:disabled:cursor-default",
                    FOCUS_CLASS,
                  )}
                >
                  <X aria-hidden="true" className="fr:size-icon-small" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {addable.length > 0 ? (
        <Picker
          value={null}
          onChange={onAdd}
          placeholder={ACT_COPY.add_member}
          label={ACT_COPY.add_member}
          disabled={disabled}
          options={addable.map((userId) => ({
            value: userId,
            label: nameOf(userId),
          }))}
        />
      ) : null}
      {flagged && targets.length === 0 ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {ACT_COPY.no_members}
        </p>
      ) : null}
    </div>
  );
}
