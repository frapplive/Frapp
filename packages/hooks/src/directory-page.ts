/**
 * The new tree's Directory (#6454, 3D2 to 3D4; boards R8Dir, R8Office,
 * R8Member, R8Bulk, R8Exec, R8Phones, R15Directory): its words, its five
 * sorts, the groups "Sorted by office" and "Sorted by pledge class" draw, a
 * member's facts, and an Invited row's line. Web (`apps/web/frapp/directory`)
 * and the phone (`apps/mobile/frapp/directory`) both read them from here, so
 * the two apps say the same things in the same order.
 *
 * The filter itself, the sort comparator and a row's one line are
 * `./directory-list` (3D1); the filter's rows are `./directory-filter-rows`.
 */
import { formatPhone, formatWeekdayDay } from "@repo/formatting";
import {
  compareByLastName,
  compareRolesByRank,
  correctionDraft,
  correctionPatch,
  DEFAULT_POINT_WORDS,
  emailReach,
  HIDDEN_BY_APPLE,
  heldRoles,
  highestRankedRole,
  isBaseRole,
  isEveryoneRole,
  isOfficeRole,
  midSentence,
  NO_BASE_ROLE_LABEL,
  raised,
  type PointWords,
  type ProfileCorrectionPatch,
  type RankableRole,
  type TierPositions,
} from "@repo/validation";
import { grantedRoleNames } from "./invite-role-choices";
import {
  fraternalOrderComparator,
  fraternalRank,
  type FraternalRankMember,
} from "./fraternal-order";

/**
 * The Directory's lists (Paul, 2026-12-17): Actives (the chapter's
 * brothers or sisters, named by its Actives role), New members (their own
 * list, picked 12-17), Alumni, All (everyone who isn't an alumnus,
 * Lavaliers and accounts with no role included), and Invited for someone
 * who can invite. A chapter without an Actives role, and a council, keep
 * one list of everyone who isn't an alumnus under `actives`.
 */
export type DirectoryList = "actives" | "new" | "alumni" | "all" | "invited";

const DIRECTORY_LISTS: readonly DirectoryList[] = [
  "actives",
  "new",
  "alumni",
  "all",
  "invited",
];

/** The list an address asks for (web's `?tab=`, the phone's `?list=`), if any. */
export function directoryListAsked(
  asked: string | null | undefined,
): DirectoryList | undefined {
  return DIRECTORY_LISTS.find((list) => list === asked);
}

/** The lists of people who aren't alumni: each offers Actives' sorts. */
export function isCurrentList(list: DirectoryList): boolean {
  return list === "actives" || list === "new" || list === "all";
}

/**
 * The new tree's sorts (R8Dir, R8Phones' sheet): one picker that sorts and
 * groups. The values are today's `sort` address values where one exists (its short
 * `points` and `service` read through `offeredSort`'s aliases), so
 * a link from today's Directory keeps its order. Z to A and Fewest points are
 * left out on purpose.
 */
export type DirectorySort =
  "name:asc" | "office" | "order:asc" | "points:desc" | "service:desc" | "year";

export const DIRECTORY_DEFAULT_LIST_SORT: DirectorySort = "name:asc";

export type DirectorySortOption = {
  value: DirectorySort;
  /** The row in the picker: "Most points". */
  label: string;
  /** What says it is the sort, in web's pill and the phone's chip: "Sorted by most points". */
  says: string;
};

function sortOption(value: DirectorySort, label: string): DirectorySortOption {
  return { value, label, says: `Sorted by ${midSentence(label)}` };
}

/**
 * The sorts a list offers. Actives: Name, Office, the order view under the
 * chapter's word for its order while it keeps classes, then Most points and Most service
 * hours while their module is on. Alumni: Name and Class year (R8Phones'
 * alumni, grouped by the year they graduated). Invited has no sort.
 */
export function directorySorts(input: {
  list: DirectoryList;
  /**
   * The chapter's word for its order ("Fraternal order", "Bond number",
   * `vocab("order")`), naming the order view (#6529, decision 3), or `null`
   * when it keeps no classes.
   */
  classWord: string | null;
  points: boolean;
  service: boolean;
  /** The chapter's word for points (#7551): "Most merits". */
  words?: PointWords;
}): DirectorySortOption[] {
  if (input.list === "invited") return [];
  if (input.list === "new") {
    // New members hold no office yet, and points start once they're in.
    return [
      sortOption("name:asc", "Name"),
      ...(input.classWord ? [sortOption("order:asc", input.classWord)] : []),
    ];
  }
  if (input.list === "alumni") {
    return [
      sortOption("name:asc", "Name"),
      sortOption("year", DIRECTORY_WORDS.classYear),
    ];
  }
  return [
    sortOption("name:asc", "Name"),
    sortOption("office", "Office"),
    ...(input.classWord ? [sortOption("order:asc", input.classWord)] : []),
    ...(input.points
      ? [
          sortOption(
            "points:desc",
            `Most ${(input.words ?? DEFAULT_POINT_WORDS).points}`,
          ),
        ]
      : []),
    ...(input.service
      ? [sortOption("service:desc", "Most service hours")]
      : []),
  ];
}

