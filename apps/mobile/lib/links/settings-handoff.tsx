import type { ComponentType } from "react";
import { useLocalSearchParams } from "expo-router";
import {
  CHAT_REPORTS_HOME,
  oldPhoneSettingsLink,
  type OldPhoneSettingsRoute,
  type OldSettingsLink,
} from "@repo/hooks/settings-old-links";
import {
  PLACE_PATHS,
  SHELL_PATHS,
  settingsPageRoute,
} from "@/frapp/shell/places";
import {
  CHAT_REPORTS_SCREEN,
  FALLBACK_SCREEN_PARAM,
} from "@/lib/notifications/targets";
import { arrivedByLink, type Handoff } from "./link-arrival";
import { useLinkHandoff } from "./link-handoff";

/**
 * Today's settings routes hand an arrival from outside (a link, a tapped
 * push) to the new Settings once the account's switch answers on (3F10,
 * #7452), as Calendar's routes do (`link-arrival.ts`): each opens its page
 * (`settingsPageRoute`), or its list for a route that is one. A page not
 * built yet, or a route naming something only today's screen opens (one
 * channel's settings), keeps today's screen (`@repo/hooks/settings-old-links`).
 * Today's own pushes never carry the mark, so a member in today's app stays
 * in it.
 */

type RouteParams = Record<string, string | string[] | undefined>;

/** A route's params as plain strings, a repeated one by its first. */
function plain(params: RouteParams): Record<string, string> {
  return Object.fromEntries(
    Object.entries(params).flatMap(([key, value]) => {
      const one = Array.isArray(value) ? value[0] : value;
      return one === undefined ? [] : [[key, one]];
    }),
  );
}

/** An old link's place in the new tree, or `null` for today's screen. */
function pathOf(link: OldSettingsLink): string | null {
  if (link.to === "today") return null;
  if (link.to === "group") {
    return link.area === "chapter"
      ? PLACE_PATHS.chapterSettings
      : SHELL_PATHS.settings;
  }
  return settingsPageRoute(
    { id: link.home.page },
    { tab: link.home.tab, view: link.home.view, item: link.item },
  );
}

/** Where an old settings route hands off to. */
export function settingsHandoff(
  route: OldPhoneSettingsRoute,
  params: RouteParams,
): Handoff | null {
  const path = pathOf(oldPhoneSettingsLink(route, plain(params)));
  return path ? { path, subject: null } : null;
}

/**
 * The notification list's arrivals: a new report's push (`chat_reports`,
 * carried as `?screen=` on the fallback list, `lib/notifications/targets.ts`)
 * opens the report queue; anything else keeps today's list.
 */
export function notificationsHandoff(params: RouteParams): Handoff | null {
  if (plain(params)[FALLBACK_SCREEN_PARAM] !== CHAT_REPORTS_SCREEN) return null;
  const path = pathOf({ to: "page", home: CHAT_REPORTS_HOME });
  return path ? { path, subject: null } : null;
}

/**
 * Today's screen behind the hand-off: nothing while the switch is read or
 * the hand-off runs, else the screen as it was.
 */
function withHandoff<P extends object>(
  handoffFor: (params: RouteParams) => Handoff | null,
  Screen: ComponentType<P>,
): ComponentType<P> {
  function Handed(props: P) {
    const params: RouteParams = useLocalSearchParams();
    const held = useLinkHandoff(handoffFor(params), arrivedByLink(params.from));
    return held ? null : <Screen {...props} />;
  }
  Handed.displayName = `Handed(${Screen.displayName ?? Screen.name})`;
  return Handed;
}

/** A settings route of today's app, handing an arrival from outside to its page. */
export function withSettingsHandoff<P extends object>(
  route: OldPhoneSettingsRoute,
  Screen: ComponentType<P>,
): ComponentType<P> {
  return withHandoff((params) => settingsHandoff(route, params), Screen);
}

/** Today's notification list, handing a new report's push to the queue. */
export function withNotificationsHandoff<P extends object>(
  Screen: ComponentType<P>,
): ComponentType<P> {
  return withHandoff(notificationsHandoff, Screen);
}
