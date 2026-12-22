"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatDayTime,
  formatMinutesRounded,
  formatWeekdayDay,
} from "@repo/formatting";
import {
  ADJUST_POINTS_LABEL,
  CONTROL_WORDS,
  LOCKED_WORDS,
  POINT_CATEGORIES,
  POINTS_ADJUSTMENT_MAX,
  POINTS_REASON_MAX_LENGTH,
  STUDY_ZONES_COPY,
  ZONE_RADIUS_MAX_M,
  ZONE_RADIUS_MIN_M,
  clampRadius,
  draftFromZone,
  emptyZoneDraft,
  feetToMeters,
  metersToFeet,
  sameZoneShape,
  studyZoneRulesLine,
  zoneShapeBody,
  can,
  memberFallbackLabel,
  memberLabel,
  pointCategoryLabel,
  pointsCountOf,
  raised,
  signedPoints,
  type PointCategory,
  type PointWords,
  type ZoneDraft,
  type ZonePoint,
} from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { failureLine } from "./error-copy";
import {
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
} from "./kept-drafts";
import { isRecord, num, records, str } from "./narrow";
import {
  readServiceEntry,
  serviceSymbol,
  type ServiceEntryModel,
  type ServiceStatus,
} from "./profile-records";
import { settingsPageById, settingsPagePath } from "./settings-pages";
import { useMemberDisplayNames, useMembers } from "./use-members";
import { ORG_POINTS_DEFAULTS, useOrgConfig } from "./use-org-config";
import { useAdjustPoints, usePointsTransactions } from "./use-points";
import {
  useGetServiceProofUrl,
  useReviewServiceEntry,
  useServiceEntries,
} from "./use-service-entries";
import {
  useCreateGeofence,
  useDeleteGeofence,
  useGeofences,
  useUpdateGeofence,
} from "./use-study";
import { usePointWords } from "./use-point-words";
import { useMyPermissions, useViewerUserId } from "./use-user";
import type { Tell } from "./use-failure-line";

/**
 * The three tools of Settings › Chapter › Points and hours (3F9, #7451):
 * the chapter's points ledger with Adjust points, the chapter's reviewed
 * service entries, and its study zones. Web's views
 * (`apps/web/frapp/settings/points-tools.tsx`) and the phone's screens
 * (`apps/mobile/frapp/settings/points-tools.tsx`) both draw this model, so
 * the words, the filters and the checks are written once.
 *
 * Rebuilt from today's `points-ledger.tsx`, `points-adjustment-form.tsx`,
 * `service-history.tsx` and `study-zones-manager.tsx` (web, behind the
 * fence). Who sees each follows today's gates: the ledger `points:view_all`
 * (Adjust points `points:adjust`), service history `service:approve`, and
 * study zones `geofences:manage`.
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
        email: typeof member.email === "string" ? member.email : null,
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

// ── Study zones ─────────────────────────────────────────────────────────

export const STUDY_ZONES_WORDS = {
  title: "Study zones",
  count: (count: number) =>
    count === 1 ? "1 zone" : `${count.toLocaleString("en-US")} zones`,
  failed: "Couldn't load the study zones.",
  loading: "Loading the study zones",
  none: "No study zones yet. Add the library or wherever the chapter studies, and members can start a session there.",
  newZone: "New zone",
  /** The map editor's title (#7713): New, or the zone it opened on. */
  newTitle: "New study zone",
  editTitle: (name: string) => `Edit ${name}`,
  /** A zone the address names that the chapter doesn't have (any more). */
  gone: "This study zone isn't here any more. It may have been deleted.",
  namePlaceholder: "Main library",
  where: "Where",
  findPlace: "Find a building or address",
  searching: "Searching…",
  noPlaces: "No places match. Try the street address.",
  searchDown: "Search isn't answering. Click the map instead.",
  places: "Places",
  shape: "Zone shape",
  circle: "Circle",
  outline: "Outline",
  radius: "Radius",
  feet: "ft",
  undoCorner: "Undo corner",
  clearCorners: "Clear",
  noCorners: "No corners yet",
  mapDown:
    "The map couldn't load. Check your connection and open the zone again.",
  roomLine:
    "Leave some room around the building: phones drift 50 to 150 ft indoors.",
  create: "Create zone",
  created: (name: string) => `Members can study at ${name} now.`,
  createFailed: "Couldn't create the zone.",
  /** On the phone, where there's no map. */
  onWeb: "Drawing a zone is on the web.",
  edit: "Edit zone",
  name: STUDY_ZONES_COPY.name,
  earns: STUDY_ZONES_COPY.earns,
  earnsLine: STUDY_ZONES_COPY.earnsFootnote,
  on: "On",
  off: STUDY_ZONES_COPY.off,
  onLine: "Members can start a study session here.",
  save: "Save",
  delete: "Delete zone",
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteLine:
    "Anyone studying there now has their session ended at the next check.",
  deleteConfirm: "Delete",
  nameRequired: "Name needed",
  rulesUnmet: "Whole numbers needed",
  /** Save's hover word while the shape isn't drawn; the map's hint says how. */
  pinNeeded: "Pin needed",
  cornersNeeded: "Corners needed",
  tooManyCorners: "Too many corners",
  unchanged: "No changes",
  saveFailed: "Couldn't save the zone.",
  switchFailed: (name: string, on: boolean) =>
    `Couldn't turn ${name} ${on ? "on" : "off"}.`,
  deleteFailed: "Couldn't delete the zone.",
  /**
   * The lock's word for a role that can see the zones but not change them
   * (#2571): the shared reason, never a sentence under the list.
   */
  cantChange: LOCKED_WORDS.why,
  offline: OFFLINE,
} as const;

