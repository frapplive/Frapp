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
  // The role lists come in as fresh arrays each render (`attendanceFieldsOf`
  // filters them), so the memo keys on their contents.
  const rule = JSON.stringify(audience);
  return useMemo(() => {
    if (!membersQuery.data) return null;
    const invited = eventInvitees(
      JSON.parse(rule) as EventAttendanceFields,
      membersQuery.data.filter((member) => !!member.user_id),
    );
    return [...invited].sort((a, b) =>
      memberLabel(a.display_name, a.user_id).localeCompare(
        memberLabel(b.display_name, b.user_id),
      ),
    );
  }, [membersQuery.data, rule]);
}
