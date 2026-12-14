import { markLinkArrival } from "@/lib/links/link-arrival";
import { systemPathForWebLink } from "@/lib/links/web-address-link";
import { bidPathForLink } from "@/frapp/onboarding/bid/bid-link";

/**
 * Rewrites a link the system opened the app with (#6050).
 *
 * A web dashboard address (`https://app.frapp.live/events?event=…`) becomes
 * the phone screen the shared table names (`lib/links/web-address-link.ts`),
 * so a link from Notes, Messages or Mail opens the same screen as on the web.
 * Anything else passes through as it came: the invite (`/join`), the
 * check-in code (`/check-in`), and the app's own `frapp://` links, which
 * already name phone routes.
 *
 * A bid's link (`/bid#<token>`) and the paper bid's confirm
 * (`/recruitment/confirm#<token>`) open the new Frapp's bid screen with the
 * token as a param (`bidPathForLink`, Cutover 4.3 #6561): the fragment that
 * carries it on the web is no route param here.
 *
 * An event's or a check-in's route is marked as arriving from outside
 * (`markLinkArrival`), so it opens the new Frapp's event page for an account
 * whose preview switch answers on (#7412), as today's own pushes never do.
 *
 * expo-router calls this for every incoming URL, cold start and warm, and a
 * throw here can crash the app, so it never throws.
 */
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  try {
    const bid = bidPathForLink(path);
    if (bid) return bid;
    return markLinkArrival(systemPathForWebLink(path) ?? path);
  } catch {
    return path;
  }
}
