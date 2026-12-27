"use client";

import { useMemo } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { throwUnlessOk } from "@repo/api-sdk";
import { formatDayStub, formatEventRelativeWhen } from "@repo/formatting";
import {
  compareByLastName,
  eventTypeColorKeyOrNull,
  isActiveRole,
  leftOutOf,
  NEW_MEMBER_ROLE_SYSTEM_KEY,
  STUDY_REQUIREMENT_MEMBERS_MAX,
  type EventTypeColorKey,
} from "@repo/validation";
import { activityStandingKeys } from "./activity-standing";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { parseChapterRoles } from "./chapter-roles";
import { memberLabel } from "./display-names";
import { onFirstTry } from "./first-try";
import { fraternalRank, usesFraternalOrder } from "./fraternal-order";
import {
  NEXT_STUDY_SESSIONS_SHOWN,
  owedWords,
  type StudyCandidate,
  type StudyOwed,
  type StudyRequirementsBody,
} from "./study-hours";
import { useAttendanceOfViewer } from "./use-event-excuses";
import { useEventTypes } from "./use-event-types";
import { useEvents } from "./use-events";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useMembers } from "./use-members";
import { usePledgeClasses } from "./use-pledge-classes";
import { useRoles } from "./use-roles";

/**
 * Study hours' reads and writes (#8758; `spec/behavior/study-hours.md`), for
 * the member's Hours page and the page whoever manages study hours works
 * from. What each says is `study-hours.ts`.
 */

export const studyHoursKeys = createChapterQueryKeys("study-hours");

/**
 * Every write can move a week, a semester, a person and the member's own
 * figures at once, so all of them are read again, and the standing that
 * Profile's numbers come from.
 */
function refreshStudyHours(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: studyHoursKeys.all }),
    queryClient.invalidateQueries({ queryKey: activityStandingKeys.all }),
  ]);
}

/** The same, asked for: the timer filled, so the server has stopped it. */
export function useRefreshStudyHours() {
  const queryClient = useQueryClient();
  return () => void refreshStudyHours(queryClient);
}

/** The member's own: what they owe, their timer, and this semester's sessions. */
export function useMyStudyHours(options: { enabled?: boolean } = {}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: studyHoursKeys.detail(chapterId!, "mine"),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/study-hours/mine", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    // A host marks them, or their timer runs, on another device.
    staleTime: 0,
    enabled: !!chapterId && (options.enabled ?? true),
  });
}

/** Everyone who owes hours in one week (a Sunday). Needs `geofences:manage`. */
export function useStudyHoursWeek(
  week: string,
  options: { enabled?: boolean } = {},
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: studyHoursKeys.list(chapterId!, { week }),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/study-hours/week", {
        signal,
        params: { query: { week } },
      });
      if (error) throw error;
      return data;
    },
    staleTime: 15_000,
    enabled: !!chapterId && (options.enabled ?? true),
  });
}

/** The whole chapter's semester, the one running now for `null`. */
export function useStudyHoursSemester(
  semester: string | null,
  options: { enabled?: boolean } = {},
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: studyHoursKeys.list(chapterId!, { semester }),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/study-hours/semester", {
        signal,
        params: { query: semester ? { semester } : {} },
      });
      if (error) throw error;
      return data;
    },
    staleTime: 15_000,
    enabled: !!chapterId && (options.enabled ?? true),
    // The semester on screen, and its arrows, stay until the next one lands;
    // never another chapter's.
    placeholderData: (previous, query) =>
      query?.queryKey.includes(chapterId) ? previous : undefined,
  });
}

/**
 * One person's semester, week by week: the one running now for `null`. Needs
 * `geofences:manage`.
 */
export function useMemberStudyHours(
  userId: string,
  semester: string | null,
  options: { enabled?: boolean } = {},
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: [...studyHoursKeys.detail(chapterId!, userId), { semester }],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/study-hours/members/{userId}",
        {
          signal,
          params: { path: { userId }, query: semester ? { semester } : {} },
        },
      );
      if (error) throw error;
      return data;
    },
    staleTime: 15_000,
    enabled: !!chapterId && !!userId && (options.enabled ?? true),
  });
}

/**
 * Sets the same hours for everyone named, replacing what each owed. One save
 * takes `STUDY_REQUIREMENT_MEMBERS_MAX` people, so a larger chapter's
 * Everyone goes in more than one.
 */
export function useSetStudyHours() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["study-hours", "set"],
    mutationFn: async (body: StudyRequirementsBody) => {
      const step = STUDY_REQUIREMENT_MEMBERS_MAX;
      let changed = 0;
      for (let at = 0; at < body.user_ids.length; at += step) {
        const { data, error } = await client.PUT(
          "/v1/study-hours/requirements",
          { body: { ...body, user_ids: body.user_ids.slice(at, at + step) } },
        );
        if (error) throw error;
        changed += data?.changed ?? 0;
      }
      return { changed };
    },
    // Settled, not succeeded: a second save that failed leaves the first set.
    onSettled: () => refreshStudyHours(queryClient),
  });
}

/** Takes a member off the list, from this week on. */
export function useClearStudyHours() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["study-hours", "clear"],
    mutationFn: async (userId: string) => {
      const result = await client.DELETE(
        "/v1/study-hours/requirements/{userId}",
        { params: { path: { userId } } },
      );
      throwUnlessOk(result);
    },
    onSettled: () => refreshStudyHours(queryClient),
  });
}

