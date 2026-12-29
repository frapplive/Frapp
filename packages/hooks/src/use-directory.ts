"use client";

/**
 * The new tree's Directory, read once for both apps (#6454, 3D2): web's
 * `frapp/directory/directory-page.tsx` and the phone's
 * `frapp/directory/directory-screen.tsx` call this and only draw what it
 * answers, so the two lists hold the same members, in the same order, under
 * the same filters.
 *
 * What it reads: the chapter's member list (actives and alumni are split on
 * the server's `is_alumni`, as today's Directory does), the roles and tiers
 * a row's office is ranked by, the pledge classes, the viewer's permissions,
 * the phone reach an officer filters by, the standing a "Most" sort ranks by,
 * the Invited list for someone who can invite, and a typed search
 * (`GET /v1/members/search`, actives and alumni together).
 *
 * What it doesn't decide: which modules are on (each app reads its own gate
 * and passes `pointsOn` and `serviceOn`), and where the list and sort live
 * (web keeps them in the address; the phone in state).
 */
import { useDeferredValue, useMemo, useRef } from "react";
import {
  can,
  canAny,
  compareByLastName,
  compareRolesByRank,
  emailReach,
  EXEC_PERMISSIONS,
  heldRoles,
  isActiveRole,
  isBaseRole,
  leftOutOf,
  needsBaseRole,
  NO_BASE_ROLE_LABEL,
  NEW_MEMBER_ROLE_SYSTEM_KEY,
  PHONE_REACH_FILTER_OPTIONS,
  PHONE_REACH_LABEL,
  permissionsNotGivable,
  tierPositionsOf,
  officeTitle,
  type PhoneReachFilter,
  type RoleArea,
} from "@repo/validation";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { parseChapterRoles, type ChapterRole } from "./chapter-roles";
import { memberEmailsToCopy } from "./copy-emails";
import { directoryFilterRows } from "./directory-filter-rows";
import {
  DIRECTORY_ORDER_SORT,
  directoryRowLine,
  filterDirectoryMembers,
  type DirectoryStatus,
} from "./directory-list";
import {
  alumnusRowLine,
  DIRECTORY_DEFAULT_LIST_SORT,
  directorySorts,
  groupByClassYear,
  groupByOffice,
  groupByPledgeClass,
  isCurrentList,
  offeredSort,
  officersOf,
  sortStanding,
  DIRECTORY_WORDS,
  type ClassSection,
  type DirectoryList,
  type DirectorySort,
  type DirectorySortOption,
  type OfficeSection,
} from "./directory-page";
import { memberLabel } from "./display-names";
import { factOptions } from "./fact-options";
import {
  fraternalDrop,
  fraternalOrderComparator,
  fraternalRank,
  usesFraternalOrder,
} from "./fraternal-order";
import { filtersOn, type FilterRange, type FilterRow } from "./filter-rows";
import { onFirstTry } from "./first-try";
import { useKeptView } from "./kept-view";
import { matchWords } from "./lit-words";
import { NO_BASE_ROLE_FILTER } from "./member-assignments";
import {
  assignsRole,
  callerReach,
  memberStanding,
  normalizeTieredRoles,
  normalizeTiers,
} from "./role-tiers";
import { useMemberPhoneReach } from "./member-phone-reach";
import { useStandings, DEFAULT_STANDINGS_WINDOW } from "./standings";
import { useChatOnly } from "./chapter-gates";
import { useCurrentChapter } from "./use-chapters";
import { pointWordsOf } from "./use-point-words";
import { useInvitedList } from "./use-invites";
import { useOpenJoinRequests } from "./use-join-requests";
import { useMemberSearch, useMembers, type MemberProfile } from "./use-members";
import {
  useAssignPledgeClasses,
  usePledgeClasses,
  useSetFraternalOrder,
} from "./use-pledge-classes";
import { useRoleTiers } from "./use-role-tiers";
import { useRoles } from "./use-roles";
import { useMyPermissions, useViewerUserId } from "./use-user";

