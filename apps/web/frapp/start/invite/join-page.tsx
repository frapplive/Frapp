"use client";

import { useSearchParams } from "@repo/ui/web/page-move";
import { Suspense, type ReactNode } from "react";
import { extractInviteTokenFromQuery } from "@repo/validation";
import { InviteFlow } from "./invite-flow";

/**
 * `/join`: an invite's own house, or Find your chapter (`find`) for someone
 * without one. Keyed by the invite, so another link starts afresh.
 */
export function JoinPage({ find }: { find: ReactNode }) {
  return (
    <Suspense>
      <Opened find={find} />
    </Suspense>
  );
}

function Opened({ find }: { find: ReactNode }) {
  const search = useSearchParams();
  const token = extractInviteTokenFromQuery((key) => search.get(key));
  return token ? <InviteFlow key={token} token={token} /> : find;
}
