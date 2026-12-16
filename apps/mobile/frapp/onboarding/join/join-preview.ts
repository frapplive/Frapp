import { useEffect } from "react";
import { useNewFrappPreview } from "@repo/hooks";
import { useAuthSession } from "@/lib/auth-session";
import {
  latchJoinFlow,
  useNewFrappMemory,
  useRememberPreviewAnswer,
} from "./new-frapp-memory";

export {
  endJoinFlow,
  hydrateRememberedNewFrapp,
  rememberNewFrapp,
  resetJoinPreviewForTests,
  useRememberPreviewAnswer,
} from "./new-frapp-memory";

/**
 * Whether joining opens in the new Frapp on this phone (Cutover 4.2, #6560).
 *
 * Signed in, the account's preview switch says, as it does for every new
 * screen. Signed out there is no account to ask, yet an invite's house shows
 * before sign-in, so the phone remembers the switch's last answer on this
 * device: web's `frapp_new` cookie does the same job there. It is written
 * whenever a signed-in read answers (here, and in the new Frapp's layout,
 * `app/(app)/(frapp)/x/_layout.tsx`), so turning the switch off forgets it.
 * Unlike web's cookie it is kept across a sign-out: a phone is one person's,
 * and a tester who signs out to try an invite should see the new one.
 *
 * Once the flow has opened in the new Frapp it stays there for the rest of
 * the run (`latched`), as web's standalone gate decides once per visit: a
 * brand-new account signs in halfway, and its own answer (the new look by
 * default since #8023, but a read that fails, or an account that picked the
 * previous look, reads off) must not throw it back to today's join between
 * two steps. The latch ends
 * when the flow does (`endJoinFlow`), at the chapter.
 */
export type JoinPreview = "hold" | "new" | "today";

/** The rule, pure. */
export function joinPreviewOf(input: {
  status: "hydrating" | "authenticated" | "unauthenticated";
  /** The account's switch: unread (`pending`), or its answer. */
  account: { pending: boolean; on: boolean };
  /** The device's memory: null until read. */
  remembered: boolean | null;
  latched: boolean;
}): JoinPreview {
  if (input.latched) return "new";
  if (input.status === "hydrating") return "hold";
  if (input.status === "authenticated") {
    if (input.account.pending) return "hold";
    return input.account.on ? "new" : "today";
  }
  if (input.remembered === null) return "hold";
  return input.remembered ? "new" : "today";
}

/** Whether joining opens in the new Frapp: `hold` while that isn't known. */
export function useJoinPreview({
  enabled = true,
  latch = true,
}: {
  enabled?: boolean;
  /** Whether a `new` answer here latches the flow (`latchesJoinFlow` in `join-paths.ts`). */
  latch?: boolean;
} = {}): JoinPreview {
  const { status } = useAuthSession();
  const signedIn = status === "authenticated";
  const preview = useNewFrappPreview({ enabled: enabled && signedIn });
  useRememberPreviewAnswer(preview);
  const { remembered, latched } = useNewFrappMemory();
  const decided = joinPreviewOf({
    status,
    account: {
      // A read paused offline answers today's join rather than holding.
      pending: preview.isPending && preview.fetchStatus !== "paused",
      on: preview.data?.on === true,
    },
    remembered,
    latched,
  });
  const answer = enabled ? decided : "today";
  useEffect(() => {
    if (latch && answer === "new") latchJoinFlow();
  }, [answer, latch]);
  return answer;
}
