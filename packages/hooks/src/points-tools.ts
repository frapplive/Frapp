"use client";

import { useEffect, useMemo, useState } from "react";
import {
  formatDayTime,
  formatMinutesRounded,
  formatWeekdayDay,
} from "@repo/formatting";
import {
  ADJUST_POINTS_LABEL,
  CONTROL_WORDS,
  POINT_CATEGORIES,
  POINTS_ADJUSTMENT_MAX,
  POINTS_REASON_MAX_LENGTH,
  can,
  memberFallbackLabel,
  memberLabel,
  pointCategoryLabel,
  pointsCountOf,
  raised,
  signedPoints,
  writableEmail,
  type PointCategory,
  type PointWords,
} from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { useChatOnly } from "./chapter-gates";
import { failureLine } from "./error-copy";
import { isRecord, num, records, str } from "./narrow";
import {
  readServiceEntry,
  serviceSymbol,
  type ServiceEntryModel,
  type ServiceStatus,
} from "./profile-records";
import { useMemberDisplayNames, useMembers } from "./use-members";
import { ORG_POINTS_DEFAULTS, useOrgConfig } from "./use-org-config";
import { useAdjustPoints, usePointsTransactions } from "./use-points";
import {
  useGetServiceProofUrl,
  useReviewServiceEntry,
  useServiceEntries,
} from "./use-service-entries";
import { usePointWords } from "./use-point-words";
import { useMyPermissions, useViewerUserId } from "./use-user";
import { settingsPageById, settingsPagePath } from "./settings-pages";
import { canManageStudyHours } from "./study-hours";
import type { Tell } from "./use-failure-line";

/**
 * Two tools of Settings › Chapter › Points and hours (3F9, #7451): the
 * chapter's points ledger with Adjust points, and the chapter's reviewed
 * service entries. The third, Study hours, is `study-hours.ts`. Web's views
 * (`apps/web/frapp/settings/points-tools.tsx`) and the phone's screens
 * (`apps/mobile/frapp/settings/points-tools.tsx`) both draw this model, so
 * the words, the filters and the checks are written once.
 *
 * Who sees each: the ledger `points:view_all` (Adjust points
 * `points:adjust`), service history `service:approve`, and Study hours
 * `geofences:manage`.
 */

// The chapter's word for a point (#6531) is `./use-point-words`'s
// `usePointWords`, and its counts are `@repo/validation`'s `point-words`.

const OFFLINE = CHAPTER_CHANNELS_WORDS.offline;

// ── Points ledger ───────────────────────────────────────────────────────

export const POINTS_LEDGER_WORDS = {
  title: "Points ledger",
  /** The rows on screen as a spreadsheet (#7897 row 13; today's Export). */
  exportCsv: "Export CSV",
  nothingToExport: "Nothing to export",
  exportFile: "points-ledger",
  /** The row's value: the chapter's total transactions isn't known, so it says what it opens. */
  rowMeta: (words: PointWords) => `Every ${words.point} given or taken`,
  failed: "Couldn't load the ledger.",
  loading: "Loading the ledger",
  /** The two limits the chapter enforces (#394). */
  policy: (threshold: number, perHour: number, words: PointWords) =>
    `Flags at ±${pointsCountOf(threshold, words)} · ${perHour.toLocaleString("en-US")} adjustments per officer an hour. Each flag keeps the limit it was raised under.`,
  category: "Category",
  anyCategory: "Any category",
  member: "Member",
  anyMember: "Any member",
  show: "Show",
  everything: "Every transaction",
  flaggedOnly: "Flagged only",
  flagged: "Flagged",
  none: (words: PointWords) => `No ${words.points} have been recorded yet.`,
  noneMatch: "No transactions match these filters.",
  noneFlagged: (threshold: number | null, words: PointWords) =>
    threshold === null
      ? "Nothing flagged."
      : `Nothing flagged. Single adjustments of ${pointsCountOf(threshold, words)} or more land here.`,
  noneOlder: "No older transactions.",
  clearFilters: "Clear filters",
  newer: "Newer",
  older: "Older",
  unknownMember: "Unknown member",
  adjust: (words: PointWords) =>
    words.points === "points" ? ADJUST_POINTS_LABEL : `Adjust ${words.points}`,
  cantView: (words: PointWords) =>
    `Your role can't see the ${words.points} ledger.`,
  offline: OFFLINE,
} as const;

