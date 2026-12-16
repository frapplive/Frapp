import type { ComponentType } from "react";
import { useLocalSearchParams } from "expo-router";
import {
  CHAT_REPORTS_HOME,
  oldPhoneSettingsLink,
  type OldPhoneSettingsRoute,
} from "@repo/hooks/settings-old-links";
import { channelDetailsPath, oldSettingsLinkPath } from "@/frapp/shell/places";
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
 * built yet, or a route naming something only today's screen reads (a
 * sign-in's return), keeps today's screen (`@repo/hooks/settings-old-links`).
 * One channel's settings opens that channel's details (#7899), where the
 * new look changes a channel (#6450). Today's own pushes never carry the
 * mark, so a member in today's app stays in it.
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

/** Where an old settings route hands off to. */
export function settingsHandoff(
  route: OldPhoneSettingsRoute,
  params: RouteParams,
): Handoff | null {
  if (route === CHANNEL_SETTINGS_ROUTE) return channelSettingsHandoff(params);
  const path = oldSettingsLinkPath(oldPhoneSettingsLink(route, plain(params)));
  return path ? { path, subject: null } : null;
}

/** Today's one channel's settings (#6031). */
const CHANNEL_SETTINGS_ROUTE = "/channel-settings";

/**
 * One channel's settings (`?channelId=`) opens that channel's details
 * (`channelDetailsPath`). Today's `focus=description` is a one-shot mark
 * only today's channel start mints, so it is read and dropped: the new
 * details screen edits the description in place.
 */
function channelSettingsHandoff(params: RouteParams): Handoff | null {
  const channelId = plain(params).channelId;
  return channelId
    ? { path: channelDetailsPath(channelId), subject: null }
    : null;
}

/**
 * The notification list's arrivals: a new report's push (`chat_reports`,
 * carried as `?screen=` on the fallback list, `lib/notifications/targets.ts`)
 * opens the report queue; anything else keeps today's list.
 */
export function notificationsHandoff(params: RouteParams): Handoff | null {
  if (plain(params)[FALLBACK_SCREEN_PARAM] !== CHAT_REPORTS_SCREEN) return null;
  const path = oldSettingsLinkPath({ to: "page", home: CHAT_REPORTS_HOME });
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
