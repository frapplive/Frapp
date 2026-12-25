import { normalizeApiBaseUrl } from "@repo/api-sdk";

/**
 * This environment's API, for a request the new tree makes without the
 * session's client: an invite's link preview. The same default as the browser client
 * (`lib/providers/frapp-client-provider.tsx`).
 */
export function frappApiBaseUrl(): string {
  return normalizeApiBaseUrl(
    process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001",
  );
}
