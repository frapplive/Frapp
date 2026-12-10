import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ChapterBrandingSchema,
  NOTIFICATION_CATEGORIES,
  PERSONAL_SETTINGS_PAGES,
  PatchChapterConfigSchema,
} from "@repo/validation";
import { CHAPTER_VOCABULARY_KEYS } from "./chapter-tab";
import { MODULE_SETTINGS } from "./module-settings";
import {
  BUILT_SETTINGS_PAGES,
  SETTINGS_PAGES,
  searchSettingsPages,
  settingsPageById,
  settingsPageSections,
} from "./settings-pages";
import {
  SETTINGS_INDEX,
  moduleSettingId,
  settingEntryById,
  type SettingsPageId,
} from "./settings-search";

/**
 * The acceptance test of the new Settings (cutover 3F, #6456: "every
 * setting that exists today is findable"). It collects every setting key
 * the app stores, from the schemas that write them, and holds each to an
 * entry of the search index (`settings-search.ts`) that has a page among
 * the nineteen (`settings-pages.ts`) and that Search settings finds by its
 * own label. A key with no entry fails here until it gets one, or is named
 * below with why it is not a setting of the window.
 */

/** A key's entry in the search index. */
const KEY_ENTRY: Readonly<Record<string, string>> = {
  // PatchChapterConfigSchema
  org_archetype: "organization-type",
  vocabulary: "vocabulary",
  analytics_opt_out: "analytics",
  default_invite_role_id: "default-invite-role",
  birthday_channel_id: "birthday-posts",
  members_can_change_name: "member-names",
  // The service rules' "proof of hours" switch (`wf_hours_receipt`).
  workflows: "service-rules",
  "branding.greek_letters": "greek-letters",
  "branding.show_greek_letters": "greek-letters",
  "branding.short_name": "short-name",
  "branding.designation": "designation",
  "branding.school_short": "school-short",
  "branding.founded_at": "founded-year",
  "branding.colors": "accent",
  // Points' two words, one term (#6531).
  "vocabulary.point": "vocab-points",
  "vocabulary.points": "vocab-points",
  "points.adjustment_rate_limit_per_hour": "points-rules",
  "points.anomaly_threshold": "points-rules",
  "points.prediction_max_stake": "points-rules",
  "service.minutes_per_point": "service-rules",
  // UpdateUserSettingsDto
  quiet_hours_start: "quiet-hours",
  quiet_hours_end: "quiet-hours",
  quiet_hours_tz: "quiet-hours",
  read_receipts: "read-receipts",
  autoplay_gifs: "autoplay-gifs",
  // PERSONAL_SETTINGS_PAGES: each of today's pages, by a setting on it.
  "page.notifications": "quiet-hours",
  "page.chat": "chat-density",
  "page.apps": "linked-apps",
  "page.ai": "frapp-ai",
  "page.account": "sign-in",
  "page.blocked": "blocked-members",
  "page.invoices": "my-invoices",
  // NOTIFICATION_CATEGORIES: each its switch among the chapter's alerts.
  "alerts.events": "chapter-alerts",
  "alerts.points": "chapter-alerts",
  "alerts.billing": "chapter-alerts",
  "alerts.tasks": "chapter-alerts",
  "alerts.service": "chapter-alerts",
  "alerts.members": "chapter-alerts",
  "alerts.recap": "chapter-alerts",
  // ChapterDuesConfigSchema: Dues' amounts and plan (off for the beta).
  "dues.cadence": "dues-amounts",
  "dues.active_amount_cents": "dues-amounts",
  "dues.new_member_amount_cents": "dues-amounts",
  "dues.alumni_amount_cents": "dues-amounts",
  "dues.installments_allowed": "dues-amounts",
  "dues.installment_count": "dues-amounts",
  "dues.late_fee_cents": "dues-amounts",
  "dues.grace_days": "dues-amounts",
  "dues.scholarship_pool_cents": "dues-amounts",
};

/**
 * Keys that are not a setting of the window, each with why. A setting
 * about one thing stays on that thing (R12 rule 3).
 */
const NOT_IN_THE_WINDOW: Readonly<Record<string, string>> = {
  beta_config: "Frapp's own beta badge for a chapter; no screen sets it.",
  theme: "The new app is dark only until after the beta (MANIFEST).",
  status: "Your status stays on you: set from your menu and your profile.",
  status_expires_at: "Your status's end, set with it.",
  custom_status: "Your status line, set with your status.",
  custom_status_expires_at: "Your status line's end, set with it.",
  shape:
    "Appearance, opened from your menu until Settings holds it (#6456, 3F10).",
  desktop_app_windows: "Reported by the desktop app, never chosen.",
  desktop_app_mac: "Reported by the desktop app, never chosen.",
  desktop_app_version: "Reported by the desktop app, never chosen.",
  desktop_app_platform: "Reported by the desktop app, never chosen.",
};

/**
 * The pages whose new look isn't built yet, written out: each still lists
 * its settings, opening today's page. Each step of 3F moves its pages from
 * here to `BUILT_SETTINGS_PAGES`, and 3F10 empties it.
 */
const PENDING_PAGES: readonly SettingsPageId[] = [
  "linked-apps",
  "intelligence",
  "account",
  "billing",
  "chapter-chat",
  "calendar",
  "points-and-hours",
  "meetings",
  "resources",
  "recruitment",
  "chapter-intelligence",
  "logs",
  "reports",
];

