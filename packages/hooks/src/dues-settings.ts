import {
  LOCKED_WORDS,
  can,
  isBetaOffModule,
  type ChapterDuesConfig,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import { useOrgConfig, usePatchOrgConfig } from "./use-org-config";
import { useMyPermissions } from "./use-user";
import { useSemesterPledgeTerm } from "./semester-draft";

/**
 * Plan and billing's Dues (#7900): the chapter's dues config, today's
 * Settings › Dues (`apps/web/components/settings/settings-dues-tab.tsx`)
 * drawn in the new Settings on web (`apps/web/frapp/settings/billing-dues.tsx`)
 * and the phone (`apps/mobile/frapp/settings/billing-dues.tsx`). The same
 * fields and words: amounts typed in dollars and stored in cents, grace days
 * and the installment count whole numbers. Unlike today's tab, each box
 * refuses what the API would (an amount past its column's ceiling), and the
 * counts are held to a year of grace and 24 installments. Each saves on its own,
 * as every new Settings control does, sending the whole dues object the
 * config PATCH takes.
 *
 * The read is `GET /v1/chapters/:id/config` (`chapter-config:view`), the
 * write its PATCH (`chapter-config:manage`), so a viewer without the read
 * gets no section and one without the write reads the values as facts.
 * Dues is off for the beta (`isBetaOffModule("dues")`): while it is, the
 * section still reads, every value a fact.
 */

export type DuesCadence = ChapterDuesConfig["cadence"];

export type DuesAmountKey =
  | "active_amount_cents"
  | "new_member_amount_cents"
  | "alumni_amount_cents"
  | "late_fee_cents"
  | "scholarship_pool_cents";

export const DUES_WORDS = {
  title: "Dues",
  cadence: "Cadence",
  amounts: "Amounts",
  grace: "Grace period",
  days: "days",
  installments: "Allow installments",
  installmentCount: "Number of installments",
  offForBeta: "Dues is off during the beta",
  needsAmount: "Enter an amount, like 425 or 42.50",
  saveFailed: "Couldn't save dues",
  loadFailed: "Couldn't load dues",
  loading: "Loading dues",
} as const;

export const DUES_CADENCE_OPTIONS: ReadonlyArray<{
  value: DuesCadence;
  label: string;
}> = [
  { value: "monthly", label: "Monthly" },
  { value: "per_semester", label: "Per semester" },
  { value: "per_quarter", label: "Per quarter" },
];

/** The amounts in today's order, the pledge term naming its own. */
export function duesAmountFields(
  pledgeTerm: string,
): ReadonlyArray<{ key: DuesAmountKey; label: string }> {
  return [
    { key: "active_amount_cents", label: "Active member dues" },
    { key: "new_member_amount_cents", label: `${pledgeTerm} dues` },
    { key: "alumni_amount_cents", label: "Alumni dues" },
    { key: "late_fee_cents", label: "Late fee" },
    { key: "scholarship_pool_cents", label: "Scholarship pool" },
  ];
}

/** The API's defaults for a chapter that never set dues (today's fallback). */
export const DUES_DEFAULTS: ChapterDuesConfig = {
  cadence: "per_semester",
  active_amount_cents: 0,
  new_member_amount_cents: 0,
  alumni_amount_cents: 0,
  installments_allowed: false,
  installment_count: 1,
  late_fee_cents: 0,
  grace_days: 7,
  scholarship_pool_cents: 0,
};

/** The API's ceiling on an amount (`INVOICE_AMOUNT_MAX_CENTS`). */
export const DUES_AMOUNT_MAX_CENTS = 99_999_999;

/** The scholarship pool's ceiling: the API caps it at `INT4_MAX`, not the invoice ceiling. */
const SCHOLARSHIP_POOL_MAX_CENTS = 2_147_483_647;

/** The ceiling the config DTO puts on each amount. */
export function duesAmountMaxCents(key: DuesAmountKey): number {
  return key === "scholarship_pool_cents"
    ? SCHOLARSHIP_POOL_MAX_CENTS
    : DUES_AMOUNT_MAX_CENTS;
}

/** Bounds of the two counts, as the boxes take them. */
export const DUES_COUNT_BOUNDS = {
  grace_days: { min: 0, max: 365 },
  installment_count: { min: 1, max: 24 },
} as const;

/** What an amount's box takes while typing: dollars, up to two decimals. */
const DOLLAR_DRAFT = /^\$?[\d,]*(?:\.\d{0,2})?$/;

export function acceptsDollars(draft: string): boolean {
  return DOLLAR_DRAFT.test(draft.trim());
}

/** `"425"` for 42500, `"42.50"` for 4250: what an amount's box shows. */
export function dollarsDraft(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/** `"$425"` for 42500: an amount as a fact. */
export function dollarsFact(cents: number): string {
  return `$${dollarsDraft(cents)}`;
}

/**
 * Whole cents for dollars typed ("25", "$42.50", "1,200"), or `null` when it
 * isn't an amount or passes `maxCents`. The one parser for typed dollars:
 * dues' amounts and a new invoice's (`invoiceAmountCents`) both read it.
 */
export function parseDollars(
  draft: string,
  maxCents: number = DUES_AMOUNT_MAX_CENTS,
): number | null {
  const trimmed = draft.trim().replace(/^\$/, "").replace(/[,\s]/g, "");
  if (trimmed === "" || trimmed === "." || !DOLLAR_DRAFT.test(trimmed)) {
    return null;
  }
  const cents = Math.round(Number(trimmed) * 100);
  return cents > maxCents ? null : cents;
}

/** Who reads and who changes dues, from the config routes' keys. */
export function duesAccess(permissions: readonly string[] | null | undefined): {
  reads: boolean;
  manages: boolean;
} {
  const granted = permissions ?? [];
  return {
    reads: can("chapter-config:view", granted),
    manages: can("chapter-config:manage", granted),
  };
}

/**
 * Why the viewer can't change dues, or `false` when they can: the beta
 * comes first, since nobody can while it is off.
 */
export function duesLocked(
  access: { manages: boolean },
  duesOn: boolean,
): string | false {
  if (!duesOn) return DUES_WORDS.offForBeta;
  return access.manages ? false : LOCKED_WORDS.why;
}

/** The section's reads and saves; web and the phone draw it alike. */
export function useDuesSettings() {
  const granted = useMyPermissions().data?.permissions;
  const access = duesAccess(granted as string[] | undefined);
  const duesOn = !isBetaOffModule("dues");
  const query = useOrgConfig({ enabled: access.reads });
  const patch = usePatchOrgConfig();
  const pledgeTerm = useSemesterPledgeTerm();
  const dues = query.data?.dues ?? DUES_DEFAULTS;
  const save = async (
    change: Partial<ChapterDuesConfig>,
  ): Promise<true | string> => {
    try {
      await patch.mutateAsync({ dues: { ...dues, ...change } });
      return true;
    } catch (error) {
      return errorCopy(error, DUES_WORDS.saveFailed);
    }
  };
  return {
    access,
    duesOn,
    query,
    dues,
    pledgeTerm,
    pending: patch.isPending,
    locked: duesLocked(access, duesOn),
    save,
    /** An amount as typed; the check has already refused what isn't one. */
    saveAmount: (key: DuesAmountKey, typed: string) => {
      const cents = parseDollars(typed, duesAmountMaxCents(key));
      return cents === null
        ? Promise.resolve<true | string>(DUES_WORDS.needsAmount)
        : save({ [key]: cents });
    },
  };
}
