import { useMemo } from "react";
import { eventInvitees, type EventAttendanceFields } from "@repo/validation";
import { memberLabel } from "./display-names";
import { useMembers, type MemberProfile } from "./use-members";

/**
 * The members an event invites, by name, from the chapter's member list and
 * the event's rule, roles and people (`eventInvitees`): the event page's Who's coming
 * list and headcount, and the roster's rows, on both apps. `null` while the
 * list loads or when it can't be read, so a count never reads as zero by
 * mistake.
 */
export function useEventInvitees(
  audience: EventAttendanceFields,
): MemberProfile[] | null {
  const membersQuery = useMembers();
  const {
    is_mandatory,
    required_role_ids,
    optional_role_ids,
    excluded_role_ids,
    others_invited,
    required_user_ids,
    optional_user_ids,
    excluded_user_ids,
  } = audience;
  // The role lists come in as fresh arrays each render (`attendanceFieldsOf`
  // filters them), so the memo keys on their contents.
  const required = required_role_ids?.join(",");
  const optional = optional_role_ids?.join(",");
  const excluded = excluded_role_ids?.join(",");
  const requiredPeople = required_user_ids?.join(",");
  const optionalPeople = optional_user_ids?.join(",");
  const excludedPeople = excluded_user_ids?.join(",");
  return useMemo(() => {
    if (!membersQuery.data) return null;
    const invited = eventInvitees(
      {
        is_mandatory,
        required_role_ids: required?.split(",").filter(Boolean),
        optional_role_ids: optional?.split(",").filter(Boolean),
        excluded_role_ids: excluded?.split(",").filter(Boolean),
        required_user_ids: requiredPeople?.split(",").filter(Boolean),
        optional_user_ids: optionalPeople?.split(",").filter(Boolean),
        excluded_user_ids: excludedPeople?.split(",").filter(Boolean),
        others_invited,
      },
      membersQuery.data.filter((member) => !!member.user_id),
    );
    return [...invited].sort((a, b) =>
      memberLabel(a.display_name, a.user_id).localeCompare(
        memberLabel(b.display_name, b.user_id),
      ),
    );
  }, [
    membersQuery.data,
    is_mandatory,
    required,
    optional,
    excluded,
    requiredPeople,
    optionalPeople,
    excludedPeople,
    others_invited,
  ]);
}