export const ZONE_NAME_MAX = 120;

export type StudyZoneRule =
  | "points_per_interval"
  | "minutes_per_point"
  | "min_session_minutes"
  | "pause_grace_minutes";

/** The Earns rows in reading order, with each one's floor from the DTO's `@Min`. */
export const STUDY_ZONE_RULES: readonly {
  key: StudyZoneRule;
  label: string;
  unit: "points" | "minutes";
  min: number;
}[] = [
  {
    key: "points_per_interval",
    label: STUDY_ZONES_COPY.points,
    unit: "points",
    min: 1,
  },
  {
    key: "minutes_per_point",
    label: STUDY_ZONES_COPY.every,
    unit: "minutes",
    min: 1,
  },
  {
    key: "min_session_minutes",
    label: STUDY_ZONES_COPY.shortestSession,
    unit: "minutes",
    min: 0,
  },
  {
    key: "pause_grace_minutes",
    label: STUDY_ZONES_COPY.pauseGrace,
    unit: "minutes",
    min: 1,
  },
];

const RULE_DEFAULTS: Record<StudyZoneRule, number> = {
  points_per_interval: 1,
  minutes_per_point: 30,
  min_session_minutes: 15,
  pause_grace_minutes: 5,
};

/** The DTOs' `@Max`: points to `POINTS_ADJUSTMENT_MAX`, minutes to an int4. */
const RULE_MAX: Record<StudyZoneRule, number> = {
  points_per_interval: POINTS_ADJUSTMENT_MAX,
  minutes_per_point: 2_147_483_647,
  min_session_minutes: 2_147_483_647,
  pause_grace_minutes: 2_147_483_647,
};

export type StudyZoneModel = {
  id: string;
  name: string;
  active: boolean;
  rules: Record<StudyZoneRule, number>;
  /** Its stored outline, and the circle it was drawn as, if it was (the map editor's). */
  coordinates: ZonePoint[] | null;
  circle: unknown;
};

function zonePoints(value: unknown): ZonePoint[] | null {
  if (!Array.isArray(value)) return null;
  return value.flatMap((point) =>
    isRecord(point) &&
    typeof point.lat === "number" &&
    typeof point.lng === "number"
      ? [{ lat: point.lat, lng: point.lng }]
      : [],
  );
}

