import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Emails a 6-digit sign-in code to `address` (#6134): GoTrue's Magic Link
 * template (Supabase's name for the sign-in code email) to a confirmed
 * address, its Confirm signup template to a new one, and either code signs in
 * through `EmailCodeStep`. Throws GoTrue's refusal.
 *
 * The one send behind sign-in's Email me a code and the invite card's
 * Continue with email. It names no `emailRedirectTo`: no Auth email carries a
 * link (#6136).
 */
export async function requestEmailCode(address: string): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const { error } = await supabase.auth.signInWithOtp({ email: address });
  if (error) throw error;
}