/** One member as a Directory row draws them. */
export type DirectoryRow = {
  member: MemberProfile;
  name: string;
  /**
   * The row's one line (R8Dir): office then class for an active, class year
   * and city for an alumnus. `null` with nothing to say. A narrow list and
   * the phone draw it; a wide list draws the columns below instead.
   */
  line: string | null;
  /**
   * The wide list's columns (picked 12-17), and the two-line row's office
   * at its end: the member's office (`officeTitle`, which also names New
   * Member and a tier role such as Lavaliers), their class's name, and
   * their graduation year. `null` where unknown. An alumnus's city, company
   * and email (#8922) are their member's own.
   */
  columns: {
    office: string | null;
    className: string | null;
    year: number | null;
  };
  /**
   * An alumnus Copy emails leaves out, their address being Apple's: a lock at
   * the end of a row with no Email column, for someone who can copy (#8922).
   */
  emailLocked: boolean;
  /**
   * An officer who may give roles sees this member holds no base role yet
   * (#5802): the yellow mark, "Needs a base role" on hover. Never on an
   * alumnus.
   */
  missingBase: boolean;
  /**
   * `false` while the roles or tiers still load: the line would name the
   * wrong office and then change (note 275), so the row draws a skeleton
   * line until it is `true`.
   */
  lineReady: boolean;
  /** Hasn't finished setting up: the yellow waiting symbol. */
  pending: boolean;
  /** Their place under a "Most" sort, or `null` (unranked, or another sort). */
  rank: number | null;
  /** How many share that place, them included. */
  tied: number;
  /**
   * Their total under a "Most" sort, as the row prints it. `null` for a
   * member the points board leaves out (`Standings.onBoard`).
   */
  figure: string | null;
  /** The viewer's own row, which a ranking marks. */
  own: boolean;
};

const NO_FILTER = {
  roleId: null as string | null,
  yearFrom: null as string | null,
  yearTo: null as string | null,
  city: null as string | null,
  company: null as string | null,
  major: null as string | null,
  classId: null as string | null,
  status: null as DirectoryStatus | null,
  phoneReach: null as PhoneReachFilter | null,
};

/** Whether a member holds a role, its ids compared lower-cased as the guard compares them. */
function holdsRole(member: MemberProfile, roleId: string): boolean {
  const id = roleId.toLowerCase();
  return (member.role_ids ?? []).some((held) => held.toLowerCase() === id);
}

/** A member who isn't an alumnus and holds no base role yet (#5802). */
function isMissingBaseRole(
  roles: readonly ChapterRole[],
  member: MemberProfile,
): boolean {
  return (
    member.is_alumni !== true && needsBaseRole(roles, member.role_ids ?? [])
  );
}