/**
 * Today's short `sort` address values, which the app's own links still write
 * (`POINTS_STANDINGS_HREF` is `/members?sort=points`), read as the sorts they
 * name, as today's Directory reads them (`SORT_FROM_PARAM`).
 */
const SORT_ALIASES: Readonly<Record<string, string>> = {
  points: "points:desc",
  service: "service:desc",
};

/** `value` when the list offers it, else the list's default (name). */
export function offeredSort(
  value: string | null | undefined,
  options: readonly DirectorySortOption[],
): DirectorySort {
  const asked = value ? (SORT_ALIASES[value] ?? value) : value;
  return (
    options.find((option) => option.value === asked)?.value ??
    DIRECTORY_DEFAULT_LIST_SORT
  );
}

/** The sort as the address writes it: today's short value where it has one. */
export function sortAddressValue(sort: string): string {
  return (
    Object.entries(SORT_ALIASES).find(([, full]) => full === sort)?.[0] ?? sort
  );
}

/**
 * An officer's Edit name and year, checked by the one copy of the rules
 * (`@repo/validation` `correctionPatch`, which today's editor uses too): the
 * field that can't be sent with its words, or the body holding only what
 * changed (empty when nothing did).
 */
export function memberCorrection(
  saved: { name: string; year: number | null },
  draft: { name: string; year: string },
): {
  nameError: string | null;
  yearError: string | null;
  patch: ProfileCorrectionPatch | null;
} {
  const result = correctionPatch(
    correctionDraft({ displayName: saved.name, graduationYear: saved.year }),
    { name: draft.name, graduationYear: draft.year },
  );
  if (result.ok)
    return { nameError: null, yearError: null, patch: result.patch };
  return {
    nameError: result.field === "name" ? result.message : null,
    yearError: result.field === "graduationYear" ? result.message : null,
    patch: null,
  };
}

/** The standing a sort ranks by, or `null` for one that doesn't. */
export function sortStanding(sort: DirectorySort): "points" | "service" | null {
  if (sort === "points:desc") return "points";
  if (sort === "service:desc") return "service";
  return null;
}

/** The fields of a `GET /v1/members` row the groups read. */
export type DirectoryGroupMember = FraternalRankMember & {
  user_id: string;
  role_ids?: readonly string[] | null;
  graduation_year?: number | null;
};

/** A role as the office groups read it. */
export type OfficeRole = RankableRole & {
  is_system?: boolean;
};

export type OfficeRow<M> = {
  role: OfficeRole;
  /** Who holds it, by name. Empty: "Vacant". */
  holders: M[];
};

export type OfficeSection<M> = {
  /** The tier's id, or `"other"` for the roles in no tier. */
  key: string;
  title: string;
  rows: OfficeRow<M>[];
  /** The first section shows in full; the rest are cut to {@link OFFICE_PREVIEW_COUNT}. */
  cut: boolean;
};

/** How many rows a cut office section shows before "Show all N" (R8Office). */
export const OFFICE_PREVIEW_COUNT = 4;

/**
 * "Sorted by office" (R8Office): who holds what, by tier. Each tier is a
 * section in the tier's order, its roles in rank order (`compareRolesByRank`,
 * the order the Roles page lists them), each with the members holding it. The
 * roles in no tier follow as one last section. The top tier shows in full and
 * the rest are cut, because with 47 roles in use the list is long.
 *
 * Left out: the Everyone role every member holds and the three base roles
 * (New Member, Actives, Alumni), which half the chapter holds and say nothing
 * about an office. A tier with no roles left is dropped.
 */
