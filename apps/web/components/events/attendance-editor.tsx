"use client";

import React, { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import {
  ALUMNI_FOLLOWING_NOTE,
  ATTENDANCE_SEARCH_FROM,
  EVENT_ATTENDANCE_ANSWER_LABELS,
  alumniRoleIdOf,
  attendanceAnswerChoices,
  attendanceFloorOf,
  describeAttendance,
  everyoneAnswer,
  EVENT_ATTENDANCE_LABELS,
  personAnswerChoices,
  roleAnswer,
  withPerson,
  withEveryoneAnswer,
  withRoleAnswer,
  type EventAttendanceAnswer,
  type EventAttendanceDraft,
} from "@repo/validation";
import { attendanceTargets } from "@repo/hooks/attendance-targets";
import {
  attendancePeopleRows,
  attendancePeopleToAdd,
  attendancePersonName,
  attendancePersonStart,
} from "@repo/hooks/attendance-people";
import { useMembers } from "@repo/hooks";
import { SearchablePicker } from "@/components/shared/searchable-picker";
import { FOCUS_RING } from "@/components/ui/focus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedChoice } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";

/**
 * Who's coming, by tier and role (`spec/behavior/events.md` § Attendance by
 * role): the web editor's half of the mobile Who's coming sheet, on the same
 * moves from `@repo/validation` and the same rows from `attendanceTargets`
 * (`@repo/hooks`), so the two set a rule the same way (#3706).
 *
 * One line says the whole rule; then "Everyone else", one row per tier (Paul,
 * 2026-11-22: a tier like Cabinet is picked whole, and stays current as roles
 * join it), then one row per role, each with the same answers: Required,
 * Optional, Not invited, and on Everyone else On the calendar only (#6098),
 * the whole event's, after which a role row offers only it or Not invited. A role
 * in a tier that is set apart follows the tier's answer. A role that only follows Everyone else
 * holds its answer in neutral ink, a role set apart is lit in the accent.
 * Comparable: Discord's channel permission overrides, a row per role with the
 * same three-way switch and @everyone first.
 *
 * Under the roles, People (#6304): members named one by one, each with the
 * same answers, beating every role of theirs, so Cabinet can be Optional
 * with three of its members Required, a guest outside the invited roles can
 * be asked, and one member of an invited role left out. "Add a person" picks
 * from the chapter's members; the × takes a person off the list, so they
 * follow their roles again. Comparable: Google Calendar's and Outlook's guest
 * list beside a group invite, where one guest can be marked optional.
 *
 * At real scale (an imported chapter brings a hundred roles) the rows flow
 * with the panel's body (nothing scrolls inside a panel, `components.md`
 * § Surface size): the roles set apart lead, then the first few others, with
 * "Show all" for the rest and a search past {@link ATTENDANCE_SEARCH_FROM}.
 * The order is taken when the editor opens, or when the form loads another
 * event's rule, so a row never jumps out from under the pointer.
 */
export function AttendanceEditor({
  value,
  onChange,
  rolesData,
  tiersData,
  tiersLoaded = true,
  rolesState,
  disabled = false,
  allowRequired = true,
  calendarOnlyAllowed = true,
}: {
  value: EventAttendanceDraft;
  onChange: (next: EventAttendanceDraft) => void;
  /** The `GET /v1/roles` payload, Everyone included (offered only where set). */
  rolesData: unknown;
  /** The `GET /v1/role-tiers` payload. */
  tiersData: unknown;
  /** False until the tiers load, so a set tier never reads "Removed tier". */
  tiersLoaded?: boolean;
  rolesState: "loading" | "error" | "ready";
  disabled?: boolean;
  /**
   * False drops Required from the answers, for a member who may make events
   * but not require attendance; a row already Required keeps it so its answer
   * stays visible (`attendanceChoices`).
   */
  allowRequired?: boolean;
  /**
   * False keeps On the calendar only off Everyone else's answers (a form
   * that can't send it); a draft already holding it keeps it.
   */
  calendarOnlyAllowed?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [pinned, setPinned] = useState(() => Object.keys(value.roles));
  // A draft this editor didn't produce (the form loading another event, a
  // type picked) is a new rule: its roles lead. Its own edits keep the order.
  const [seen, setSeen] = useState(value);
  const [emitted, setEmitted] = useState<EventAttendanceDraft | null>(null);
  if (value !== seen) {
    setSeen(value);
    if (value !== emitted) setPinned(Object.keys(value.roles));
  }
  const emit = (next: EventAttendanceDraft) => {
    setEmitted(next);
    onChange(next);
  };

  const alumniId = alumniRoleIdOf(rolesData);
  const ready = rolesState === "ready";
  const { rows, total, nameOf } = useMemo(
    () =>
      attendanceTargets(rolesData, tiersData, pinned, search, {
        missingRole: ready ? "Removed role" : "Role",
        missingTier: tiersLoaded ? "Removed tier" : "Tier",
      }),
    [rolesData, tiersData, pinned, search, ready, tiersLoaded],
  );
  const membersQuery = useMembers();
  const people = attendancePeopleRows(value, membersQuery.data);
  const toAdd = useMemo(
    () => attendancePeopleToAdd(value, membersQuery.data),
    [value, membersQuery.data],
  );
  const personName = attendancePersonName(membersQuery.data);
  const searching = search.trim() !== "";
  const collapsedCount = Math.max(ATTENDANCE_SEARCH_FROM, pinned.length);
  const shown = showAll || searching ? rows : rows.slice(0, collapsedCount);
  const options = (
    row:
      { kind: "everyone" } | { kind: "role"; current: EventAttendanceAnswer },
    floor?: ReturnType<typeof attendanceFloorOf>,
  ) =>
    attendanceAnswerChoices(value, row, {
      allowRequired,
      calendarOnlyAllowed,
      floor,
    }).map((answer) => ({
      value: answer,
      label: EVENT_ATTENDANCE_ANSWER_LABELS[answer],
    }));

  return (
    <div className="grid gap-2">
      {/* Two lines held, so a longer rule never pushes the rows down. */}
      <p
        className="line-clamp-2 min-h-[2lh] text-sm text-muted-foreground"
        aria-live="polite"
      >
        {describeAttendance(value, nameOf, personName)}
      </p>
      {rolesState === "error" ? (
        <p className="text-caption text-warning">
          Couldn&apos;t load your chapter&apos;s roles, so role names may be
          missing.
        </p>
      ) : null}

      <div className="rounded-md border border-border">
        <AttendanceRow name="Everyone else" strong>
          <SegmentedChoice
            dense
            label="Attendance for everyone else"
            options={options({ kind: "everyone" })}
            value={everyoneAnswer(value)}
            onChange={(answer) => emit(withEveryoneAnswer(value, answer))}
            disabled={disabled}
          />
        </AttendanceRow>

        {total > ATTENDANCE_SEARCH_FROM ? (
          <div className="border-t border-border px-3 py-2">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tiers and roles"
              aria-label="Search tiers and roles"
            />
          </div>
        ) : null}

        <ul aria-label="Tiers and roles">
          {shown.map((role) => {
            const setApart = role.id in value.roles;
            const followsTier =
              !setApart && !!role.tierEntry && role.tierEntry in value.roles;
            const current = roleAnswer(value, role.id, role.tierEntry);
            return (
              <li key={role.id} className="border-t border-border">
                <AttendanceRow
                  name={role.name}
                  muted={!setApart}
                  note={
                    role.detail ??
                    (followsTier && role.tierEntry
                      ? `Follows ${nameOf(role.tierEntry)}`
                      : role.id === alumniId &&
                          !setApart &&
                          !value.calendarOnly &&
                          value.everyone !== "not_invited"
                        ? ALUMNI_FOLLOWING_NOTE
                        : undefined)
                  }
                >
                  <SegmentedChoice
                    dense
                    label={`Attendance for ${role.name}`}
                    options={options(
                      { kind: "role", current },
                      attendanceFloorOf(value, role.tierEntry),
                    )}
                    value={current}
                    onChange={(next) =>
                      emit(withRoleAnswer(value, role.id, next, role.tierEntry))
                    }
                    disabled={disabled}
                    quiet={!setApart}
                  />
                </AttendanceRow>
              </li>
            );
          })}
        </ul>
        {shown.length < rows.length ? (
          <div className="border-t border-border px-3 py-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowAll(true)}
            >
              Show all {rows.length}
            </Button>
          </div>
        ) : null}
        {rows.length === 0 ? (
          <p className="border-t border-border px-3 py-3 text-caption text-muted-foreground">
            {rolesState === "loading"
              ? "Loading roles…"
              : rolesState === "error"
                ? "Couldn't load your chapter's roles."
                : total === 0
                  ? "Your chapter has no roles yet."
                  : "No tiers or roles match that search."}
          </p>
        ) : null}
      </div>

      <div className="rounded-md border border-border">
        <p className="px-3 pt-2 pb-1 text-caption font-medium text-muted-foreground">
          People
        </p>
        {people.length > 0 ? (
          <ul aria-label="People">
            {people.map((person) => (
              <li key={person.userId} className="border-t border-border">
                <AttendanceRow
                  name={person.name}
                  trailing={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 shrink-0"
                      aria-label={`Take ${person.name} off the list`}
                      onClick={() =>
                        emit(withPerson(value, person.userId, null))
                      }
                      disabled={disabled}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </Button>
                  }
                >
                  <SegmentedChoice
                    dense
                    label={`Attendance for ${person.name}`}
                    options={personAnswerChoices(
                      value,
                      person.status,
                      allowRequired,
                    ).map((answer) => ({
                      value: answer,
                      label: EVENT_ATTENDANCE_LABELS[answer],
                    }))}
                    value={person.status}
                    onChange={(next) =>
                      emit(withPerson(value, person.userId, next))
                    }
                    disabled={disabled}
                  />
                </AttendanceRow>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="border-t border-border">
          <SearchablePicker
            trigger={
              <button
                type="button"
                disabled={disabled}
                className={cn(
                  "flex min-h-9 w-full items-center gap-2 rounded-b-md px-3 py-1.5 text-left text-sm text-muted-foreground transition hover:bg-card-hover hover:text-foreground",
                  FOCUS_RING,
                )}
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden />
                Add a person
              </button>
            }
            align="start"
            label="Person to add"
            placeholder="Find a member"
            items={toAdd}
            nameOf={(member) => member.name}
            keyOf={(member) => member.userId}
            itemClassName="min-h-control-row gap-2 text-sm pointer-coarse:min-h-11 pointer-coarse:text-base"
            renderItem={(member) => (
              <span className="min-w-0 flex-1 break-words">{member.name}</span>
            )}
            onPick={(member) =>
              emit(
                withPerson(
                  value,
                  member.userId,
                  attendancePersonStart(value, allowRequired),
                ),
              )
            }
            status={
              membersQuery.isLoading
                ? "Loading members…"
                : membersQuery.isError
                  ? "Couldn't load your chapter's members."
                  : undefined
            }
            emptyText="Everyone is already on the list."
          />
        </div>
      </div>
    </div>
  );
}

/** A name and its answers; the answers wrap under the name in a narrow panel. */
function AttendanceRow({
  name,
  trailing,
  note,
  strong = false,
  muted = false,
  children,
}: {
  name: string;
  /** A control right after the name: a person's × (#6304). */
  trailing?: React.ReactNode;
  /** One short line under the name, for a fact the answer can't show. */
  note?: string;
  strong?: boolean;
  muted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
      <span className="grid min-w-[6rem] flex-1">
        <span className="flex min-w-0 items-center gap-1">
          <span
            className={cn(
              "truncate text-sm",
              strong && "font-semibold",
              muted ? "text-muted-foreground" : "text-foreground",
            )}
          >
            {name}
          </span>
          {trailing}
        </span>
        {note ? (
          <span className="text-caption text-muted-foreground">{note}</span>
        ) : null}
      </span>
      {children}
    </div>
  );
}
