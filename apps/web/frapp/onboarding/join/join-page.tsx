"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { extractInviteTokenFromQuery } from "@repo/validation";
import { InviteFlow, JoinHolding } from "./invite-flow";
import { NoChapter } from "./no-chapter";

/**
 * `/join` in the new Frapp (Cutover 4.2, #6560): an invite's house when the
 * address carries one, otherwise the page for an account with no chapter
 * (or one here for another). Keyed by the invite, so opening another link
 * starts its house fresh.
 */
export function JoinPage() {
  return (
    <Suspense fallback={<JoinHolding />}>
      <JoinPageBody />
    </Suspense>
  );
}

function JoinPageBody() {
  const searchParams = useSearchParams();
  const token = extractInviteTokenFromQuery((key) => searchParams.get(key));
  return token ? <InviteFlow key={token} token={token} /> : <NoChapter />;
}