export function useDirectory(input: {
  list: DirectoryList;
  /** The sort asked for (the address's `sort`, or the phone's pick). */
  sort: string | null;
  pointsOn: boolean;
  serviceOn: boolean;
  /**
   * The Directory's own list keeps its search and filters while a member is
   * elsewhere (`kept-view.ts`), under this name. Left out by a card or a
   * profile, which read the same list for one member.
   */
  keep?: "directory";
  /**
   * A link asked for a list or an order: it shows whole, with no search or
   * filter left from before. Read as the page opens.
   */
  whole?: boolean;
}) {
  const viewerId = useViewerUserId();
  const chapter = useCurrentChapter();
  const words = memberViewVocabulary(chapter.data);
  const classWord = vocab("class", words);
  const orderWord = vocab("order", words);
  const pointWords = pointWordsOf(chapter.data);
  const membersRead = useMembers();
  const rolesRead = useRoles();
  const tiersRead = useRoleTiers();
  const classesRead = usePledgeClasses();
  const permissionsRead = useMyPermissions();
  const permissions = permissionsRead.data?.permissions;
  const canInvite = can("members:invite", permissions);
  const canGiveRole = can("roles:manage", permissions);
  const canCopyEmails = canAny(EXEC_PERMISSIONS, permissions);
  // Fraternal order (#6529): drag in the order view, and the class tools.
  // The chapter's order is outside chat, so a chat only one reads it (#8877).
  const canOrder = !useChatOnly() && can("members:order", permissions);
  const invitedRead = useInvitedList({ enabled: canInvite });
  // A council's members have who asked to join it over them.
  const asksRead = useOpenJoinRequests({ enabled: canInvite });
  // Invited only for someone who can invite: anyone else asking for it
  // (a shared link, or a permission taken away while it is open) gets
  // Actives, with Actives' sorts and filters.
  // A council has no alumni (no Alumni role), so its Directory is the one
  // list of members, as today's is (#5933).
  const council = chapter.data?.kind === "council";
  const roles = useMemo(
    () => parseChapterRoles(rolesRead.data),
    [rolesRead.data],
  );
  // Actives, New members and All (Paul, 2026-12-17) are told apart by the
  // base role a member holds, so they need the chapter's Actives role. A
  // council, or a chapter without one, keeps one list of everyone who isn't
  // an alumnus, under Actives.
  const { activeRole, newRole } = useMemo(() => {
    const active = council
      ? undefined
      : roles.find((role) => isActiveRole(role));
    return {
      activeRole: active,
      newRole: active
        ? roles.find((role) => role.system_key === NEW_MEMBER_ROLE_SYSTEM_KEY)
        : undefined,
    };
  }, [roles, council]);
  const split = activeRole !== undefined;
  // The lists wait for the roles they're told apart by, so a list never
  // opens holding everyone and then shrinks; a failed read keeps one list.
  const rolesKnown = rolesRead.data !== undefined || rolesRead.isError;
  const list: DirectoryList =
    (input.list === "invited" && !canInvite) ||
    (input.list === "alumni" && council) ||
    (rolesKnown && input.list === "all" && !split) ||
    (rolesKnown && input.list === "new" && !newRole)
      ? "actives"
      : input.list;
  const { reach } = useMemberPhoneReach();
  const seesPhoneReach = reach?.scope === "chapter";

  const keep = (part: string) => (input.keep ? `${input.keep}:${part}` : null);
  const [query, setQuery] = useKeptView(
    keep("search"),
    "",
    input.whole ? "" : undefined,
  );
  const typed = query.trim();
  const deferred = useDeferredValue(typed);
  const searchRead = useMemberSearch(deferred);
  const [picks, setPicks] = useKeptView(
    keep("filters"),
    NO_FILTER,
    input.whole ? NO_FILTER : undefined,
  );
  const [window, setWindow] = useKeptView<string>(
    keep("window"),
    DEFAULT_STANDINGS_WINDOW,
  );

  const positions = useMemo(
    () => tierPositionsOf(tiersRead.data ?? []),
    [tiersRead.data],
  );
  const classes = useMemo(() => classesRead.data ?? [], [classesRead.data]);
  const classNameOf = useMemo(() => {
    const byId = new Map(classes.map((entry) => [entry.id, entry.name]));
    return (id: string | null | undefined) =>
      id ? (byId.get(id) ?? null) : null;
  }, [classes]);

  const all = useMemo(() => membersRead.data ?? [], [membersRead.data]);
  // Everyone who isn't an alumnus: All, or the one list without the split.
  const current = useMemo(() => all.filter((m) => m.is_alumni !== true), [all]);
  const alumni = useMemo(() => all.filter((m) => m.is_alumni === true), [all]);
  const activeId = activeRole?.id ?? null;
  const newId = newRole?.id ?? null;
  const actives = useMemo(
    () =>
      activeId === null
        ? current
        : current.filter((member) => holdsRole(member, activeId)),
    [current, activeId],
  );
  // A member holding both is an active: giving one base role takes the
  // others away, so both is only a moment's state.
  const newMembers = useMemo(
    () =>
      newId === null
        ? []
        : current.filter(
            (member) =>
              holdsRole(member, newId) &&
              (activeId === null || !holdsRole(member, activeId)),
          ),
    [current, newId, activeId],
  );

  const keepsClasses =
    classesRead.data !== undefined && usesFraternalOrder(classes);
  // Each active's place in the whole chapter, 1 to N (#6529, decision 7):
  // the number a row and a profile show. Alumni and members with no class
  // hold none.
  // Not memoised: a handful of options, and a manual memo here is one the
  // react-hooks lint can't keep (`preserve-manual-memoization`). `places`,
  // the costly one, is.
  const sortOptions: DirectorySortOption[] = directorySorts({
    list,
    classWord: keepsClasses ? orderWord : null,
    points: input.pointsOn,
    service: input.serviceOn,
    words: pointWords,
  });
  const sort: DirectorySort = offeredSort(input.sort, sortOptions);
  // Each active's place in the whole chapter, 1 to N (#6529, decision 7):
  // the number a row and a profile show. Alumni and members with no class
  // hold none.
  const places = useMemo(
    () =>
      keepsClasses ? fraternalRank(all, classes) : new Map<string, number>(),
    [keepsClasses, all, classes],
  );
  const setOrder = useSetFraternalOrder();
  const assignClasses = useAssignPledgeClasses();
  // Only the newest drop can be undone: an older toast's Undo would put back
  // a whole class as it was before every later drop too.
  const lastDrop = useRef(0);
  const metric = isCurrentList(list) ? sortStanding(sort) : null;
  const standings = useStandings(metric, window, pointWords);

  // A line waits for the roles and the tiers (note 275); a failed tier read
  // ranks without them rather than waiting for ever.
  const lineReady =
    rolesRead.data !== undefined &&
    (tiersRead.data !== undefined || tiersRead.isError);
  const rankableRoles = useMemo(
    () => roles.filter((role) => !role.everyone),
    [roles],
  );

  const rowOf = (member: MemberProfile): DirectoryRow => {
    const userId = member.user_id;
    // An officer sees a member still missing a base role by the yellow
    // mark at the row's end (12-17), not by words in the line.
    const missingBase = canGiveRole ? isMissingBaseRole(roles, member) : false;
    const className = classNameOf(member.pledge_class_id);
    const line = member.is_alumni
      ? alumnusRowLine(member)
      : directoryRowLine({
          roles: rankableRoles,
          roleIds: member.role_ids ?? [],
          positions,
          className,
        });
    const columns = {
      office: officeTitle(rankableRoles, member.role_ids ?? [], positions),
      className,
      year:
        typeof member.graduation_year === "number"
          ? member.graduation_year
          : null,
    };
    const rank = metric ? standings.rankOf(userId) : null;
    return {
      member,
      name: memberLabel(member.display_name, userId),
      line,
      columns,
      emailLocked:
        canCopyEmails &&
        member.is_alumni === true &&
        emailReach(member.email) === "hidden",
      missingBase,
      lineReady: member.is_alumni ? true : lineReady,
      pending: member.has_completed_onboarding !== true,
      rank,
      tied: metric ? standings.tiedOf(userId) : 0,
      figure:
        metric === "service" || (metric && standings.onBoard(userId))
          ? standings.figure(standings.totalOf(userId))
          : null,
      own: userId === viewerId,
    };
  };

  // The filters, in `directoryFilterRows`' order: Sort is in its own pill,
  // and a standing's period stays in the panel, uncounted.
  const listed =
    list === "alumni"
      ? alumni
      : list === "all"
        ? current
        : list === "new"
          ? newMembers
          : actives;
  const yearOptions = useMemo(
    () =>
      [
        ...new Set(
          listed
            .map((m) => m.graduation_year)
            .filter((y): y is number => typeof y === "number"),
        ),
      ]
        .sort((a, b) => a - b)
        .map((y) => ({ value: String(y), label: String(y) })),
    [listed],
  );
  const roleOptions = useMemo(
    () => [
      ...(canGiveRole && roles.some(isBaseRole)
        ? [{ value: NO_BASE_ROLE_FILTER, label: NO_BASE_ROLE_LABEL }]
        : []),
      ...roles
        .filter((role) => !role.everyone)
        .filter((role) => list === "alumni" || role.system_key !== "ALUMNI")
        .map((role) => ({
          value: role.id,
          label: role.name,
          color: role.color,
        })),
    ],
    [roles, canGiveRole, list],
  );
  // Where alumni are now and what they studied (#8922), from what they typed.
  const alumniOptions = useMemo(
    () => ({
      city: factOptions(alumni.map((m) => m.current_city)),
      company: factOptions(alumni.map((m) => m.current_company)),
      major: factOptions(alumni.map((m) => m.major)),
    }),
    [alumni],
  );
  // A pick whose option has gone reads as off.
  const offered = (
    options: readonly { value: string }[],
    value: string | null,
  ) => (options.some((o) => o.value === value) ? value : null);
  const onAlumni = list === "alumni";
  // A range is one pick: a list without one of its ends leaves it off whole,
  // rather than reading "2019 to 2021" as everyone since 2019.
  const yearsOffered = [picks.yearFrom, picks.yearTo].every(
    (year) => year === null || offered(yearOptions, year) !== null,
  );
  const years: FilterRange = yearsOffered
    ? { from: picks.yearFrom, to: picks.yearTo }
    : { from: null, to: null };
  const live = {
    roleId: offered(roleOptions, picks.roleId),
    city: onAlumni ? offered(alumniOptions.city, picks.city) : null,
    company: onAlumni ? offered(alumniOptions.company, picks.company) : null,
    major: onAlumni ? offered(alumniOptions.major, picks.major) : null,
    classId: classNameOf(picks.classId) ? picks.classId : null,
    status: picks.status,
    phoneReach: seesPhoneReach ? picks.phoneReach : null,
  };
  const set = (patch: Partial<typeof NO_FILTER>) =>
    setPicks((current) => ({ ...current, ...patch }));
  const filterRows = directoryFilterRows({
    role: {
      options: roleOptions,
      value: live.roleId,
      onChange: (roleId) => set({ roleId }),
    },
    year: {
      label: onAlumni ? DIRECTORY_WORDS.classYear : DIRECTORY_WORDS.graduating,
      options: yearOptions,
      value: years,
      chip: onAlumni
        ? DIRECTORY_WORDS.classOf
        : DIRECTORY_WORDS.graduatingYears,
      // Both ends, from what the row shows: an end left off can't come back.
      onChange: (patch) => {
        const next = { ...years, ...patch };
        set({ yearFrom: next.from, yearTo: next.to });
      },
    },
    alumni: onAlumni
      ? {
          city: {
            options: alumniOptions.city,
            value: live.city,
            onChange: (city) => set({ city }),
          },
          company: {
            options: alumniOptions.company,
            value: live.company,
            onChange: (company) => set({ company }),
          },
          major: {
            options: alumniOptions.major,
            value: live.major,
            onChange: (major) => set({ major }),
          },
        }
      : null,
    pledgeClass: {
      label: classWord,
      options: keepsClasses
        ? classes.map((entry) => ({ value: entry.id, label: entry.name }))
        : [],
      value: live.classId,
      onChange: (classId) => set({ classId }),
    },
    status: {
      value: live.status,
      onChange: (status) => set({ status: status as DirectoryStatus | null }),
    },
    phoneReach: seesPhoneReach
      ? {
          label: PHONE_REACH_LABEL,
          options: PHONE_REACH_FILTER_OPTIONS,
          value: live.phoneReach,
          onChange: (value) =>
            set({ phoneReach: value as PhoneReachFilter | null }),
        }
      : null,
    period: metric
      ? {
          options: standings.windowOptions,
          value: standings.window,
          onChange: setWindow,
        }
      : null,
  });
  const filters: FilterRow[] = list === "invited" ? [] : filterRows;
  const filterCount = filtersOn(filters).length;

  // Plain computations: a list of a chapter's size (about 50 actives, a few
  // hundred alumni) filters and sorts in well under a frame, and the React
  // compiler memoises what it can.
  const filtered = filterDirectoryMembers(
    listed,
    {
      roleId: live.roleId,
      graduationYears: {
        from: years.from === null ? null : Number(years.from),
        to: years.to === null ? null : Number(years.to),
      },
      city: live.city,
      company: live.company,
      major: live.major,
      pledgeClassId: live.classId,
      status: live.status,
      phoneReach: live.phoneReach,
    },
    {
      chapterRoles: roles,
      reachOf: (userId) => reach?.byUserId.get(userId),
    },
  );

  // A to Z by last name (Paul, 2026-12-17), then the name shown.
  const byName: (a: MemberProfile, b: MemberProfile) => number =
    compareByLastName;

  // The flat list: by name, or by a standing (placed first, then by name).
  const flat = [...filtered].sort(
    metric
      ? (a, b) => {
          const totalA = standings.totalOf(a.user_id);
          const totalB = standings.totalOf(b.user_id);
          const placedA = totalA > 0;
          if (placedA !== totalB > 0) return placedA ? -1 : 1;
          return totalB - totalA || byName(a, b);
        }
      : byName,
  );

  const grouped: OfficeSection<MemberProfile>[] =
    sort === "office" && isCurrentList(list)
      ? groupByOffice({
          members: filtered,
          roles,
          tiers: tiersRead.data ?? [],
          positions,
        })
      : [];
  // Under a filter an office whose holder is filtered out isn't empty, so
  // it is left out rather than read "Nobody yet".
  const offices =
    filterCount > 0
      ? grouped
          .map((section) => ({
            ...section,
            rows: section.rows.filter((row) => row.holders.length > 0),
          }))
          .filter((section) => section.rows.length > 0)
      : grouped;
  const classSections: ClassSection<MemberProfile>[] =
    isCurrentList(list) && sort === DIRECTORY_ORDER_SORT
      ? groupByPledgeClass({
          members: filtered,
          classes,
          noneTitle: DIRECTORY_WORDS.noPledgeClass(classWord),
        })
      : list === "alumni" && sort === "year"
        ? groupByClassYear(filtered)
        : [];

  // A typed search looks through everyone at once, whichever list is open
  // (R15Directory): those who aren't alumni, then alumni, with the typed
  // words to light.
  const searched = searchRead.data ?? [];
  const found = {
    actives: searched.filter((m) => m.is_alumni !== true).sort(byName),
    alumni: searched.filter((m) => m.is_alumni === true).sort(byName),
  };

  // Officers lead the plain list, by rank, and everyone else follows. A
  // sort, a filter or a search asked for another order, so nobody leads it.
  // An office may be all someone holds (a founder's, or an invite straight
  // into one), so they are found among everyone, not among the Actives.
  const officers =
    lineReady &&
    (list === "actives" || list === "all") &&
    sort === DIRECTORY_DEFAULT_LIST_SORT &&
    filterCount === 0 &&
    typed.length === 0
      ? officersOf({ members: current, roles: rankableRoles, positions })
      : [];
  const led = flat.filter((member) => !officers.includes(member));
  const leads = officers.length > 0 && led.length > 0;

  const searching =
    typed.length > 0 && (deferred !== typed || searchRead.isPending);
  // Copy emails copies exactly who the page shows: the filtered list, or
  // what the search found (#8922).
  const emails = memberEmailsToCopy(
    typed.length > 0 ? [...found.actives, ...found.alumni] : flat,
  );

  // The rank rules the API holds giving to (#4071, #5903), from the one copy
  // `role-tiers` reads for today's role editor: a control that would always
  // be refused isn't offered. The API stays the authority.
  const tieredRoles = useMemo(
    () => normalizeTieredRoles(rolesRead.data),
    [rolesRead.data],
  );
  const tierRows = useMemo(
    () => normalizeTiers(tiersRead.data),
    [tiersRead.data],
  );
  const myRoleIds = useMemo(() => {
    if (!viewerId || !membersRead.data) return null;
    const me = membersRead.data.find((m) => m.user_id === viewerId);
    return me ? [...(me.role_ids ?? [])] : null;
  }, [membersRead.data, viewerId]);
  const rankReach = useMemo(
    () =>
      callerReach(
        myRoleIds,
        permissions ?? null,
        tieredRoles,
        tierRows,
        viewerId,
      ),
    [myRoleIds, permissions, tieredRoles, tierRows, viewerId],
  );

  // The roles an officer may give: never a locked one (the President's
  // wildcard moves only through Transfer presidency), never the Everyone
  // role, never one carrying a permission the viewer lacks (#5730), as
  // today's bulk assign offers them, and never one ranked out of their reach.
  // An officer outside the tiers reaches no other member, so gives nothing.
  const givableRoles: ChapterRole[] = useMemo(() => {
    if (!canGiveRole) return [];
    if (
      rankReach.known &&
      !rankReach.wildcard &&
      !Number.isFinite(rankReach.rank)
    ) {
      return [];
    }
    const caller = permissions && {
      wildcard: permissions.includes("*"),
      held: new Set(permissions),
    };
    const tieredById = new Map(tieredRoles.map((role) => [role.id, role]));
    return roles.filter((role) => {
      if (role.everyone || role.locked) return false;
      if (
        caller &&
        permissionsNotGivable(caller, role.permissions, roles).length > 0
      ) {
        return false;
      }
      const tiered = tieredById.get(role.id);
      return (
        !rankReach.known || !tiered || assignsRole(rankReach, tiered, tierRows)
      );
    });
  }, [roles, permissions, canGiveRole, rankReach, tieredRoles, tierRows]);

  /** The roles the viewer may give this one member: on a member ranked above them, only roles below their own (#5903). */
  const givableRolesFor = (member: {
    userId: string;
    roleIds: readonly string[];
  }): ChapterRole[] => {
    if (!rankReach.known) return givableRoles;
    const standing = memberStanding(rankReach, member, tieredRoles, tierRows);
    const tieredById = new Map(tieredRoles.map((role) => [role.id, role]));
    return givableRoles.filter((role) => {
      const tiered = tieredById.get(role.id);
      return !tiered || assignsRole(rankReach, tiered, tierRows, standing);
    });
  };

  /**
   * The roles the viewer may take from this member (#7898 row 1): the ones
   * they could give by rank, but not the permission check, which the API
   * applies only to giving (`member.service.ts`), never to taking away.
   * Never a locked role or the Everyone role.
   */
  const takeableRolesFor = (member: {
    userId: string;
    roleIds: readonly string[];
  }): ChapterRole[] => {
    if (!canGiveRole) return [];
    if (!rankReach.known) {
      return roles.filter((role) => !role.everyone && !role.locked);
    }
    if (!rankReach.wildcard && !Number.isFinite(rankReach.rank)) return [];
    const standing = memberStanding(rankReach, member, tieredRoles, tierRows);
    const tieredById = new Map(tieredRoles.map((role) => [role.id, role]));
    return roles.filter((role) => {
      if (role.everyone || role.locked) return false;
      const tiered = tieredById.get(role.id);
      return !tiered || assignsRole(rankReach, tiered, tierRows, standing);
    });
  };

  // A drop lands at an index among the rows the list shows, but a class's
  // place counts everyone in it who isn't an alumnus: Actives leaves out the
  // class's new members and Lavaliers. So the drop goes just before the row
  // it landed on, or just after the list's last row of that class.
  const placeAmongCurrent = (
    classId: string,
    movedId: string,
    index: number,
  ): number => {
    const compare = fraternalOrderComparator(classes);
    const inClass = (members: readonly MemberProfile[]) =>
      members
        .filter((m) => m.pledge_class_id === classId && m.user_id !== movedId)
        .sort(compare);
    const everyone = inClass(current);
    const shown = inClass(listed);
    if (shown.length === everyone.length) return index;
    const before = shown[index];
    if (before) return everyone.indexOf(before);
    const last = shown[shown.length - 1];
    return last ? everyone.indexOf(last) + 1 : everyone.length;
  };

  const invited = invitedRead.data;
  const leadsWithAsks =
    council && canInvite && list === "actives" && typed.length === 0;
  const labels = {
    actives: (!council && activeRole?.name.trim()) || DIRECTORY_WORDS.members,
    newMembers: newRole?.name.trim() || DIRECTORY_WORDS.newMembers,
  };
  return {
    // The tiers say who leads the list, so it waits for them too, as it does
    // for who asked to join: found after it drew, either would push every row
    // down.
    status:
      membersRead.data &&
      rolesKnown &&
      !onFirstTry(tiersRead) &&
      !(leadsWithAsks && onFirstTry(asksRead))
        ? ("ready" as const)
        : membersRead.isError
          ? ("error" as const)
          : ("loading" as const),
    /** The list's reads are out for the first time (`onFirstTry`). */
    coming: onFirstTry(membersRead) || onFirstTry(rolesRead),
    error: membersRead.error,
    retry: () => void membersRead.refetch(),
    /** The list shown: the one asked for, or Actives for Invited without members:invite. */
    list,
    /** The member list's read, for a check that an addressed member is gone. */
    read: membersRead,
    chapterName: chapter.data?.name ?? null,
    classWord,
    /** The chapter's word for its order: the order view's name (#6529). */
    orderWord,
    classNameOf,
    viewerId,
    /**
     * Whether the lists are told apart by base role: Actives, New members
     * and All. `false` for a council or a chapter without an Actives role.
     */
    split,
    /**
     * The lists' names: Actives under the chapter's name for its Actives
     * role ("Brothers"), New members under its New Member role's.
     */
    labels,
    counts: {
      actives: actives.length,
      newMembers: newMembers.length,
      alumni: alumni.length,
      all: current.length,
      invited: invited?.waiting.length ?? 0,
    },
    can: {
      invite: canInvite,
      giveRole: canGiveRole,
      order: canOrder,
      seesPhoneReach,
      // Not over a failed read, which would call everyone's email missing.
      copyEmails:
        canCopyEmails &&
        !(membersRead.isError && !membersRead.data) &&
        !(typed.length > 0 && searchRead.isError && !searchRead.data),
    },
    /** A council: one list of members, no Alumni (#5933). */
    council,
    /**
     * How many asked to join the council, over its members, for someone who
     * can answer them; `null` where the list has no asks over it.
     */
    asked: leadsWithAsks ? (asksRead.data?.length ?? 0) : null,
    modules: { points: input.pointsOn, service: input.serviceOn },
    /** A member's place in the chapter's fraternal order (1 = oldest active), or `null`. */
    placeOf: (userId: string): number | null => places.get(userId) ?? null,
    /**
     * The order view's drag (#6529, decision 4): for a holder of
     * `members:order`, on the Actives list sorted in fraternal order with no
     * filter or search on (a filtered list hides the neighbours a place is
     * counted among). `drop` saves at once and resolves to its Undo, or to
     * `null` when the drop changed nothing; a refusal rolls the view back.
     */
    order: {
      can: canOrder,
      draggable:
        canOrder &&
        keepsClasses &&
        isCurrentList(list) &&
        sort === DIRECTORY_ORDER_SORT &&
        filterCount === 0 &&
        typed.length === 0,
      saving: setOrder.isPending,
      error: setOrder.error,
      drop: async (
        userId: string,
        toClassId: string,
        toIndex: number,
      ): Promise<(() => Promise<void>) | null> => {
        const planned = fraternalDrop({
          members: all,
          classes,
          userId,
          toClassId,
          toIndex: placeAmongCurrent(toClassId, userId, toIndex),
        });
        if (!planned) return null;
        await setOrder.mutateAsync({
          classes: planned.next,
          places: planned.places,
        });
        const drop = ++lastDrop.current;
        return async () => {
          if (drop !== lastDrop.current) {
            throw new Error("A later move can't be undone from here");
          }
          lastDrop.current++;
          if (planned.unclass) {
            // The member had no class: take them back out of it.
            await assignClasses.mutateAsync([
              { ...planned.unclass, pledge_class_id: null },
            ]);
            return;
          }
          const places = new Map(
            planned.before.flatMap((entry) =>
              entry.member_ids.map(
                (id, index) =>
                  [
                    id,
                    {
                      pledge_class_id: entry.id,
                      fraternal_position: index + 1,
                    },
                  ] as const,
              ),
            ),
          );
          await setOrder.mutateAsync({ classes: planned.before, places });
        };
      },
    },
    /** A member's phone reach, for an officer who sees the chapter's. */
    reachOf: (userId: string) =>
      seesPhoneReach ? reach?.byUserId.get(userId) : undefined,
    /** A member's title, their highest-ranked office (`officeTitle`), once the roles and tiers are read. */
    titleOf: (roleIds: readonly string[]): string | null =>
      lineReady ? officeTitle(rankableRoles, roleIds, positions) : null,
    /** The roles a member holds, highest first, the Everyone role left out. */
    heldRolesOf: (roleIds: readonly string[]): ChapterRole[] =>
      heldRoles(rankableRoles, [...roleIds]).sort((a, b) =>
        compareRolesByRank(a, b, positions),
      ),
    /** A member of the list as a row draws them, by `users.id`; `null` when the list doesn't hold them. */
    rowFor: (userId: string): DirectoryRow | null => {
      const member = all.find((m) => m.user_id === userId);
      return member ? rowOf(member) : null;
    },
    roles,
    /**
     * Whether what is for everyone in `area` includes someone holding these
     * roles (`leftOutOf`, #8816). `false` until the roles are read, so what a
     * role leaves them out of never shows and then goes.
     */
    includes: (area: RoleArea, roleIds: readonly string[]): boolean =>
      rolesRead.data !== undefined && leftOutOf(roles, area, roleIds) === null,
    givableRoles,
    givableRolesFor,
    takeableRolesFor,
    sort,
    sortOptions,
    /** The chapter's word for points (#7551). */
    pointWords,
    standing: metric
      ? {
          isLoading: standings.isLoading,
          isError: standings.isError,
          retry: standings.refetch,
        }
      : null,
    filters,
    filterCount,
    clearFilters: () => setPicks(NO_FILTER),
    /** Narrows the list to one role's holders: an office row with several. */
    showRole: (roleId: string) => setPicks({ ...NO_FILTER, roleId }),
    /** How many the list holds under the filters, of how many it holds. */
    shown: filtered.length,
    total: listed.length,
    /** The addresses of everyone shown, for Copy emails; `coming` while they load. */
    emails: { ...emails, coming: !membersRead.data || searching },
    rows: flat.map(rowOf),
    /**
     * The plain list as its officers, then its other members; `null` where
     * nobody leads it. `title` heads the members: the chapter's own word for
     * them on Actives, where All holds more than that word covers.
     */
    led: leads
      ? {
          title: list === "actives" ? labels.actives : DIRECTORY_WORDS.members,
          officers: officers.map(rowOf),
          members: led.map(rowOf),
        }
      : null,
    offices: offices.map((section) => ({
      ...section,
      rows: section.rows.map((row) => ({
        role: row.role,
        holders: row.holders.map(rowOf),
      })),
    })),
    classSections: classSections.map((section) => ({
      key: section.key,
      title: section.title,
      // The place in the whole chapter, not among the rows a filter left.
      rows: section.rows.map(({ member }) => {
        const rank = places.get(member.user_id) ?? null;
        return { ...rowOf(member), rank, tied: rank === null ? 0 : 1 };
      }),
    })),
    search: {
      query,
      setQuery,
      on: typed.length > 0,
      /** The typed words, lower-cased, to light in a name. */
      words: matchWords(typed),
      loading: searching,
      isError: searchRead.isError && searchRead.data === undefined,
      retry: () => void searchRead.refetch(),
      actives: found.actives.map(rowOf),
      alumni: found.alumni.map(rowOf),
    },
    invited: {
      status: invited
        ? ("ready" as const)
        : invitedRead.isError
          ? ("error" as const)
          : ("loading" as const),
      error: invitedRead.error,
      retry: () => void invitedRead.refetch(),
      waiting: invited?.waiting ?? [],
      recent: invited?.recent ?? [],
    },
  };
}

export type Directory = ReturnType<typeof useDirectory>;
export type DirectoryOfficeSection = Directory["offices"][number];
