"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getLiveSessionUser } from "@/lib/auth/rejected-session";
import { signingOutHere } from "@/lib/auth/session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type JoinSessionState =
  "checking" | "signed-out" | "signed-in" | "failed";

/**
 * Who is signed in on a join page (Cutover 4.2, #6560): asked of Auth, not
 * read from the cookie (`getLiveSessionUser`, #3776), so a refused session
 * never loops between here and sign-in. A sign-in finished in another tab
 * (an email code typed there) is noticed here too, and so is a sign-out: the
 * tab stays on the page (`leaveWhenSignedOutElsewhere`), so the page has to
 * drop what it drew for the account. This tab's own sign-out is left to
 * whoever pressed it.
 */
export function useJoinSession() {
  const [state, setState] = useState<JoinSessionState>("checking");
  const [user, setUser] = useState<User | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    getLiveSessionUser()
      .then((found) => {
        if (!live) return;
        setUser(found);
        setState(found ? "signed-in" : "signed-out");
      })
      .catch(() => {
        if (live) setState("failed");
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" && state === "signed-out") {
        setAttempt((n) => n + 1);
      }
      if (event === "SIGNED_OUT" && !signingOutHere()) {
        setUser(null);
        setState((now) => (now === "signed-in" ? "signed-out" : now));
      }
    });
    return () => data.subscription.unsubscribe();
  }, [state]);

  /** Ask again: after a retry, or once this tab signed itself in. */
  const recheck = useCallback(() => {
    setState("checking");
    setAttempt((n) => n + 1);
  }, []);

  return { state, user, recheck };
}