/** `GET /v1/geofences` as zones, in the order sent. */
export function studyZones(data: unknown): StudyZoneModel[] {
  const zones: StudyZoneModel[] = [];
  for (const row of records(data)) {
    const id = str(row, "id");
    if (!id) continue;
    const rules = { ...RULE_DEFAULTS };
    for (const rule of STUDY_ZONE_RULES) {
      const value = num(row, rule.key);
      if (value !== null) rules[rule.key] = value;
    }
    zones.push({
      id,
      name: str(row, "name") ?? "",
      active: row.is_active !== false,
      rules,
      coordinates: zonePoints(row.coordinates),
      circle: row.circle ?? null,
    });
  }
  return zones;
}

/**
 * "1 point every 30 minutes · 15 minute minimum", in the chapter's word: the
 * one line every zone list says (`studyZoneRulesLine`).
 */
export function studyZoneLine(zone: StudyZoneModel, words: PointWords): string {
  return studyZoneRulesLine(zone.rules, words);
}

/** An Earns box's unit, agreeing with what's in it, in the chapter's word. */
export function studyZoneUnit(
  unit: "points" | "minutes",
  value: string,
  words: PointWords,
): string {
  const one = value.trim() === "1";
  if (unit === "points") return one ? words.point : words.points;
  return one ? "minute" : "minutes";
}

export type StudyZoneDraft = {
  name: string;
  rules: Record<StudyZoneRule, string>;
};

export function studyZoneDraftOf(zone: StudyZoneModel): StudyZoneDraft {
  return {
    name: zone.name,
    rules: Object.fromEntries(
      STUDY_ZONE_RULES.map((rule) => [rule.key, String(zone.rules[rule.key])]),
    ) as Record<StudyZoneRule, string>,
  };
}

type NameAndRules = { name?: string } & Partial<Record<StudyZoneRule, number>>;

/**
 * The name and the Earns boxes as a body: against a zone, only what
 * changed; for a new zone (`null`), all of them. Or why it can't: a name
 * left empty, or a box that isn't a whole number at or past its floor.
 */
function nameAndRulesBody(
  draft: StudyZoneDraft,
  zone: StudyZoneModel | null,
): { ok: true; body: NameAndRules } | { ok: false; unmet: string } {
  const name = draft.name.trim();
  if (!name) return { ok: false, unmet: STUDY_ZONES_WORDS.nameRequired };
  const body: NameAndRules = {};
  if (name !== zone?.name) body.name = name;
  for (const rule of STUDY_ZONE_RULES) {
    const typed = draft.rules[rule.key].trim();
    const value = Number(typed);
    if (
      !/^\d+$/.test(typed) ||
      value < rule.min ||
      value > RULE_MAX[rule.key]
    ) {
      return { ok: false, unmet: STUDY_ZONES_WORDS.rulesUnmet };
    }
    if (value !== zone?.rules[rule.key]) body[rule.key] = value;
  }
  return { ok: true, body };
}

/**
 * What a save sends, only what changed, or why it can't: a name left
 * empty, a box that isn't a whole number at or past its floor, or nothing
 * changed. The outline is never sent from here (the map's editor owns it).
 */
export function studyZoneChange(
  draft: StudyZoneDraft,
  zone: StudyZoneModel,
): { ok: true; body: NameAndRules } | { ok: false; unmet: string } {
  const change = nameAndRulesBody(draft, zone);
  if (change.ok && Object.keys(change.body).length === 0) {
    return { ok: false, unmet: STUDY_ZONES_WORDS.unchanged };
  }
  return change;
}

/** The map editor's draft: the name and Earns boxes, and the shape drawn. */
export type StudyZoneEditorDraft = StudyZoneDraft & { shape: ZoneDraft };