/** A schema's own keys, through its optional and nullable wrappers. */
type Schema = { unwrap?: () => unknown; shape?: Record<string, unknown> };

function objectKeys(schema: unknown, prefix: string): string[] {
  let inner = schema as Schema;
  while (!inner.shape && inner.unwrap) inner = inner.unwrap() as Schema;
  return Object.keys(inner.shape ?? {}).map((key) => `${prefix}.${key}`);
}

/** Every key the app stores as a setting, from the schemas that write them. */
function everySettingKey(): string[] {
  const shape = PatchChapterConfigSchema.shape;
  const chapter = Object.keys(shape).flatMap((key) => {
    if (key === "enabled_modules") {
      return MODULE_SETTINGS.map((module) => `module.${module.key}`);
    }
    if (key === "dues") return objectKeys(shape.dues, "dues");
    if (key === "points") return objectKeys(shape.points, "points");
    if (key === "service") return objectKeys(shape.service, "service");
    if (key === "branding")
      return objectKeys(ChapterBrandingSchema, "branding");
    return [key];
  });
  const vocabulary = CHAPTER_VOCABULARY_KEYS.map((key) => `vocabulary.${key}`);
  const alerts = NOTIFICATION_CATEGORIES.map(
    (category) => `alerts.${category.key}`,
  );
  const pages = PERSONAL_SETTINGS_PAGES.map((page) => `page.${page.value}`);
  return [
    ...chapter,
    ...vocabulary,
    ...alerts,
    ...pages,
    ...userSettingsKeys(),
  ];
}

/** `PATCH /v1/settings`'s writable fields, as the API's contract states them. */
function userSettingsKeys(): string[] {
  const contract = JSON.parse(
    readFileSync(
      path.resolve(__dirname, "../../../apps/api/openapi.json"),
      "utf8",
    ),
  ) as {
    components: {
      schemas: Record<string, { properties: Record<string, unknown> }>;
    };
  };
  return Object.keys(
    contract.components.schemas.UpdateUserSettingsDto!.properties,
  );
}

/** The entry that holds a key, by its name or its family. */
function entryIdFor(key: string): string | undefined {
  if (key in KEY_ENTRY) return KEY_ENTRY[key];
  const [family, name] = key.split(".");
  if (family === "module") return moduleSettingId(name!);
  if (family === "vocabulary") return `vocab-${name}`;
  return undefined;
}

const KEYS = everySettingKey();
const EVERYONE = {
  newSettings: true,
  permissions: ["*"],
  aiAvailable: true,
  isModuleEnabled: () => true,
};

describe("every setting has a home in the new Settings", () => {
  it("collects the keys", () => {
    expect(KEYS.length).toBeGreaterThan(50);
    expect(KEYS).toContain("read_receipts");
    expect(KEYS).toContain("branding.founded_at");
  });

  it.each(KEYS)("%s has a page, or is named with why not", (key) => {
    const id = entryIdFor(key);
    if (key in NOT_IN_THE_WINDOW) {
      expect(id, `${key} is both named and homed`).toBeUndefined();
      return;
    }
    const entry = settingEntryById(id);
    expect(entry, `${key} has no entry in settings-search.ts`).toBeDefined();
    expect(settingsPageById(entry!.home.page)).toBeDefined();
  });

  it.each(Object.keys(NOT_IN_THE_WINDOW))("%s is still a key", (key) => {
    expect(KEYS).toContain(key);
  });

  it.each(SETTINGS_INDEX.map((entry) => [entry.id, entry] as const))(
    "%s lives on a page that has it, and its tab is one of the page's",
    (_id, entry) => {
      const page = settingsPageById(entry.home.page);
      expect(page.area).toBe(entry.area);
      if (entry.home.tab) {
        expect(page.tabs?.map((tab) => tab.id)).toContain(entry.home.tab);
      } else {
        expect(page.tabs ?? []).toEqual([]);
      }
    },
  );

  it.each(SETTINGS_INDEX.map((entry) => [entry.id, entry] as const))(
    "%s is found by its own name",
    (_id, entry) => {
      const found = searchSettingsPages(entry.label, EVERYONE).flatMap(
        (group) => group.matches,
      );
      // Plan and billing's dues rows are off for the beta, as their module is.
      if (entry.module === "dues" || entry.betaModule === "dues") return;
      expect(found.map((match) => match.entry.id)).toContain(entry.id);
    },
  );

  it("names every page once, as built or not built", () => {
    expect([...PENDING_PAGES, ...BUILT_SETTINGS_PAGES].sort()).toEqual(
      SETTINGS_PAGES.map((page) => page.id).sort(),
    );
  });

  it.each(PENDING_PAGES)(
    "%s, not built yet, has a row that opens somewhere on each app",
    (id) => {
      const page = settingsPageById(id);
      for (const platform of ["web", "phone"] as const) {
        const rows = settingsPageSections(page, { ...EVERYONE, platform })
          .flatMap((section) => section.entries)
          .filter((entry) => platform === "phone" || entry.web);
        // Your own Frapp Intelligence needs the server's AI, as its rows do.
        expect(rows.length, `${id} on ${platform}`).toBeGreaterThan(0);
      }
    },
  );

  it("puts a setting on every page", () => {
    const homed = new Set(SETTINGS_INDEX.map((entry) => entry.home.page));
    expect(SETTINGS_PAGES.filter((page) => !homed.has(page.id))).toEqual([]);
  });
});
