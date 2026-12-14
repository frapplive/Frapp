import type { BadgeKind } from "@/components/ui/badge";

/**
 * Chapter subscription state → the §5 badge kind that states it, never the
 * chapter accent (`writing.md` §5; pinned in `status-contrast.spec.ts`). This
 * file mapped member invoices too, until dues's front end was taken out
 * (Paul, 2026-12-14, #7928).
 *
 * All three non-active states lock paid operations — `subscriptionWriteState`
 * returns `REQUIRED` for `incomplete` just as it returns `CANCELED` and
 * `WRITE_LOCKED` for the other two — so the tone here is not reporting *whether*
 * writes are blocked. The `SubscriptionNotice` on each gated control does that.
 * What it reports is which kind of problem this is, and they are different
 * kinds: `past_due` and `canceled` are a working subscription that regressed,
 * which is the failure §5 gives danger to. `incomplete` is one that never
 * started — foundations §5's "pending", and the one state the chapter can
 * resolve itself without leaving the page, since `spec/ui/web-dashboard`'s
 * contract offers checkout only there. Painting a brand-new chapter's unstarted
 * setup in danger red would be the decorative use of a semantic hue §5 forbids.
 */
export function subscriptionStatusKind(
  status: string | null | undefined,
): BadgeKind {
  switch (status) {
    case "active":
      return "success";
    case "incomplete":
      return "warning";
    case "past_due":
    case "canceled":
      return "destructive";
    default:
      return "outline";
  }
}

/**
 * The subscription state as a person should read it.
 *
 * Stripe's tokens are snake_case, and CSS `capitalize` does not treat `_` as a
 * word boundary — so `past_due` under a `capitalize` class rendered as
 * "Past_due". These are Stripe's own states, read only by
 * web's billing panel, so they map to plain language once, here, rather than
 * in `STATUS_LABELS` (`writing.md` §5) or at each call site. Move them there if
 * mobile ever shows subscription state.
 */
export function subscriptionStatusLabel(
  status: string | null | undefined,
): string {
  switch (status) {
    case "active":
      return "Active";
    case "incomplete":
      return "Incomplete";
    case "past_due":
      return "Past due";
    case "canceled":
      return "Canceled";
    default:
      return "Unknown";
  }
}
