import { noteLinkOpened } from "@/lib/links/link-opened";
import { readSystemLink } from "@/lib/links/system-link";

/**
 * Rewrites a link the system opened the app with (#6050).
 *
 * A web dashboard address (`https://app.frapp.live/events?event=…`) opens
 * the phone screen the shared address table names, so a link from Notes,
 * Messages or Mail opens the same screen as on the web. A route of the app
 * before the flip (`frapp://event-details?id=…`, baked into every exported
 * `.ics` file; a check-in code's `/check-in`) opens where the flip map sends
 * it (`frapp/flip-map.ts`, #6460). Anything else passes through as it came:
 * the invite (`/join`), and the app's own links
 * (`lib/links/system-link.ts`). Each web link is recorded, with how much of it
 * opened (`lib/links/link-opened.ts`).
 *
 * expo-router calls this for every incoming URL, cold start and warm, and
 * awaits it, and a throw here can crash the app, so it never throws.
 */
export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string {
  try {
    const link = readSystemLink(path);
    if (link.web) noteLinkOpened({ ...link.web, cold: initial });
    return link.path;
  } catch {
    return path;
  }
}