/** A blank new zone: no name, today's default rates, nothing drawn yet. */
export function newStudyZoneDraft(): StudyZoneEditorDraft {
  return {
    name: "",
    rules: Object.fromEntries(
      STUDY_ZONE_RULES.map((rule) => [
        rule.key,
        String(RULE_DEFAULTS[rule.key]),
      ]),
    ) as Record<StudyZoneRule, string>,
    shape: emptyZoneDraft(),
  };
}

/** A saved zone as the map editor opens on it: a circle, or its outline. */
export function studyZoneEditorDraftOf(
  zone: StudyZoneModel,
): StudyZoneEditorDraft {
  return { ...studyZoneDraftOf(zone), shape: draftFromZone(zone) };
}

/**
 * One zone's kept draft (`./kept-drafts`, #4593), by zone; `null` is New.
 * Web's legacy zone editor and the new Settings' map editor share it.
 */
export function zoneDraftName(zoneId: string | null): string {
  return zoneId ? `study-zone-edit:${zoneId}` : "study-zone-create";
}

/** What a zone editor keeps: its fields, and for an edit the zone as it opened. */
export type KeptZoneDraft = StudyZoneEditorDraft & {
  base: StudyZoneEditorDraft | null;
};

/**
 * An edit's kept draft laid over the zone as it is now: only what the officer
 * changed from the zone they opened, so another officer's change to the rest
 * isn't undone (`keepEditsOver`). A new zone's draft has no base and comes
 * back whole. The shape counts as changed only when it moved
 * (`sameZoneShape`), not when it was redrawn in place.
 */
export function keepZoneEditsOver(
  kept: KeptZoneDraft,
  now: StudyZoneEditorDraft,
): StudyZoneEditorDraft {
  const base = kept.base;
  if (!base) return { name: kept.name, shape: kept.shape, rules: kept.rules };
  const rules = { ...now.rules };
  for (const rule of STUDY_ZONE_RULES) {
    if (kept.rules[rule.key] !== base.rules[rule.key]) {
      rules[rule.key] = kept.rules[rule.key];
    }
  }
  return {
    name: kept.name !== base.name ? kept.name : now.name,
    shape: sameZoneShape(kept.shape, base.shape) ? now.shape : kept.shape,
    rules,
  };
}

type ZoneShapeBody = {
  coordinates?: ZonePoint[];
  circle?: { lat: number; lng: number; radius_m: number };
};

/**
 * What the map editor's save sends (#7713). A new zone sends everything,
 * on. An edit sends only what changed, and the shape only when it moved, so
 * a rename leaves the stored outline exactly as it was instead of redrawing
 * it from the draft. Or why it can't: the name, the boxes, the shape not
 * drawn yet (`zoneShapeBody`'s words), or nothing changed.
 */
export function studyZoneEditorChange(
  draft: StudyZoneEditorDraft,
  zone: StudyZoneModel | null,
):
  | {
      ok: true;
      body: NameAndRules & ZoneShapeBody & { is_active?: boolean };
    }
  | { ok: false; unmet: string } {
  const named = nameAndRulesBody(draft, zone);
  if (!named.ok) return named;
  const moved = !zone || !sameZoneShape(draft.shape, draftFromZone(zone));
  const shape = moved ? zoneShapeBody(draft.shape) : null;
  if (shape && !shape.ok) return { ok: false, unmet: shapeUnmet(draft.shape) };
  const body = { ...named.body, ...(shape?.ok ? shape.body : {}) };
  if (!zone) return { ok: true, body: { ...body, is_active: true } };
  if (Object.keys(body).length === 0) {
    return { ok: false, unmet: STUDY_ZONES_WORDS.unchanged };
  }
  return { ok: true, body };
}

/** Save's hover word for a shape `zoneShapeBody` refuses: a name, not the how. */
function shapeUnmet(shape: ZoneDraft): string {
  if (shape.mode === "circle") return STUDY_ZONES_WORDS.pinNeeded;
  return shape.points.length < 3
    ? STUDY_ZONES_WORDS.cornersNeeded
    : STUDY_ZONES_WORDS.tooManyCorners;
}