/** The size of one page of the ledger, as today's. */
export const LEDGER_PAGE_SIZE = 100;

/** Who reaches the ledger, and who may adjust from it. */
export function ledgerAccess(
  permissions: readonly string[] | null | undefined,
): {
  canView: boolean;
  canAdjust: boolean;
} {
  const granted = permissions ?? [];
  return {
    canView: can("points:view_all", granted),
    canAdjust: can("points:adjust", granted),
  };
}

/**
 * The cursor for the next (older) page: the oldest `created_at` on a full
 * page, **verbatim** (#1832, #1480: through `Date` it loses microseconds and
 * can skip a sibling). A short page, or one whose oldest row has no time,
 * has nothing older.
 */
export function olderLedgerCursor(
  rows: readonly { created_at?: unknown }[],
  pageSize: number = LEDGER_PAGE_SIZE,
): string | undefined {
  if (rows.length < pageSize) return undefined;
  const oldest = rows[rows.length - 1]?.created_at;
  return typeof oldest === "string" && oldest.length > 0 ? oldest : undefined;
}

export type LedgerLine = {
  id: string;
  /** Who it was given to or taken from. */
  name: string;
  /** "Fine · Mon, Nov 30, 9:12 PM · Missed chapter". */
  meta: string;
  /** "+10", "-5". */
  amount: string;
  negative: boolean;
  flagged: boolean;
  /** For a screen reader: "Ravi Shah, Fine · …, minus 5 points, flagged". */
  spoken: string;
};

/**
 * A page of `GET /v1/points/transactions` as rows, newest first as sent.
 * A member the roster no longer holds is named by their id: this is the
 * audit record, where the id is the officer's handle for a lookup.
 */
export function ledgerLines(
  data: unknown,
  nameFor: (userId: string) => string | null | undefined,
  words: PointWords,
): LedgerLine[] {
  const lines: LedgerLine[] = [];
  for (const row of records(data)) {
    const id = str(row, "id");
    if (!id) continue;
    const amount = num(row, "amount") ?? 0;
    const userId = str(row, "user_id");
    const name = userId
      ? (nameFor(userId) ?? userId)
      : POINTS_LEDGER_WORDS.unknownMember;
    const meta = [
      pointCategoryLabel(str(row, "category")),
      formatDayTime(str(row, "created_at") ?? undefined),
      str(row, "description")?.trim() || null,
    ]
      .filter(Boolean)
      .join(" · ");
    const flagged = isRecord(row.metadata) && row.metadata.flagged === true;
    lines.push({
      id,
      name,
      meta,
      amount: signedPoints(amount),
      negative: amount < 0,
      flagged,
      spoken: `${name}${meta ? `, ${meta}` : ""}, ${amount < 0 ? "minus" : "plus"} ${pointsCountOf(Math.abs(amount), words)}${flagged ? `, ${POINTS_LEDGER_WORDS.flagged.toLowerCase()}` : ""}`,
    });
  }
  return lines;
}

/**
 * The ledger's rows on screen as CSV rows, today's columns
 * (`components/points/points-ledger.tsx`): Member, Amount, Category,
 * Reason, Flagged, and Time as ISO, which a spreadsheet sorts and parses.
 */
export function ledgerExportRows(
  data: unknown,
  nameFor: (userId: string) => string | null | undefined,
): Record<string, string>[] {
  return records(data).map((row) => {
    const userId = str(row, "user_id");
    return {
      Member: userId
        ? (nameFor(userId) ?? userId)
        : POINTS_LEDGER_WORDS.unknownMember,
      Amount: String(num(row, "amount") ?? 0),
      Category:
        pointCategoryLabel(str(row, "category")) ?? str(row, "category") ?? "",
      Reason: str(row, "description") ?? "",
      Flagged:
        isRecord(row.metadata) && row.metadata.flagged === true ? "Yes" : "",
      Time: str(row, "created_at") ?? "",
    };
  });
}

