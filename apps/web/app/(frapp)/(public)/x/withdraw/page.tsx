"use client";

import { WithdrawPage } from "@/frapp/recruitment/public/withdraw-page";

/**
 * Where a confirmation email's "Withdraw or delete my info" link lands, in
 * the new look (3G9, #7422). No account; the token rides the fragment.
 */
export default function Page() {
  return <WithdrawPage />;
}