/** What the map says to do next, by what is drawn so far. */
export function zoneDraftHint(shape: ZoneDraft): string {
  if (shape.mode === "circle") {
    return shape.center
      ? "Drag the pin to move it, or the white dot to resize."
      : "Search for the place, or click the map to drop the pin.";
  }
  const corners = shape.points.length;
  if (corners === 0) return "Click each corner of the building in turn.";
  if (corners < 3) return `${corners} of at least 3 corners. Keep clicking.`;
  return `${corners} corners. Drag one to move it, right-click to remove it.`;
}

/** A circle's radius as the box shows it: whole feet. */
export function zoneRadiusFeet(shape: ZoneDraft): string {
  return String(Math.round(metersToFeet(shape.radius_m)));
}

/** The box's feet as the draft's meters, kept inside the API's bounds. */
export function zoneRadiusFromFeet(feet: string): number | null {
  const typed = feet.trim();
  if (!/^\d+$/.test(typed)) return null;
  return Math.round(clampRadius(feetToMeters(Number(typed))));
}

/** The radius box's bounds, in feet, for its arrow keys. */
export const ZONE_RADIUS_FEET = {
  min: Math.ceil(metersToFeet(ZONE_RADIUS_MIN_M)),
  max: Math.floor(metersToFeet(ZONE_RADIUS_MAX_M)),
} as const;

/**
 * Who may see the zones as facts: `GET /v1/geofences`'s `members:view`
 * (study.controller.ts). A role without `geofences:manage` reads them with
 * their On or Off, and changes nothing (#2571).
 */
export function canSeeStudyZones(
  permissions: readonly string[] | null | undefined,
): boolean {
  return (
    can("members:view", permissions ?? []) || canManageStudyZones(permissions)
  );
}

/** Who may change the zones: the routes' `geofences:manage`. */
export function canManageStudyZones(
  permissions: readonly string[] | null | undefined,
): boolean {
  return can("geofences:manage", permissions ?? []);
}

/** What `item` names to open the map editor on a new zone. */
export const NEW_STUDY_ZONE = "new";

/**
 * The Study zones view in the new Settings (Points and hours › Study hours,
 * `?view=study-zones`), and with `item` its map editor on that zone or on a
 * new one (`item=new`, #7713). Today's `/settings?…&zone=` and
 * `/geofences?zone=` land here too (`settings-old-links.ts`).
 */
export function studyZonesAddress(item?: string): string {
  const params = new URLSearchParams({ tab: "study", view: "study-zones" });
  if (item) params.set("item", item);
  return `${settingsPagePath(settingsPageById("points-and-hours"))}?${params}`;
}

/** The map editor's address: a zone's, or a new one's (`null`). */
export function studyZoneOutlineAddress(zoneId: string | null): string {
  return studyZonesAddress(zoneId ?? NEW_STUDY_ZONE);
}

/** The zones, who can change them, and the switch and delete on each. */
export function useStudyZones({ tell }: { tell: Tell }) {
  const words = usePointWords();
  const permissions = useMyPermissions().data?.permissions;
  const canManage = canManageStudyZones(permissions);
  const canSee = canSeeStudyZones(permissions);
  const query = useGeofences({ enabled: canSee });
  const update = useUpdateGeofence();
  const remove = useDeleteGeofence();
  const zones = useMemo(() => studyZones(query.data), [query.data]);
  // The switch shows the flip at once and goes back if it fails.
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  return {
    words,
    canManage,
    canSee,
    query,
    zones: zones.map((zone) =>
      zone.id in flipped ? { ...zone, active: flipped[zone.id]! } : zone,
    ),
    deleting: remove.isPending,
    setActive: async (zone: StudyZoneModel, active: boolean) => {
      setFlipped((current) => ({ ...current, [zone.id]: active }));
      try {
        await update.mutateAsync({ id: zone.id, body: { is_active: active } });
      } catch (error) {
        tell(
          failureLine(error, STUDY_ZONES_WORDS.switchFailed(zone.name, active)),
          "failed",
        );
      } finally {
        setFlipped((current) => {
          const next = { ...current };
          delete next[zone.id];
          return next;
        });
      }
    },
    remove: async (zone: StudyZoneModel): Promise<boolean> => {
      try {
        await remove.mutateAsync(zone.id);
        return true;
      } catch (error) {
        tell(failureLine(error, STUDY_ZONES_WORDS.deleteFailed), "failed");
        return false;
      }
    },
  };
}

