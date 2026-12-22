import { ONE_SHOT_ADDRESS_PARAMS } from "@repo/validation";
/**
 * Where the officer tools live on web: inside Chapter settings, on the page
 * of the module each belongs to (#3837).
 *
 * Chat admin, Discord import, Study zones and Reports each had a full-width
 * route of their own, and opening one from Chapter settings dropped the rail
 * and brought chat back beside it (Paul, 2026-11-12: "I DO NOT WANT" that,
 * "phase those out"). Their old routes only redirect here now, so anything
 * that links to a tool links to one of these instead of bouncing through the
 * redirect.
 */

/**
 * A module's page in Chapter settings, or a page one of its rows opens
 * (`?page=`, #6030): a tool, a goal, a rule's own page or one permission's
 * Who can.
 */
export function moduleSettingsHref(
  moduleKey: string,
  page: string | null = null,
): string {
  const base = `/settings?tab=${encodeURIComponent(moduleKey)}`;
  return page ? `${base}&page=${encodeURIComponent(page)}` : base;
}

/** The Chat module page: its switch, its tools and who can. */
export const CHAT_MODULE_SETTINGS_PATH = moduleSettingsHref("chat");

/**
 * Chat admin, opened from the Chat page's row: channels and categories, the
 * chat background and the report queue.
 */
export const CHAT_SETTINGS_PATH = moduleSettingsHref("chat", "chat-admin");

/**
 * The pages a channel's rows open (#6031), each with a way back to the
 * channel: one question of its access, its pins, the reports filed in it.
 */
export const CHANNEL_SETTINGS_PAGES = [
  "see",
  "post",
  "pins",
  "reports",
] as const;
export type ChannelSettingsPage = (typeof CHANNEL_SETTINGS_PAGES)[number];

/**
 * One channel's own settings, opened from Chat admin, or one of its pages:
 * `?page=` names the page, Chat admin's or the channel's, and `&channel=`
 * the channel.
 */
export function channelSettingsPath(
  channelId: string,
  page: ChannelSettingsPage | null = null,
): string {
  return `${moduleSettingsHref("chat", page ?? "chat-admin")}&channel=${encodeURIComponent(channelId)}`;
}

/**
 * A channel's settings with its Description field focused: a channel start's
 * "Add a description" opens it (#6031), so the officer lands where it sent
 * them. Any other way in focuses nothing.
 */
export const FOCUS_DESCRIPTION_PARAM = ONE_SHOT_ADDRESS_PARAMS.focus;
export function channelDescriptionPath(channelId: string): string {
  return `${channelSettingsPath(channelId)}&${FOCUS_DESCRIPTION_PARAM}=description`;
}

/**
 * The pages Chat admin's own rows open (#6031): the chapter's chat
 * background and the whole report queue.
 */
export const CHAT_SETTINGS_PAGES = ["background", "reports"] as const;
export type ChatSettingsPage = (typeof CHAT_SETTINGS_PAGES)[number];

/** One of Chat admin's own pages. */
export function chatSettingsPagePath(page: ChatSettingsPage): string {
  return moduleSettingsHref("chat", page);
}

/** The report queue, where a new-report notification lands. */
export const CHAT_REPORTS_SETTINGS_PATH = chatSettingsPagePath("reports");

/** `?tool=` value that opens Discord import in place of the Chat page. */
const DISCORD_IMPORT_TOOL = "discord-import";

/** Discord import, opened in place of the Chat page. */
export const DISCORD_IMPORT_SETTINGS_PATH = `${CHAT_MODULE_SETTINGS_PATH}&tool=${DISCORD_IMPORT_TOOL}`;

/** The export form, opened from the Reports page's row. */
export const REPORTS_SETTINGS_PATH = moduleSettingsHref("reports", "reports");

/** The chapter's points ledger (#5950), opened from the Points page's row. */
export const POINTS_SETTINGS_PATH = moduleSettingsHref(
  "points",
  "points-ledger",
);

/** The zone list, opened from the Study zones page's row. */
export const STUDY_ZONES_SETTINGS_PATH = moduleSettingsHref(
  "geofences",
  "study-zones",
);
