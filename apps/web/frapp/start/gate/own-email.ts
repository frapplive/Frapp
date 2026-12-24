import { useCurrentUser } from "@repo/hooks";

/** The address signed in with, from the read the app's gate has made. */
export function useOwnEmail(): string | null {
  const { data } = useCurrentUser();
  return (data as { email?: string | null } | undefined)?.email ?? null;
}