/** One zone's name and Earns form. */
export function useStudyZoneForm({
  zone,
  tell,
}: {
  zone: StudyZoneModel;
  tell: Tell;
}) {
  const words = usePointWords();
  const update = useUpdateGeofence();
  const [draft, setDraft] = useState<StudyZoneDraft>(() =>
    studyZoneDraftOf(zone),
  );
  const change = studyZoneChange(draft, zone);
  return {
    words,
    draft,
    setName: (name: string) => setDraft((current) => ({ ...current, name })),
    setRule: (key: StudyZoneRule, value: string) =>
      setDraft((current) => ({
        ...current,
        rules: { ...current.rules, [key]: value.replace(/[^\d]/g, "") },
      })),
    unmet: change.ok ? null : change.unmet,
    /** Whether leaving now would throw typing away (the unsaved guard). */
    changed: change.ok || change.unmet !== STUDY_ZONES_WORDS.unchanged,
    saving: update.isPending,
    save: async (): Promise<boolean> => {
      if (!change.ok || update.isPending) return false;
      try {
        await update.mutateAsync({ id: zone.id, body: change.body });
        return true;
      } catch (error) {
        tell(failureLine(error, STUDY_ZONES_WORDS.saveFailed), "failed");
        return false;
      }
    },
  };
}

/**
 * The map editor of one zone, or of a new one (`zone` null; #7713): its
 * name, Earns boxes and shape in one draft, and the save, which creates the
 * zone or sends only what changed (`studyZoneEditorChange`). The draft is
 * read from the zone once, when the editor opens on it, so a refetch while
 * the officer draws never wipes what they've done.
 *
 * Going back, closing the window or leaving the page keeps the draft
 * (#4593, #7841), per zone, under the legacy editor's keys
 * (`zoneDraftName`); it opens on it next time (`restored`), an edit's laid
 * over the zone as it is now (`keepZoneEditsOver`). Cancel (`forget`) and a
 * save that lands give it up; a save that fails keeps it.
 */