export type LedgerShow = "ALL" | "FLAGGED";
export type LedgerFilters = {
  category: PointCategory | "ALL";
  member: string;
  show: LedgerShow;
};

const ANY_FILTERS: LedgerFilters = {
  category: "ALL",
  member: "ALL",
  show: "ALL",
};

export type FilterOption<T extends string> = { value: T; label: string };

export function ledgerCategoryOptions(): FilterOption<PointCategory | "ALL">[] {
  return [
    { value: "ALL", label: POINTS_LEDGER_WORDS.anyCategory },
    ...POINT_CATEGORIES.map((category) => ({
      value: category,
      label: pointCategoryLabel(category) ?? category,
    })),
  ];
}

/** Every member by name, then one the filter names who has left. */
export function ledgerMemberOptions(
  byId: Readonly<Record<string, unknown>>,
  nameFor: (userId: string) => string | null | undefined,
  current: string,
): FilterOption<string>[] {
  const ids = Object.keys(byId);
  const options = ids
    .map((userId) => ({
      value: userId,
      label: nameFor(userId) ?? memberFallbackLabel(userId),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return [
    { value: "ALL", label: POINTS_LEDGER_WORDS.anyMember },
    ...options,
    ...(current !== "ALL" && !ids.includes(current)
      ? [{ value: current, label: memberFallbackLabel(current) }]
      : []),
  ];
}

export const LEDGER_SHOW_OPTIONS: readonly FilterOption<LedgerShow>[] = [
  { value: "ALL", label: POINTS_LEDGER_WORDS.everything },
  { value: "FLAGGED", label: POINTS_LEDGER_WORDS.flaggedOnly },
];

/**
 * What an empty page says: past the last full page, nothing older; with
 * Flagged only, the line that flags; with a filter on, that nothing matches;
 * else that nothing has been recorded.
 */
export function ledgerEmptyLine(
  filters: LedgerFilters,
  pagedBack: boolean,
  threshold: number | null,
  words: PointWords,
): { line: string; clears: boolean } {
  if (pagedBack) return { line: POINTS_LEDGER_WORDS.noneOlder, clears: false };
  if (filters.show === "FLAGGED") {
    return {
      line: POINTS_LEDGER_WORDS.noneFlagged(threshold, words),
      clears: false,
    };
  }
  if (filters.category === "ALL" && filters.member === "ALL") {
    return { line: POINTS_LEDGER_WORDS.none(words), clears: false };
  }
  return { line: POINTS_LEDGER_WORDS.noneMatch, clears: true };
}

/**
 * The ledger: its filters, its pages and its rows, with the chapter's two
 * limits stated only once the config read answers (a treasurer who holds
 * `points:view_all` but not `chapter-config:view` gets no line rather than
 * a guess about a fraud limit).
 */
export function usePointsLedger(options?: { member?: string | null }) {
  const words = usePointWords();
  const granted = useMyPermissions().data?.permissions;
  const access = ledgerAccess(granted);
  const [filters, setFilters] = useState<LedgerFilters>({
    ...ANY_FILTERS,
    member: options?.member || "ALL",
  });
  const [paging, setPaging] = useState<{
    before: string | undefined;
    history: (string | undefined)[];
  }>({ before: undefined, history: [] });
  const { byId, nameFor } = useMemberDisplayNames();
  // The config read is refused without `chapter-config:view`, so a ledger
  // reader who lacks it never asks (#7900: Settings lists the ledger for
  // `points:view_all` alone).
  const config = useOrgConfig({
    enabled: access.canView && can("chapter-config:view", granted ?? []),
  });
  const policy = { ...ORG_POINTS_DEFAULTS, ...config.data?.points };
  const query = usePointsTransactions({
    userId: filters.member === "ALL" ? undefined : filters.member,
    category: filters.category === "ALL" ? undefined : filters.category,
    flagged: filters.show === "FLAGGED" ? true : undefined,
    before: paging.before,
    limit: LEDGER_PAGE_SIZE,
  });
  const rows = useMemo(() => records(query.data), [query.data]);
  const lines = useMemo(
    () => ledgerLines(rows, nameFor, words),
    [rows, nameFor, words],
  );
  const olderCursor = olderLedgerCursor(rows);
  const threshold = config.isSuccess ? policy.anomaly_threshold : null;
  const set = (patch: Partial<LedgerFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPaging({ before: undefined, history: [] });
  };
  return {
    words,
    ...access,
    query,
    lines,
    /** The rows on screen, for Export CSV. */
    exportRows: () => ledgerExportRows(rows, nameFor),
    filters,
    set,
    clear: () => set(ANY_FILTERS),
    categoryOptions: ledgerCategoryOptions(),
    memberOptions: ledgerMemberOptions(byId, nameFor, filters.member),
    policyLine: config.isSuccess
      ? POINTS_LEDGER_WORDS.policy(
          policy.anomaly_threshold,
          policy.adjustment_rate_limit_per_hour,
          words,
        )
      : null,
    empty: ledgerEmptyLine(
      filters,
      paging.history.length > 0,
      threshold,
      words,
    ),
    canGoNewer: paging.history.length > 0,
    canGoOlder: olderCursor !== undefined,
    newer: () =>
      setPaging((current) =>
        current.history.length === 0
          ? current
          : {
              before: current.history[current.history.length - 1],
              history: current.history.slice(0, -1),
            },
      ),
    older: () => {
      if (olderCursor === undefined) return;
      setPaging((current) => ({
        before: olderCursor,
        history: [...current.history, current.before],
      }));
    },
  };
}

// ── Adjust points ───────────────────────────────────────────────────────

/** The shortest reason the form takes, for the audit trail. */
export const ADJUST_REASON_MIN = 8;

export const ADJUST_WORDS = {
  /** Opened from a member's page, it names them (`spec/behavior/points.md`). */
  titleFor: (name: string, words: PointWords) =>
    `Adjust ${name}'s ${words.points}`,
  member: "Member",
  pickMember: "Pick a member",
  amount: "Amount",
  category: "Category",
  adjustment: "Adjustment",
  fine: "Fine",
  reason: "Reason",
  reasonPlaceholder: "Why, and which rule it follows.",
  submit: "Submit adjustment",
  cancel: CONTROL_WORDS.cancel,
  unmetMember: "Member needed",
  memberGone: "Member left the chapter",
  unmetAmount: "Whole number needed",
  tooMuch: (words: PointWords) =>
    `Over ${pointsCountOf(POINTS_ADJUSTMENT_MAX, words)}`,
  unmetReason: "Reason too short",
  done: (amount: number, words: PointWords) =>
    `${signedPoints(amount)} ${Math.abs(amount) === 1 ? words.point : words.points} recorded.`,
  failed: (words: PointWords) => `The ${words.points} weren't adjusted.`,
  reasonMax: POINTS_REASON_MAX_LENGTH,
} as const;

export type AdjustCategory = "MANUAL" | "FINE";
export type AdjustDraft = {
  member: string;
  amount: string;
  category: AdjustCategory;
  reason: string;
};

/**
 * The members an officer can adjust, by name. Their own row is left out:
 * the API refuses an officer's own points. Two members who share a name are
 * told apart by their email, never by an id (#3983).
 */
export function adjustMemberOptions(
  members: readonly {
    user_id?: unknown;
    display_name?: unknown;
    email?: unknown;
  }[],
  viewerId: string | null | undefined,
): FilterOption<string>[] {
  const rows = members
    .map((member) => {
      const userId = typeof member.user_id === "string" ? member.user_id : "";
      if (!userId || userId === viewerId) return null;
      return {
        userId,
        name: memberLabel(member.display_name, userId),
        email:
          typeof member.email === "string" ? writableEmail(member.email) : null,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);
  const seen = new Map<string, number>();
  for (const row of rows) seen.set(row.name, (seen.get(row.name) ?? 0) + 1);
  return rows
    .map((row) => ({
      value: row.userId,
      label:
        (seen.get(row.name) ?? 0) > 1 && row.email
          ? `${row.name} (${row.email})`
          : row.name,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Why the adjustment can't be sent yet, or `null`: `AdjustPointsDto`'s bounds. */
export function adjustDraftUnmet(
  draft: AdjustDraft,
  members: readonly FilterOption<string>[],
  words: PointWords,
): string | null {
  if (!draft.member) return ADJUST_WORDS.unmetMember;
  if (!members.some((option) => option.value === draft.member)) {
    return ADJUST_WORDS.memberGone;
  }
  const trimmed = draft.amount.trim();
  const amount = Number(trimmed);
  if (!/^-?\d+$/.test(trimmed) || amount === 0) return ADJUST_WORDS.unmetAmount;
  if (Math.abs(amount) > POINTS_ADJUSTMENT_MAX)
    return ADJUST_WORDS.tooMuch(words);
  if (draft.reason.trim().length < ADJUST_REASON_MIN)
    return ADJUST_WORDS.unmetReason;
  return null;
}

/**
 * One adjustment's form. A new form is a new adjustment (`reset` on mount
 * drops the last one's idempotency key, #1906); resubmitting after a failure
 * reuses it, so a lost response replays instead of writing twice.
 */
export function useAdjustPointsForm({
  tell,
  member = "",
}: {
  tell: Tell;
  /** The member it opens on: from their own page (3D7, #7439). */
  member?: string;
}) {
  const words = usePointWords();
  const adjust = useAdjustPoints();
  const membersQuery = useMembers();
  const viewerId = useViewerUserId();
  const [opened] = useState<AdjustDraft>(() => ({
    member,
    amount: "10",
    category: "MANUAL",
    reason: "",
  }));
  const [draft, setDraft] = useState<AdjustDraft>(opened);
  const { reset } = adjust;
  useEffect(() => {
    reset();
  }, [reset]);
  const members = useMemo(
    () =>
      adjustMemberOptions(
        Array.isArray(membersQuery.data) ? membersQuery.data : [],
        viewerId,
      ),
    [membersQuery.data, viewerId],
  );
  const unmet = adjustDraftUnmet(draft, members, words);
  return {
    words,
    draft,
    set: (patch: Partial<AdjustDraft>) =>
      setDraft((current) => ({ ...current, ...patch })),
    members,
    unmet,
    /** Whether leaving now would throw typing away (the unsaved guard). */
    changed:
      draft.member !== opened.member ||
      draft.amount.trim() !== opened.amount ||
      draft.category !== opened.category ||
      draft.reason.trim() !== "",
    saving: adjust.isPending,
    save: async (): Promise<boolean> => {
      if (unmet || adjust.isPending) return false;
      const amount = Number(draft.amount.trim());
      try {
        await adjust.mutateAsync({
          target_user_id: draft.member,
          amount,
          category: draft.category,
          reason: draft.reason.trim(),
        });
        tell(ADJUST_WORDS.done(amount, words));
        return true;
      } catch (error) {
        tell(failureLine(error, ADJUST_WORDS.failed(words)), "failed");
        return false;
      }
    },
  };
}

// ── Service history ─────────────────────────────────────────────────────

export const SERVICE_HISTORY_WORDS = {
  title: "Service history",
  count: (count: number) =>
    count === 1 ? "1 entry" : `${count.toLocaleString("en-US")} entries`,
  /** Over the list: pending entries are reviewed under Waiting for review. */
  line: "Every member's approved and not approved hours. Hours waiting for approval are under Waiting for review.",
  failed: "Couldn't load the chapter's service hours.",
  loading: "Loading the service history",
  member: "Member",
  anyMember: "Any member",
  outcome: "Outcome",
  anyOutcome: "Approved and not approved",
  none: "Nothing reviewed yet.",
  noneMatch: "No entries match these filters.",
  clearFilters: "Clear filters",
  viewProof: "View proof",
  proofFailed: "The proof didn't open.",
  reviewerNote: (note: string) => `Reviewer note: ${note}`,
  cantView: "Your role can't see the chapter's service hours.",
} as const;

export function canViewServiceHistory(
  permissions: readonly string[] | null | undefined,
): boolean {
  return can("service:approve", permissions ?? []);
}

export type ReviewedEntry = ServiceEntryModel & {
  userId: string;
  /** The points its approval recorded, in the chapter's word, or `null`. */
  awarded: number | null;
};

/**
 * The chapter's reviewed entries, newest service day first. Pending ones are
 * left out: reviewing them is Activity's (`spec/behavior/service-hours.md`
 * § Approval workflow).
 */
export function reviewedEntries(data: unknown): ReviewedEntry[] {
  const entries: ReviewedEntry[] = [];
  for (const row of records(data)) {
    const entry = readServiceEntry(row);
    const userId = str(row, "user_id");
    if (!entry || !userId || entry.status === "PENDING") continue;
    const awarded = num(row, "awarded_points");
    entries.push({
      ...entry,
      userId,
      awarded:
        awarded !== null &&
        Number.isInteger(awarded) &&
        awarded >= 0 &&
        entry.status === "APPROVED"
          ? awarded
          : null,
    });
  }
  return entries.sort((a, b) =>
    a.date !== b.date
      ? a.date < b.date
        ? 1
        : -1
      : (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
  );
}

export type ReviewedOutcome = "ALL" | Exclude<ServiceStatus, "PENDING">;

export const SERVICE_OUTCOME_OPTIONS: readonly FilterOption<ReviewedOutcome>[] =
  [
    { value: "ALL", label: SERVICE_HISTORY_WORDS.anyOutcome },
    { value: "APPROVED", label: serviceSymbol("APPROVED").word },
    { value: "REJECTED", label: serviceSymbol("REJECTED").word },
  ];

/** Only the members who have a reviewed entry: the whole roster mostly leads nowhere. */
export function serviceMemberOptions(
  entries: readonly ReviewedEntry[],
  nameFor: (userId: string) => string | null | undefined,
): FilterOption<string>[] {
  const ids = [...new Set(entries.map((entry) => entry.userId))];
  return [
    { value: "ALL", label: SERVICE_HISTORY_WORDS.anyMember },
    ...ids
      .map((userId) => ({
        value: userId,
        label: nameFor(userId) ?? memberFallbackLabel(userId),
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];
}

/** "Sunday, November 22 · 1 hour · 3 points": the day, how long, what it earned. */
export function reviewedEntryMeta(
  entry: ReviewedEntry,
  words: PointWords,
  now: Date = new Date(),
): string {
  return [
    formatWeekdayDay(entry.date, now),
    formatMinutesRounded(entry.minutes),
    entry.awarded === null
      ? null
      : entry.awarded === 0
        ? `No ${words.points}`
        : pointsCountOf(entry.awarded, words),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The signed link in `GET /v1/service-entries/:id/proof-url`'s body, or `null`. */
export function proofUrlOf(data: unknown): string | null {
  if (!isRecord(data)) return null;
  const url = data.url;
  return typeof url === "string" && url ? url : null;
}

/**
 * View proof: a link signed at that moment, opened by the app's own opener
 * (a new tab on web, the system browser on the phone), or said that it
 * didn't open. The service history and Waiting for review share it.
 */
function useProofOpener(
  openUrl: (url: string) => void | Promise<unknown>,
  tell: Tell,
) {
  const proof = useGetServiceProofUrl();
  return {
    opening: proof.isPending,
    viewProof: async (entryId: string) => {
      try {
        const url = proofUrlOf(await proof.mutateAsync(entryId));
        if (!url) throw new Error("No proof link");
        await openUrl(url);
      } catch (error) {
        tell(failureLine(error, SERVICE_HISTORY_WORDS.proofFailed), "failed");
      }
    },
  };
}

/**
 * The chapter's reviewed entries with their filters, and View proof. Proof
 * opens through a link signed at that moment, by each app's own opener (a
 * new tab on web, the system browser on the phone), as today's does; never
 * inside the app as a page (`spec/behavior/chapter-docs.md` § Two links).
 */
export function useServiceHistory({
  openUrl,
  tell,
}: {
  openUrl: (url: string) => void | Promise<unknown>;
  tell: Tell;
}) {
  const words = usePointWords();
  const canView = canViewServiceHistory(useMyPermissions().data?.permissions);
  // Unscoped on purpose: a `service:approve` holder's read is the chapter's.
  const query = useServiceEntries(undefined, undefined, { enabled: canView });
  const { nameFor } = useMemberDisplayNames();
  const proof = useProofOpener(openUrl, tell);
  const [member, setMember] = useState("ALL");
  const [outcome, setOutcome] = useState<ReviewedOutcome>("ALL");
  const reviewed = useMemo(() => reviewedEntries(query.data), [query.data]);
  const shown = reviewed.filter(
    (entry) =>
      (member === "ALL" || entry.userId === member) &&
      (outcome === "ALL" || entry.status === outcome),
  );
  return {
    words,
    canView,
    query,
    reviewed,
    shown,
    member,
    setMember,
    outcome,
    setOutcome,
    clear: () => {
      setMember("ALL");
      setOutcome("ALL");
    },
    memberOptions: serviceMemberOptions(reviewed, nameFor),
    nameOf: (userId: string) => nameFor(userId) ?? memberFallbackLabel(userId),
    ...proof,
  };
}

// ── Waiting for review ──────────────────────────────────────────────────

/**
 * Pending service hours for an approver to approve or reject (#7897 row 12,
 * folds #7730), as today's review flow
 * (`apps/web/components/service/use-service-review.tsx`) words it.
 */
export const SERVICE_REVIEW_WORDS = {
  title: "Waiting for review",
  count: (count: number) =>
    count === 1 ? "1 entry" : `${count.toLocaleString("en-US")} entries`,
  line: "Hours members logged that wait for an approver. Approving awards the chapter's rate for them.",
  failed: "Couldn't load the hours waiting for review.",
  none: "Nothing is waiting for review.",
  approve: "Approve",
  reject: "Reject",
  /** A pending entry's card in a conversation, for an approver. */
  review: "Review",
  more: (name: string) => `More for ${name}'s hours`,
  approved: "Entry approved. Points are awarded at the chapter's rate.",
  approveFailed:
    "Couldn't approve the entry. Only a pending entry someone else logged can be approved.",
  rejectTitle: (description: string) =>
    `Reject "${description || "this entry"}"?`,
  rejectLine:
    "The member is notified, and the hours are not credited. They can submit the entry again.",
  commentLabel: "Comment for the member",
  commentPlaceholder: "Optional. Why was this rejected?",
  rejectCommit: "Reject entry",
  rejected: "Entry rejected. The member was told, with your comment.",
  rejectFailed: "Couldn't reject the entry.",
  /** The longest comment the API stores (`ReviewServiceEntryDto`). */
  commentMax: 1000,
} as const;

export type PendingEntry = ServiceEntryModel & { userId: string };

/**
 * Whether an hours card in a conversation offers Review: the entry still
 * waits, someone else logged it, and the viewer approves (`service:approve`).
 */
export function cardOffersReview(
  status: ServiceStatus | null | undefined,
  loggedBy: string,
  viewerId: string | null | undefined,
  permissions: readonly string[] | null | undefined,
): boolean {
  return (
    status === "PENDING" &&
    !!viewerId &&
    loggedBy !== viewerId &&
    canViewServiceHistory(permissions)
  );
}

/**
 * The chapter's pending entries an approver may act on, oldest service day
 * first (the longest waiting leads). Never the viewer's own, as today's
 * review: the API refuses to approve one's own entry.
 */
export function pendingEntries(
  data: unknown,
  viewerId: string | null | undefined,
): PendingEntry[] {
  const entries: PendingEntry[] = [];
  for (const row of records(data)) {
    const entry = readServiceEntry(row);
    const userId = str(row, "user_id");
    if (!entry || !userId || entry.status !== "PENDING") continue;
    if (viewerId && userId === viewerId) continue;
    entries.push({ ...entry, userId });
  }
  return entries.sort((a, b) =>
    a.date !== b.date
      ? a.date < b.date
        ? -1
        : 1
      : (a.createdAt ?? "").localeCompare(b.createdAt ?? ""),
  );
}

/** "Sunday, November 22 · 1 hour": the day and how long. */
export function pendingEntryMeta(
  entry: PendingEntry,
  now: Date = new Date(),
): string {
  return [
    entry.description || null,
    formatWeekdayDay(entry.date, now),
    formatMinutesRounded(entry.minutes),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The approver's queue (`service:approve`, the API's gate on
 * `PATCH /v1/service-entries/:id/review`): pending entries, Approve, and
 * Reject with an optional comment. Unscoped on purpose (a `service:approve`
 * holder's read is the chapter's) and filtered to PENDING by the API; a
 * review invalidates every `service-entries` read, so the history picks the
 * entry up.
 */
export function useServiceReviewQueue({
  openUrl,
  tell,
}: {
  openUrl: (url: string) => void | Promise<unknown>;
  tell: Tell;
}) {
  const canReview = canViewServiceHistory(useMyPermissions().data?.permissions);
  const chatOnly = useChatOnly();
  const viewerId = useViewerUserId();
  // Only the waiting ones, filtered by the API: the chapter's whole history
  // isn't read to count a few.
  const query = useServiceEntries(
    undefined,
    { status: "PENDING" },
    { enabled: canReview },
  );
  const { nameFor } = useMemberDisplayNames();
  const review = useReviewServiceEntry();
  const proof = useProofOpener(openUrl, tell);
  // Until the viewer is known their own entry can't be told apart, so
  // nothing is listed yet.
  const pending = useMemo(
    () => (viewerId ? pendingEntries(query.data, viewerId) : []),
    [query.data, viewerId],
  );
  return {
    canReview,
    /** Approve and Reject: not while the chapter is chat only (#8877). */
    canDecide: canReview && !chatOnly,
    query,
    /** The read and the viewer are both in: the list can be drawn. */
    ready: query.data !== undefined && !!viewerId,
    pending,
    nameOf: (userId: string) => nameFor(userId) ?? memberFallbackLabel(userId),
    busy: review.isPending,
    approve: async (entry: PendingEntry): Promise<boolean> => {
      try {
        await review.mutateAsync({
          id: entry.id,
          body: { status: "APPROVED" },
        });
        tell(SERVICE_REVIEW_WORDS.approved);
        return true;
      } catch (error) {
        tell(failureLine(error, SERVICE_REVIEW_WORDS.approveFailed), "failed");
        return false;
      }
    },
    /** Throws on a refusal, for the asking dialog to say so in place. */
    reject: async (entry: PendingEntry, comment: string): Promise<void> => {
      await review.mutateAsync({
        id: entry.id,
        body: {
          status: "REJECTED",
          review_comment: comment.trim() || undefined,
        },
      });
      tell(SERVICE_REVIEW_WORDS.rejected);
    },
    ...proof,
  };
}

/** The Points and hours row titles, raised for a row: "Merits ledger". */
export function ledgerTitle(words: PointWords): string {
  return words.points === "points"
    ? POINTS_LEDGER_WORDS.title
    : `${raised(words.points)} ledger`;
}

const POINTS_AND_HOURS = settingsPagePath(settingsPageById("points-and-hours"));

/** `&semester=`, beside whose study hours an address opens. */
export const STUDY_SEMESTER_PARAM = "semester";

/**
 * Study hours in Settings on web (Points and hours, Hours, `?view=study-hours`),
 * and with `userId` that one person's page in it (#8758), in a past
 * semester when its list opened them.
 */
export function studyHoursAddress(
  userId?: string,
  semester?: string | null,
): string {
  const params = new URLSearchParams({ tab: "hours", view: "study-hours" });
  if (userId) params.set("item", userId);
  if (userId && semester) params.set(STUDY_SEMESTER_PARAM, semester);
  return `${POINTS_AND_HOURS}?${params}`;
}

/** The tab Study hours opens from on web, and its back arrow goes to. */
export function hoursTabAddress(): string {
  return `${POINTS_AND_HOURS}?tab=hours`;
}

/** The three tools of Points and hours, by the view each opens. */
export type PointsToolView = "ledger" | "service-history" | "study-hours";

/**
 * Whether the viewer has a tab's tool, so the page draws its Tools section
 * only when there is a row to put in it.
 */
export function usePointsToolShown(view: PointsToolView): boolean {
  const permissions = useMyPermissions().data?.permissions;
  if (view === "ledger") return ledgerAccess(permissions).canView;
  if (view === "service-history") return canViewServiceHistory(permissions);
  return canManageStudyHours(permissions);
}
