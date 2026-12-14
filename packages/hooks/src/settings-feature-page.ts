import { MODULE_ALWAYS_ON, isBetaOffModule } from "@repo/validation";
import { moduleSettingsFor, type ModuleSettings } from "./module-settings";
import {
  MODULE_HOMES,
  type SettingsPageId,
  type SettingsTabId,
} from "./settings-search";
import { settingsPageById, type SettingsPage } from "./settings-pages";

/**
 * A feature page of the new Settings (3F7, #7449; R12Chapter, R12Phones):
 * one of the seven pages named for a place in the sidebar, a tab for each
 * module it holds, and on each tab the same sections in the same order:
 * the module's switch, Rules, Goal, Tools and Who can. Web's window and the
 * phone's screen both draw from this model, so the two can't drift.
 *
 * A tab's module comes from where search says the module lives
 * (`MODULE_HOMES`), so a module moved to another page moves here too.
 */

/** A feature page's tab, or the page itself on a page with none. */
export type FeatureTab = {
  /** Absent on a page with no tabs (Meetings). */
  id?: SettingsTabId;
  title: string;
  /** The module this tab switches and whose Who can it lists, if any. */
  module?: ModuleSettings;
};

/** The sections every tab draws, in R12Chapter's order. */
export const FEATURE_SECTIONS = [
  "switch",
  "rules",
  "goal",
  "tools",
  "whoCan",
] as const;

export type FeatureSection = (typeof FEATURE_SECTIONS)[number];

/** The words of a feature page, the same on web and the phone. */
export const FEATURE_PAGE_WORDS = {
  /** The tabs' accessible name. */
  tabs: (page: string) => `${page} tabs`,
  sections: {
    rules: "Rules",
    goal: "Goal",
    tools: "Tools",
    whoCan: "Who can",
  } satisfies Record<Exclude<FeatureSection, "switch">, string>,
  on: "On",
  off: "Off",
  alwaysOn: MODULE_ALWAYS_ON,
  /** The lock's word on the switch, for a viewer who can't turn it. */
  cantSwitch: "Your role can't switch modules on or off",
  /** Under a switch that is off: what turning it on brings back. */
  offLine: (offNote: string) =>
    `${offNote} Turning it on brings everything back; nothing was deleted.`,
  switchFailed: (label: string, on: boolean) =>
    `Couldn't turn ${label} ${on ? "on" : "off"}. Try again in a moment.`,
  back: "Back",
} as const;

/** The module whose home is this page and tab, if one is. */
function moduleAt(
  page: SettingsPageId,
  tab: SettingsTabId | undefined,
): ModuleSettings | undefined {
  const key = Object.entries(MODULE_HOMES).find(
    ([, home]) => home.page === page && home.tab === tab,
  )?.[0];
  if (!key || isBetaOffModule(key)) return undefined;
  return moduleSettingsFor(key);
}

/** A feature page's tabs, each with its module; one untitled tab on a page with none. */
export function featureTabs(page: SettingsPage): FeatureTab[] {
  if (!page.tabs) {
    return [{ title: page.title, module: moduleAt(page.id, undefined) }];
  }
  return page.tabs.map((tab) => ({
    id: tab.id,
    title: tab.title,
    module: moduleAt(page.id, tab.id),
  }));
}

/** The tab a `?tab=` value names on this page, else its first. */
export function featureTabFrom(
  page: SettingsPage,
  value: string | string[] | null | undefined,
): FeatureTab {
  const tabs = featureTabs(page);
  return tabs.find((tab) => tab.id === value) ?? tabs[0]!;
}

/** A feature page by id: the window and the screen open it by this. */
export function featurePage(id: SettingsPageId): SettingsPage {
  return settingsPageById(id);
}

/**
 * What the switch row says under its label: nothing while it's on, the off
 * line while it's off. A viewer whose role can't turn it sees the switch as
 * a fact with a lock whose word is `cantSwitch` (Paul, 2026-12-14), not a
 * sentence here.
 */
export function featureSwitchLine(
  module: Pick<ModuleSettings, "alwaysOn" | "offNote">,
  on: boolean,
): string | undefined {
  if (module.alwaysOn || on) return undefined;
  return FEATURE_PAGE_WORDS.offLine(module.offNote);
}

/**
 * Whether a tab draws the sections past its switch: a module that is off
 * shows only its switch and what turning it on adds (#7167's rule).
 */
export function featureTabOpen(tab: FeatureTab, on: boolean): boolean {
  return !tab.module || tab.module.alwaysOn || on;
}

/**
 * Settings › Chapter › Chat's own words (3F7, #7449), on web and the phone:
 * chat admin moved here (channels, the report queue), with Birthday posts and
 * Discord import beside them.
 */
export const CHAPTER_CHAT_WORDS = {
  channels: "Channels",
  channelCount: (count: number) =>
    count === 1 ? "1 channel" : `${count.toLocaleString("en-US")} channels`,
  /** Over the list: a channel's own settings stay on the channel (R12 rule 3). */
  channelsLine:
    "A channel's own settings open where they are today, until they're rebuilt.",
  channelsFailed: "Couldn't load the channels.",
  noChannels: "No channels yet.",
  newChannel: "New channel",
  reports: "Reports",
  openReports: (count: number) =>
    count === 0 ? "None open" : `${count.toLocaleString("en-US")} open`,
  reportStatus: "Report status",
  reported: (age: string) => `Reported ${age}`,
  markReviewed: "Mark reviewed",
  dismiss: "Dismiss",
  markActioned: "Mark actioned",
  remove: "Remove",
  discordImport: "Discord import",
  /** The import's view, opened from its row (P3HDiscord, #7697). */
  discordImportTitle: "Import from Discord",
  /** The phone's Discord import row: the import runs on the web. */
  onWeb: "On the web",
  birthdayFailed: "Couldn't load the channels.",
} as const;