export function useStudyZoneEditor({
  zone,
  tell,
}: {
  zone: StudyZoneModel | null;
  tell: Tell;
}) {
  const words = usePointWords();
  const create = useCreateGeofence();
  const update = useUpdateGeofence();
  const keys = useKeptDraftKeys();
  const form = zoneDraftName(zone?.id ?? null);
  // The editor mounts on open, so it reads a kept draft for its first state.
  const [opening] = useState(() =>
    readKeptDraft<KeptZoneDraft>(keys.draft(form)),
  );
  const fresh = (): StudyZoneEditorDraft =>
    zone ? studyZoneEditorDraftOf(zone) : newStudyZoneDraft();
  // The zone as this editor opened on it, kept with an edit's draft.
  const [base, setBase] = useState<StudyZoneEditorDraft | null>(() =>
    zone ? studyZoneEditorDraftOf(zone) : null,
  );
  const [draft, setDraft] = useState<StudyZoneEditorDraft>(() => {
    const now = fresh();
    return opening ? keepZoneEditsOver(opening, now) : now;
  });
  const kept = useKeptFormDraft<KeptZoneDraft>(
    form,
    true,
    { name: draft.name, shape: draft.shape, rules: draft.rules, base },
    {
      signature: JSON.stringify([draft.name, draft.shape, draft.rules]),
      restoredAtMount: opening !== undefined,
    },
  );
  // A place picked from search names a zone that has no name yet, once.
  const named = useRef(Boolean(zone));
  const change = studyZoneEditorChange(draft, zone);
  const saving = create.isPending || update.isPending;
  return {
    words,
    draft,
    /** It opened on a kept draft (Back, a closed window, another page), not yet discarded. */
    restored: kept.restored,
    /** Discard: drop the kept draft and start over from the zone as it is now. */
    discard: () => {
      kept.discard();
      const now = fresh();
      setDraft(now);
      setBase(zone ? now : null);
    },
    /** Cancel (or the zone deleted): nothing left to keep. Back keeps it. */
    forget: () => kept.drop(),
    /**
     * Whether Cancel would throw work away (the unsaved guard): an edit that
     * changes something, or a new zone that differs from a blank one.
     */
    changed: zone
      ? change.ok || change.unmet !== STUDY_ZONES_WORDS.unchanged
      : JSON.stringify([draft.name, draft.shape, draft.rules]) !==
        JSON.stringify(
          ((blank) => [blank.name, blank.shape, blank.rules])(fresh()),
        ),
    setName: (name: string) => {
      named.current = true;
      setDraft((current) => ({ ...current, name }));
    },
    setRule: (key: StudyZoneRule, value: string) =>
      setDraft((current) => ({
        ...current,
        rules: { ...current.rules, [key]: value.replace(/[^\d]/g, "") },
      })),
    setShape: (shape: ZoneDraft) =>
      setDraft((current) => ({ ...current, shape })),
    /** A place picked from search: the pin goes there, and an empty name takes it. */
    pickPlace: (place: { name: string; lat: number; lng: number }) =>
      setDraft((current) => ({
        ...current,
        name:
          !named.current && !current.name.trim() ? place.name : current.name,
        shape:
          current.shape.mode === "circle"
            ? { ...current.shape, center: { lat: place.lat, lng: place.lng } }
            : current.shape,
      })),
    unmet: change.ok ? null : change.unmet,
    saving,
    /** Saves, and says whether it did. */
    save: async (): Promise<boolean> => {
      if (!change.ok || saving) return false;
      // Out of the store while it's sent, so leaving mid-save can't send it twice.
      kept.hold();
      try {
        if (zone) {
          await update.mutateAsync({ id: zone.id, body: change.body });
        } else {
          const { name, ...rest } = change.body;
          await create.mutateAsync({
            name: name ?? draft.name.trim(),
            is_active: true,
            ...RULE_DEFAULTS,
            ...rest,
          });
          tell(STUDY_ZONES_WORDS.created(name ?? draft.name.trim()));
        }
        kept.drop();
        return true;
      } catch (error) {
        kept.release();
        tell(
          failureLine(
            error,
            zone
              ? STUDY_ZONES_WORDS.saveFailed
              : STUDY_ZONES_WORDS.createFailed,
          ),
          "failed",
        );
        return false;
      }
    },
  };
}

/** The Points and hours row titles, raised for a row: "Merits ledger". */
export function ledgerTitle(words: PointWords): string {
  return words.points === "points"
    ? POINTS_LEDGER_WORDS.title
    : `${raised(words.points)} ledger`;
}

/** The three tools of Points and hours, by the view each opens. */
export type PointsToolView = "ledger" | "service-history" | "study-zones";

/**
 * Whether the viewer has a tab's tool, so the page draws its Tools section
 * only when there is a row to put in it.
 */
export function usePointsToolShown(view: PointsToolView): boolean {
  const permissions = useMyPermissions().data?.permissions;
  if (view === "ledger") return ledgerAccess(permissions).canView;
  if (view === "service-history") return canViewServiceHistory(permissions);
  // A reader sees the zones as facts (#2571), so the row is theirs too.
  return canSeeStudyZones(permissions);
}
