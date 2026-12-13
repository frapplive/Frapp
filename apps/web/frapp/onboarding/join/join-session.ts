"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { getLiveSessionUser } from "@/lib/auth/rejected-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type JoinSessionState =
  "checking" | "signed-out" | "signed-in" | "failed";

/**
 * Who is signed in on a join page (Cutover 4.2, #6560): asked of Auth, not
 * read from the cookie (`getLiveSessionUser`, #3776), so a refused session
 * never loops between here and sign-in. A sign-in finished in another tab
 * (an email code typed there) is noticed here too.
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

/** Which provider gave the account its name, for "From your Apple account". */
export function signInProviderOf(user: User | null): "apple" | "google" | null {
  const provider = user?.app_metadata?.provider;
  return provider === "apple" || provider === "google" ? provider : null;
}