export function groupByOffice<M extends DirectoryGroupMember>(input: {
  members: readonly M[];
  roles: readonly OfficeRole[];
  tiers: readonly { id: string; name: string; position: number }[];
  positions: TierPositions;
  /** The heading for the roles in no tier. */
  otherTitle?: string;
}): OfficeSection<M>[] {
  const { members, roles, tiers, positions } = input;
  const offices = roles
    .filter((role) => !isEveryoneRole(role) && !isBaseRole(role))
    .sort((a, b) => compareRolesByRank(a, b, positions));
  const holdersOf = new Map<string, M[]>();
  for (const member of members) {
    for (const role of heldRoles(offices, [...(member.role_ids ?? [])])) {
      const list = holdersOf.get(role.id) ?? [];
      list.push(member);
      holdersOf.set(role.id, list);
    }
  }
  // A to Z by last name (Paul, 2026-12-17), as the whole Directory sorts.
  const byName: (a: M, b: M) => number = compareByLastName;
  const rowOf = (role: OfficeRole): OfficeRow<M> => ({
    role,
    holders: [...(holdersOf.get(role.id) ?? [])].sort(byName),
  });
  const known = new Set(tiers.map((tier) => tier.id));
  const sections: OfficeSection<M>[] = [...tiers]
    .sort((a, b) => a.position - b.position)
    .map((tier) => ({
      key: tier.id,
      title: tier.name,
      rows: offices.filter((role) => role.tier_id === tier.id).map(rowOf),
      cut: true,
    }));
  const other = offices
    .filter((role) => !role.tier_id || !known.has(role.tier_id))
    .map(rowOf);
  sections.push({
    key: "other",
    title: input.otherTitle ?? DIRECTORY_WORDS.otherRoles,
    rows: other,
    cut: true,
  });
  const kept = sections.filter((section) => section.rows.length > 0);
  if (kept[0]) kept[0] = { ...kept[0], cut: false };
  return kept;
}

/**
 * The chapter's officers, who lead its list: everyone whose office is in the
 * highest tier anyone holds, and whoever holds the President's wildcard role
 * wherever it sits. By rank, then A to Z by last name. A chapter with no
 * tiers has the President alone, and one where nobody holds an office has
 * none.
 */
export function officersOf<M extends DirectoryGroupMember>(input: {
  members: readonly M[];
  roles: readonly OfficeRole[];
  positions: TierPositions;
}): M[] {
  const { members, roles, positions } = input;
  const offices = roles.filter(
    (role) => !isBaseRole(role) && isOfficeRole(role, positions),
  );
  const held = members.flatMap((member) => {
    const office = highestRankedRole(
      heldRoles(offices, member.role_ids ?? []),
      positions,
    );
    return office ? [{ member, office }] : [];
  });
  const presides = (office: OfficeRole) =>
    office.permissions?.includes("*") ?? false;
  const tierOf = (office: OfficeRole) =>
    positions.get(office.tier_id ?? "") ?? Infinity;
  const top = Math.min(
    ...held.map(({ office }) => (presides(office) ? Infinity : tierOf(office))),
  );
  return held
    .filter(({ office }) => presides(office) || tierOf(office) === top)
    .sort(
      (a, b) =>
        compareRolesByRank(a.office, b.office, positions) ||
        compareByLastName(a.member, b.member),
    )
    .map(({ member }) => member);
}

export type ClassSection<M> = {
  /** The class's id, or `"none"` for members with no class. */
  key: string;
  title: string;
  rows: { member: M; rank: number | null }[];
};

/**
 * "Sorted by pledge class": a section per class, oldest first, each in
 * fraternal order, every row carrying its place in the whole chapter
 * (`fraternalRank`, #6529). Members with no class, or whose class the list no
 * longer holds, follow as one last section with no place. Empty classes are
 * left out.
 */
export function groupByPledgeClass<M extends DirectoryGroupMember>(input: {
  members: readonly M[];
  classes: readonly { id: string; name: string }[];
  /** The heading for members with no class: "No pledge class". */
  noneTitle: string;
}): ClassSection<M>[] {
  const { members, classes } = input;
  const ranks = fraternalRank(members, classes);
  const compare = fraternalOrderComparator(classes);
  const known = new Set(classes.map((entry) => entry.id));
  const rowsOf = (list: M[]) =>
    [...list].sort(compare).map((member) => ({
      member,
      rank: ranks.get(member.user_id) ?? null,
    }));
  const sections: ClassSection<M>[] = classes.map((entry) => ({
    key: entry.id,
    title: entry.name,
    rows: rowsOf(members.filter((m) => m.pledge_class_id === entry.id)),
  }));
  sections.push({
    key: "none",
    title: input.noneTitle,
    rows: rowsOf(
      members.filter(
        (m) => !m.pledge_class_id || !known.has(m.pledge_class_id),
      ),
    ),
  });
  return sections.filter((section) => section.rows.length > 0);
}

/**
 * Alumni "Sorted by class year" (R8Phones): a section per graduating year,
 * newest first ("Class of 2026"), by name inside, then the alumni with no
 * year.
 */
