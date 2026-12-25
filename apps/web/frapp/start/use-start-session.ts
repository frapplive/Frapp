"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getLiveSessionUser } from "@/lib/auth/rejected-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Known = {
  state: "checking" | "signed-out" | "signed-in" | "failed";
  user: User | null;
  /** The ask this answered. */
  ask: number | null;
};

/**
 * Who is signed in, on a page before the app: asked of Auth and not read from
 * the cookie (`getLiveSessionUser`, #3776), so a session Auth refuses never
 * goes round between here and sign-in. Signing in or out in another tab is
 * noticed here.
 */
export function useStartSession() {
  const [{ state, user, ask }, setKnown] = useState<Known>({
    state: "checking",
    user: null,
    ask: null,
  });
  const [asks, setAsks] = useState(0);
  const recheck = useCallback(() => setAsks((count) => count + 1), []);

  useEffect(() => {
    let live = true;
    getLiveSessionUser()
      .then((found) => {
        if (live)
          setKnown({
            state: found ? "signed-in" : "signed-out",
            user: found,
            ask: asks,
          });
      })
      .catch(() => {
        if (live) setKnown({ state: "failed", user: null, ask: asks });
      });
    return () => {
      live = false;
    };
  }, [asks]);

  const answered = state === "signed-in" || state === "signed-out";
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!answered) return;
    const { auth } = createSupabaseBrowserClient();
    const { data } = auth.onAuthStateChange((_event, session) => {
      if ((session?.user.id ?? null) !== userId) recheck();
    });
    return () => data.subscription.unsubscribe();
  }, [answered, userId, recheck]);

  return {
    state,
    userId,
    email: user?.email ?? null,
    recheck,
    /** It is being asked, for the first time or again. */
    asking: ask !== asks,
  };
}
