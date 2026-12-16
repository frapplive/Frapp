import { Suspense } from "react";
import {
  BillingRedirect,
  BillingWait,
} from "@/frapp/settings/billing-redirect";

/**
 * `/billing` in the new Frapp (#7918): no page of its own, it sends a
 * viewer to Plan and billing or to chat by their role, carrying a Stripe
 * return's `checkout`, as today's `/billing` does.
 */
export default function NewFrappBillingPage() {
  return (
    <Suspense fallback={<BillingWait />}>
      <BillingRedirect />
    </Suspense>
  );
}