export function groupByClassYear<M extends DirectoryGroupMember>(
  members: readonly M[],
): ClassSection<M>[] {
  // A to Z by last name (Paul, 2026-12-17), as the whole Directory sorts.
  const byName: (a: M, b: M) => number = compareByLastName;
  const years = [
    ...new Set(
      members
        .map((m) => m.graduation_year)
        .filter((year): year is number => typeof year === "number"),
    ),
  ].sort((a, b) => b - a);
  const sections: ClassSection<M>[] = years.map((year) => ({
    key: String(year),
    title: DIRECTORY_WORDS.classOf(year),
    rows: members
      .filter((m) => m.graduation_year === year)
      .sort(byName)
      .map((member) => ({ member, rank: null })),
  }));
  const none = members
    .filter((m) => typeof m.graduation_year !== "number")
    .sort(byName);
  if (none.length > 0) {
    sections.push({
      key: "none",
      title: DIRECTORY_WORDS.noClassYear,
      rows: none.map((member) => ({ member, rank: null })),
    });
  }
  return sections;
}

/** An alumnus's row line (R8Phones, R15Directory): "Class of 2024 · Denver". */
export function alumnusRowLine(member: {
  graduation_year?: number | null;
  current_city?: string | null;
  current_company?: string | null;
}): string | null {
  const parts = [
    typeof member.graduation_year === "number"
      ? DIRECTORY_WORDS.classOf(member.graduation_year)
      : null,
    member.current_city?.trim() || null,
    member.current_company?.trim() || null,
  ].filter((part): part is string => !!part);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** One fact on a member's page: a label and its value, in the page's order. */
export type MemberFact = {
  key:
    | "company"
    | "city"
    | "class"
    | "order"
    | "year"
    | "major"
    | "pronouns"
    | "birthday"
    | "phone"
    | "email"
    /** An address Apple made up: said, never copied or written to. */
    | "emailHidden"
    | "joined"
    | "invitedBy"
    | "since";
  label: string;
  value: string;
  /** The raw value to copy, call or text, where it differs from what shows. */
  raw?: string;
};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * A member's facts as plain lines (R8Member, R15Directory's alumnus): an
 * alumnus leads with where they are now, because that is what people look
 * an alumnus up for; then how to reach them, which is what most cards are
 * opened for. A fact the member hasn't given is left out, never drawn
 * as "Not set" (an officer's "Set" rows are the page's own, R8Exec).
 */
export function memberFacts(input: {
  member: {
    is_alumni?: boolean | null;
    current_company?: string | null;
    current_city?: string | null;
    graduation_year?: number | null;
    major?: string | null;
    pronouns?: string | null;
    birthday_month?: number | null;
    birthday_day?: number | null;
    phone?: string | null;
    /** The one they prefer. */
    email?: string | null;
    other_emails?: readonly string[];
    /**
     * When their membership was made in Frapp: "Member since March 2024",
     * as today's profile labels it. Not when they joined the chapter
     * (`spec/behavior/members.md` § Directory), which for a chapter that
     * moved to Frapp is later.
     */
    created_at?: string | null;
  };
  /** The member's class's name, or `null`. */
  className: string | null;
  /**
   * The chapter's word for its order ("Bond number"), labelling the place as
   * its own short fact (#7898 row 14), or `null` to leave it out.
   */
  orderWord?: string | null;
  /**
   * The member's place in the chapter's fraternal order (#6529), 1 to N
   * across actives, or `null`. Never the order number an officer once typed.
   */
  place?: number | null;
  /** The chapter's word for a pledge class. */
  classWord: string;
}): MemberFact[] {
  const { member, className, classWord } = input;
  const facts: MemberFact[] = [];
  const push = (
    key: MemberFact["key"],
    label: string,
    value: string | null | undefined,
    raw?: string,
  ) => {
    const text = value?.trim();
    if (text)
      facts.push(
        raw ? { key, label, value: text, raw } : { key, label, value: text },
      );
  };
  if (member.is_alumni) {
    push("company", DIRECTORY_WORDS.worksAt, member.current_company);
    push("city", DIRECTORY_WORDS.livesIn, member.current_city);
  }
  if (member.phone?.trim()) {
    push(
      "phone",
      DIRECTORY_WORDS.phone,
      formatPhone(member.phone),
      member.phone.trim(),
    );
  }
  const reach = emailReach(member.email);
  if (reach === "ok") push("email", DIRECTORY_WORDS.email, member.email);
  else if (reach === "hidden") {
    push("emailHidden", DIRECTORY_WORDS.email, DIRECTORY_WORDS.hiddenByApple);
  }
  // The others they share, after the preferred one (#8944).
  for (const other of member.other_emails ?? []) {
    push("email", DIRECTORY_WORDS.otherEmail, other);
  }
  const month = member.birthday_month;
  const day = member.birthday_day;
  push(
    "birthday",
    DIRECTORY_WORDS.birthday,
    typeof month === "number" &&
      month >= 1 &&
      month <= 12 &&
      typeof day === "number"
      ? `${MONTHS[month - 1]} ${day}`
      : null,
  );
  push("major", DIRECTORY_WORDS.major, member.major);
  push("pronouns", DIRECTORY_WORDS.pronouns, member.pronouns);
  push("class", classWord, className);
  // The place as its own short fact, never "Alpha, number 12" (#7898 row 14).
  if (typeof input.place === "number" && input.orderWord) {
    push("order", input.orderWord, String(input.place));
  }
  push(
    "year",
    DIRECTORY_WORDS.graduating,
    typeof member.graduation_year === "number"
      ? String(member.graduation_year)
      : null,
  );
  push("since", DIRECTORY_WORDS.memberSince, monthAndYear(member.created_at));
  return facts;
}