/** Starts the caller's timer, or answers the one already running. */
export function useStartStudyTimer() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["study-hours", "start"],
    mutationFn: async () => {
      const { data, error } = await client.POST("/v1/study-sessions/start", {
        body: {},
      });
      if (error) throw error;
      return data;
    },
    // Returned, so the button stays pressed until the clock can be drawn.
    onSettled: () => refreshStudyHours(queryClient),
  });
}

/** Stops it, answering the session with the minutes it came to. */
export function useStopStudyTimer() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["study-hours", "stop"],
    mutationFn: async () => {
      const { data, error } = await client.POST("/v1/study-sessions/stop");
      if (error) throw error;
      return data;
    },
    onSettled: () => refreshStudyHours(queryClient),
  });
}

/** Takes a solo session off: the caller's own, or anyone's for the chair. */
export function useRemoveStudySession() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["study-hours", "remove-session"],
    mutationFn: async (id: string) => {
      const result = await client.DELETE("/v1/study-sessions/{id}", {
        params: { path: { id } },
      });
      throwUnlessOk(result);
    },
    onSettled: () => refreshStudyHours(queryClient),
  });
}

// ── Next sessions ───────────────────────────────────────────────────────

/** A coming event that counts study hours, as the member's page lists it. */
export interface NextStudySession {
  id: string;
  day: { month: string; date: string };
  /** "Wednesday · 3:00 PM". */
  when: string;
  /** Where, or its name when it has no place. */
  place: string;
  color: EventTypeColorKey | null;
}

/**
 * The next study events the member is invited to, soonest first, from the
 * Calendar's own reads. Empty until both have answered.
 */
export function useNextStudySessions(
  now: Date,
  options: { enabled?: boolean } = {},
): { sessions: NextStudySession[]; coming: boolean } {
  const events = useEvents(options);
  const types = useEventTypes(options);
  const { invited } = useAttendanceOfViewer();
  const sessions = useMemo(() => {
    const counting = new Map(
      (types.data ?? [])
        .filter((type) => type.counts_study_hours)
        .map((type) => [type.id, eventTypeColorKeyOrNull(type.color_key)]),
    );
    if (counting.size === 0) return [];
    const at = now.getTime();
    return (events.data ?? [])
      .filter(
        (event) =>
          !!event.event_type_id &&
          counting.has(event.event_type_id) &&
          // Only on the calendar: nobody is marked there, so it gives none.
          !event.calendar_only &&
          Date.parse(event.end_time) > at &&
          invited(event),
      )
      .sort((a, b) => a.start_time.localeCompare(b.start_time))
      .slice(0, NEXT_STUDY_SESSIONS_SHOWN)
      .map((event) => ({
        id: event.id,
        day: formatDayStub(event.start_time),
        when: formatEventRelativeWhen(event, now) ?? "",
        place: event.location?.trim() || event.name,
        color: counting.get(event.event_type_id!) ?? null,
      }));
  }, [events.data, types.data, invited, now]);
  return { sessions, coming: onFirstTry(events) || onFirstTry(types) };
}

// ── Who can be given hours ──────────────────────────────────────────────

/**
 * Everyone study hours include, by last name, for the form's list: who is a
 * new member (the chip), their number (the search), and what they owe
 * already, from this week's read. Someone their roles leave out isn't offered:
 * the API turns the whole save away for one of them. So the list waits for
 * the roles; without them (the read failed) it offers everyone.
 */
export function useStudyCandidates(
  owing: readonly { userId: string; owed: StudyOwed }[],
  options: { enabled?: boolean } = {},
) {
  const members = useMembers(options);
  const roles = useRoles(options);
  const classes = usePledgeClasses(options);
  const people = useMemo((): StudyCandidate[] => {
    const all = members.data ?? [];
    const chapterRoles = parseChapterRoles(roles.data);
    const included = all.filter(
      (member) =>
        leftOutOf(chapterRoles, "study_hours", member.role_ids ?? []) === null,
    );
    const activeId = chapterRoles.find((role) => isActiveRole(role))?.id;
    const newId = chapterRoles.find(
      (role) => role.system_key === NEW_MEMBER_ROLE_SYSTEM_KEY,
    )?.id;
    const holds = (roleIds: readonly string[], id: string | undefined) =>
      id !== undefined && roleIds.includes(id);
    const places =
      classes.data && usesFraternalOrder(classes.data)
        ? fraternalRank(all, classes.data)
        : null;
    const owed = new Map(owing.map((row) => [row.userId, row.owed]));
    return included.sort(compareByLastName).map((member) => {
      const roleIds = member.role_ids ?? [];
      const now = owed.get(member.user_id);
      return {
        userId: member.user_id,
        name: memberLabel(member.display_name, member.user_id),
        avatarUrl: member.avatar_url ?? null,
        place: places?.get(member.user_id) ?? null,
        // Holding both is a moment's state while a base role changes.
        newMember: holds(roleIds, newId) && !holds(roleIds, activeId),
        owes: now ? owedWords(now) : null,
      };
    });
  }, [members.data, roles.data, classes.data, owing]);
  const ready = roles.data !== undefined || roles.isError;
  return {
    read: {
      data: ready ? members.data : undefined,
      error: members.error,
      isError: members.isError,
      isFetching: members.isFetching,
      refetch: members.refetch,
    },
    people,
  };
}
