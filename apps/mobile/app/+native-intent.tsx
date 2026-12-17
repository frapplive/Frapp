import { systemLinkPath } from "@/lib/links/system-link";

/**
 * Rewrites a link the system opened the app with (#6050).
 *
 * A web dashboard address (`https://app.frapp.live/events?event=…`) opens
 * the phone screen the shared address table names, so a link from Notes,
 * Messages or Mail opens the same screen as on the web. A bid's link
 * (`/bid#<token>`) and the paper bid's confirm (`/recruitment/confirm#…`)
 * open the bid screen with the token as a param (Cutover 4.3 #6561): the
 * fragment that carries it on the web is no route param here. A route of
 * the app before the flip (`frapp://event-details?id=…`, baked into every
 * exported `.ics` file; a check-in code's `/check-in`) opens where the flip
 * map sends it (`frapp/flip-map.ts`, #6460). Anything else passes through
 * as it came: the invite (`/join`), and the app's own links
 * (`lib/links/system-link.ts`).
 *
 * expo-router calls this for every incoming URL, cold start and warm, and
 * awaits it, and a throw here can crash the app, so it never throws.
 */
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  try {
    return systemLinkPath(path);
  } catch {
    return path;
  }
}