/** "March 2024", or `null` for a missing or unreadable time. */
function monthAndYear(at: string | null | undefined): string | null {
  if (!at) return null;
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;
  return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** What the Directory's header holds (#7898 row 13), the same on web and phone. */
export type DirectoryHeaderItem = "invite" | "myLink" | "giveRoleToSeveral";

/** The one worded action a list's header leads with. */
export type DirectoryHeaderButton = "invite" | "copyEmails";

/**
 * One rule for the Directory's header on both apps: Invite is its one
 * action button on Actives (where people are invited to), for a viewer who
 * may invite; everywhere else it joins "...", after My link and Give a role
 * to several. On Alumni the button is Copy emails, for the exec board (#8922). A "..." that would hold one item is that item's icon button
 * instead (`lone`), and none is drawn when it holds nothing.
 */
export function directoryHeader(input: {
  list: DirectoryList;
  canInvite: boolean;
  canGiveRole: boolean;
  /** The exec board (`EXEC_PERMISSIONS`). */
  canCopyEmails: boolean;
  /** The viewer has a link of their own to share. */
  hasMyLink: boolean;
}): {
  button: DirectoryHeaderButton | null;
  more: DirectoryHeaderItem[];
  lone: DirectoryHeaderItem | null;
} {
  const button =
    input.canInvite && (input.list === "actives" || input.list === "all")
      ? "invite"
      : input.canCopyEmails && input.list === "alumni"
        ? "copyEmails"
        : null;
  const more: DirectoryHeaderItem[] = [
    ...(input.hasMyLink ? (["myLink"] as const) : []),
    ...(input.canGiveRole && input.list !== "invited"
      ? (["giveRoleToSeveral"] as const)
      : []),
    ...(input.canInvite && button !== "invite" ? (["invite"] as const) : []),
  ];
  return more.length === 1
    ? { button, more: [], lone: more[0]! }
    : { button, more, lone: null };
}

/** A Directory row's menu (#7898 row 7): right-click on web, long-press on the phone. */
export type DirectoryRowAction = "message" | "roles" | "block" | "unblock";

/**
 * Message (another real member), Roles (for a viewer who may set one of
 * theirs), then after a separator Block or Unblock (never yourself).
 */
export function directoryRowMenu(input: {
  self: boolean;
  canMessage: boolean;
  canSetRoles: boolean;
  blocked: boolean;
}): (DirectoryRowAction | "separator")[] {
  const first: DirectoryRowAction[] = [
    ...(input.canMessage && !input.self ? (["message"] as const) : []),
    ...(input.canSetRoles ? (["roles"] as const) : []),
  ];
  const last: DirectoryRowAction[] = input.self
    ? []
    : [input.blocked ? "unblock" : "block"];
  return [
    ...first,
    ...(first.length > 0 && last.length > 0 ? (["separator"] as const) : []),
    ...last,
  ];
}

/** A member's phone number as a `tel:` or `sms:` address keeps it: digits and a leading +. */
export function dialable(phone: string): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/[^\d]/g, "");
  return trimmed.startsWith("+") ? `+${digits}` : digits;
}

function dayWords(at: string | null | undefined, now: Date): string | null {
  if (!at) return null;
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return null;
  if (date.toDateString() === now.toDateString()) return "today";
  return formatWeekdayDay(date, now);
}

