import { systemLinkPath } from "@/lib/links/new-frapp-link";
import { readRememberedNewFrapp } from "@/frapp/onboarding/join/new-frapp-memory";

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
 * On the new look (the phone's memory of it, `readRememberedNewFrapp`), a
 * link opens the new Frapp's screen straight (#8046): a channel, a thread,
 * a member, an event, a task, a prospect, an album, Profile's places
 * (`newFrappPathForSystemPath`). Anything it has no screen for, or a phone
 * on the previous look, gets today's path, with an event's, a task's, a
 * check-in's or minutes' route marked as arriving from outside
 * (`markLinkArrival`), so it hands on to the new Frapp once the account's
 * switch answers on (#7412), as today's own pushes never do.
 *
 * expo-router calls this for every incoming URL, cold start and warm, and
 * awaits it, and a throw here can crash the app, so it never throws.
 */
export async function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): Promise<string> {
  try {
    return systemLinkPath(path, await readRememberedNewFrapp());
  } catch {
    return path;
  }
}