/** The fields of an Invited row its line reads (`InvitedRowDto`). */
export type InvitedLineRow = {
  role: string;
  /** The other roles it gives (#8315), named after `role` on the line. */
  extraRoles?: readonly string[];
  email: string | null;
  reusable: boolean;
  status: "pending" | "joined" | "expired";
  created_at: string;
  expires_at: string;
  invited_by_id: string;
  invited_by_name: string;
  joined_name: string | null;
  joined_at: string | null;
  use_count: number;
};

/** An Invited row's title: the address, who joined, or "A link". */
export function invitedRowTitle(row: InvitedLineRow): string {
  if (row.status === "joined" && row.joined_name?.trim()) {
    return row.joined_name.trim();
  }
  if (row.reusable) return DIRECTORY_WORDS.aLink;
  return row.email?.trim() || DIRECTORY_WORDS.anInvite;
}

/**
 * An Invited row's one line (R15Directory): the role it grants, then what
 * happened and when, and who sent it ("you" for the viewer).
 * - Waiting: "As New Member · Sent today by you", or "As New Member, Social
 *   Chair · …" when it gives other roles too; a link says how many used
 *   it ("Used 2 times") once someone has, else who made it.
 * - Joined: "Joined Saturday, November 28 · Invited by Cole Hartman".
 * - Ran out: "As New Member · Ran out Sunday, November 22".
 */
export function invitedRowLine(
  row: InvitedLineRow,
  viewerId: string | null,
  now: Date = new Date(),
): string {
  const by =
    viewerId && row.invited_by_id === viewerId
      ? "you"
      : row.invited_by_name.trim() || null;
  const role = `As ${grantedRoleNames(row.role, row.extraRoles ?? []).join(", ")}`;
  if (row.status === "joined") {
    const when = dayWords(row.joined_at, now);
    return [
      when ? `Joined ${when}` : "Joined",
      by ? (by === "you" ? "Invited by you" : `Invited by ${by}`) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (row.status === "expired") {
    const when = dayWords(row.expires_at, now);
    return [role, when ? `Ran out ${when}` : "Ran out"].join(" · ");
  }
  if (row.reusable) {
    if (row.use_count > 0) {
      return `${role} · ${DIRECTORY_WORDS.usedTimes(row.use_count)}`;
    }
    const made = dayWords(row.created_at, now);
    return [
      role,
      [made ? `Made ${made}` : "Made", by ? `by ${by}` : null]
        .filter(Boolean)
        .join(" "),
    ].join(" · ");
  }
  const sent = dayWords(row.created_at, now);
  return [
    role,
    [sent ? `Sent ${sent}` : "Sent", by ? `by ${by}` : null]
      .filter(Boolean)
      .join(" "),
  ].join(" · ");
}

/** The symbol an Invited row wears (R15Directory): waiting, joined or ran out. */
export function invitedRowStatus(
  row: Pick<InvitedLineRow, "status">,
): "waiting" | "done" | "excused" {
  if (row.status === "joined") return "done";
  if (row.status === "expired") return "excused";
  return "waiting";
}

/** The word under an Invited row's symbol, on hover or press. */
export function invitedRowWord(row: Pick<InvitedLineRow, "status">): string {
  if (row.status === "joined") return DIRECTORY_WORDS.joined;
  if (row.status === "expired") return DIRECTORY_WORDS.ranOut;
  return DIRECTORY_WORDS.waiting;
}

/** One member's answer from `POST /v1/members/give-role`, as the bulk mode shows it. */
export type GiveRoleOutcome = "given" | "held" | "refused" | "failed";

/** A `POST /v1/members/give-role` result's outcome, as the bulk mode names it. */
export function giveRoleOutcome(result: {
  outcome: "given" | "already_held" | "refused" | "failed";
}): GiveRoleOutcome {
  return result.outcome === "already_held" ? "held" : result.outcome;
}

/** The words for each outcome (R8Bulk). */
export function giveRoleOutcomeWord(outcome: GiveRoleOutcome): string {
  switch (outcome) {
    case "given":
      return DIRECTORY_WORDS.given;
    case "held":
      return DIRECTORY_WORDS.alreadyHeld;
    case "refused":
      return DIRECTORY_WORDS.refused;
    default:
      return DIRECTORY_WORDS.failed;
  }
}

/**
 * The Directory's words, on both apps (R8Dir to R8Exec, R8Phones,
 * R15Directory). Today's shared copy (`DIRECTORY_COPY`,
 * `MEMBER_CONTACT_COPY`, `member-removal-copy`) is read beside these where
 * it already says the thing.
 */
export const DIRECTORY_WORDS = {
  title: "Directory",
  lists: "Lists",
  /**
   * The list a chapter's Actives role names ("Brothers"), and its name when
   * there is no such role, or for a council, which has no actives (#5933).
   */
  members: "Members",
  /** Who leads the list, over everyone else (`officersOf`). */
  officers: "Officers",
  newMembers: "New members",
  alumni: "Alumni",
  /** Everyone who isn't an alumnus (Paul, 2026-12-17). */
  all: "All",
  /**
   * What All holds, under it in the phone's list picker (#8315): "Brothers
   * and new members", so All never reads as the same list as Actives.
   */
  allHolds: (actives: string, newMembers: string) =>
    `${actives} and ${newMembers.toLowerCase()}`,
  invited: "Invited",
  /** What Invited holds, under it in the phone's list picker (#8315). */
  invitedHolds: "Waiting to join",
  /** "Search 18 brothers": a list's count and its name, lower-cased. */
  searchList: (count: number, label: string) =>
    `Search ${count} ${label.toLowerCase()}`,
  searchAlumni: (count: number) => `Search ${count} alumni`,
  searchPeople: (count: number) => `Search ${count} people`,
  /** The wide list's column headings (picked 12-17: columns on a wide screen). */
  columnName: "Name",
  columnOffice: "Office",
  /** All's second column, where a member with no office shows their base role. */
  columnRole: "Role",
  columnGraduates: "Graduates",
  columnGraduated: "Graduated",
  /** Alumni's own columns (#8922). */
  columnCity: "City",
  columnCompany: "Company",
  columnEmail: "Email",
  /** In place of an address Apple's Hide My Email made up. */
  hiddenByApple: HIDDEN_BY_APPLE,
  /** The officer's yellow mark on a member with no base role, said on hover. */
  needsBaseRole: "Needs a base role",
  searchInvited: "Search invites",
  sortBy: "Sort by",
  /** The X on the phone's sort chip (#8315): back to A to Z. */
  clearSort: (sort: string) => `Stop sorting by ${midSentence(sort)}`,
  loading: "Loading the directory",
  /** R15Directory: what a search that found nobody looked through. */
  nobodyNamed: (query: string) => `Nobody named ${query}`,
  inviteSomeone: "Invite someone",
  invite: "Invite",
  noMatch: "Nobody matches these filters.",
  shownOf: (shown: number, total: number) => `${shown} of ${total}`,
  clear: "Clear",
  otherRoles: "Other roles",
  nobodyYet: "Vacant",
  people: (count: number) => (count === 1 ? "1 person" : `${count} people`),
  showAll: (count: number) => `Show all ${count}`,
  noPledgeClass: (word: string) => `No ${word.toLowerCase()}`,
  /** A year, or a range of them as the filter's chip: "Class of 2018 to 2022". */
  classOf: (year: number | string) => `Class of ${year}`,
  classYear: "Class year",
  /** The other lists' chip: "Graduating 2027 to 2029". */
  graduatingYears: (years: string) => `Graduating ${years}`,
  noClassYear: "No class year",
  pending: "Not finished setting up",
  noBaseRoleYet: NO_BASE_ROLE_LABEL,
  waitingSection: "Waiting",
  recentSection: "In the last 14 days",
  aLink: "A link",
  anInvite: "An invite",
  usedTimes: (count: number) =>
    count === 1 ? "Used once" : `Used ${count} times`,
  waiting: "Waiting",
  joined: "Joined",
  ranOut: "Ran out",
  copyLink: "Copy the link",
  /** The phone's native share for an invite link (#7898 row 12). */
  share: "Share",
  linkCopied: "Link copied",
  copyLinkFailed: "Couldn't copy the link",
  sendAgain: "Send again",
  sentAgain: (email: string) => `Sent again to ${email}`,
  sendAgainFailed: "Couldn't send it again",
  takeBack: "Take it back",
  takeBackTitle: (what: string) => `Take back the invite to ${what}?`,
  takeBackLinkTitle: "Take back this link?",
  takeBackLine: "The link stops working at once.",
  takenBack: "Invite taken back",
  takeBackFailed: "Couldn't take the invite back",
  inviteActions: (what: string) => `Actions for ${what}`,
  cantLoad: "Couldn't load the directory",
  cantLoadInvited: "Couldn't load who was invited",
  // A member's page.
  memberLoading: "Loading the member",
  memberFailed: "This member didn't load",
  memberGone: "This member isn't in the chapter anymore.",
  message: "Message",
  /** A row's Message button, for a screen reader: "Message Eli Foster". */
  messageMember: (name: string) => `Message ${name}`,
  call: "Call",
  text: "Text",
  email: "Email",
  otherEmail: "Other email",
  worksAt: "Works at",
  livesIn: "Lives in",
  graduating: "Graduating",
  /** A member's class and year as the one line their card shows. */
  classAndYear: (className: string, year: string) =>
    `${className}, graduating ${year}`,
  major: "Major",
  birthday: "Birthday",
  phone: "Phone",
  phoneApp: "Phone app",
  pronouns: "Pronouns",
  memberSince: "Member since",
  invitedByLabel: "Invited by",
  chapterLink: "The chapter link",
  joinedLabel: "Joined",
  notSet: "Not set",
  set: "Set",
  roles: "Roles",
  moreRoles: (count: number) => `${count} more`,
  fewerRoles: "Show fewer",
  /** Under a member's name on their card: the nickname their chapter uses. */
  goesBy: (nickname: string) => `Goes by ${nickname}`,
  /** What a member can't do right now, in their card's facts. */
  chat: "Chat",
  tasks: "Tasks",
  addRole: "Add role",
  points: (words: PointWords) => raised(words.points),
  placeOf: (rank: number, of: number) => `${ordinal(rank)} of ${of}`,
  moreDetails: "More details",
  memberActions: (name: string) => `More for ${name}`,
  editNameAndYear: "Edit name and year",
  /** A member's release ring (#7336), by the one "..." would give them. */
  giveRing: { beta: "Put on beta", stable: "Take off beta" },
  ringGiven: {
    beta: (name: string) => `${name} is on beta`,
    stable: (name: string) => `${name} is off beta`,
  },
  ringFailed: {
    beta: (name: string) => `Couldn't put ${name} on beta`,
    stable: (name: string) => `Couldn't take ${name} off beta`,
  },
  giveRole: "Give a role",
  restoreExtension: "Restore extension requests",
  /** A toast's title: why follows it (`TASK_EXTENSION_COPY.restoreFailed` is a whole sentence). */
  restoreFailed: "Couldn't restore extension requests",
  removeFrom: (chapter: string) => `Remove from ${chapter}`,
  removeTitle: (name: string, chapter: string) =>
    `Remove ${name} from ${chapter}?`,
  remove: "Remove",
  removed: (name: string) => `${name} was removed`,
  removeFailed: (name: string) => `Couldn't remove ${name}`,
  nameLabel: "Name",
  yearLabel: "Graduating year",
  save: "Save",
  saved: "Saved",
  saveFailed: "Couldn't save the changes",
  // Officer tools.
  inviteTo: (chapter: string) => `Invite to ${chapter}`,
  inviteAddresses: "Email addresses",
  inviteAddressesHint: "Type or paste addresses",
  notAnAddress: "Address unfinished",
  notAddresses: (count: number) => `${count} addresses unfinished`,
  tooManyAddresses: (max: number) => `Over ${max} addresses`,
  addAddressFirst: "Address needed",
  pickRoleFirst: "Role needed",
  /** The invite's address line's label (#8315). */
  to: "To",
  /** The roles a new member joins with, and the picker it opens (#8315). */
  joinsAs: "Joins as",
  /** Its last answer, after New Member, Actives and Alumni. */
  noneOfThese: "None of these",
  /**
   * One label however many addresses are in: they are the chips above it, and
   * a label that grew as they were typed pushed the link's buttons beside it.
   */
  send: "Send",
  sent: (count: number) =>
    count === 1 ? "Invite sent" : `${count} invites sent`,
  sendFailed: "Couldn't send the invites",
  someNotSent: (count: number) =>
    count === 1 ? "1 invite wasn't sent" : `${count} invites weren't sent`,
  /** On the phone, over the buttons: "The link works until Wednesday, January 6". */
  aboutLink: (line: string) => `The link ${midSentence(line)}`,
  makeLink: "Make a link",
  makeLinkFailed: "Couldn't make the link",
  linkLoadFailed: "Couldn't load the link",
  tryAgain: "Try again",
  removeAddress: (email: string) => `Remove ${email}`,
  // Give a role to several (R8Bulk).
  giveRoleToSeveral: "Give a role to several",
  /** Its symbol button's hover word. */
  giveRoles: "Give roles",
  chosen: (count: number) => `${count} selected`,
  choose: (name: string) => `Choose ${name}`,
  cancel: "Cancel",
  findRole: "Find a role",
  showAllRoles: (count: number) => `Show all ${count} roles`,
  pickSomeoneFirst: "Choose someone first",
  giving: (role: string) => `Giving ${role}`,
  given: "Given",
  alreadyHeld: "Already held",
  refused: "Not given",
  failed: "Didn't go through",
  retryFailed: "Try those again",
  done: "Done",
  gaveRole: (role: string, count: number) =>
    `${role} given to ${count === 1 ? "1 member" : `${count} members`}`,
} as const;

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}
