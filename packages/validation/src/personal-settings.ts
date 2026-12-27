/**
 * The member's own Settings (web `/preferences`, the phone's Settings screen),
 * so the two apps draw the same pages, in the same order, under the same
 * words (#6032, epic #5964). Web's rail lists these pages; the phone's first
 * screen lists them as rows, each pushing its page.
 *
 * Two groups, by where a setting is stored. "My account" follows the member
 * into every chapter, apart from the alert switches on Notifications, which
 * sit there because that is where a member looks for them (Slack keeps the
 * level and the schedule on one Notifications page) and carry their own
 * chapter heading. "In <chapter>" changes with the chapter switcher.
 *
 * A page's `value` is its address: web's `?section=` and the phone's
 * `?page=`. Web keeps retired addresses working through its alias list
 * (`personal-settings-sections.ts`), because the API's sign-in returns name
 * some of them.
 */
export const PERSONAL_SETTINGS_PAGES = [
  { value: "notifications", label: "Notifications", group: "account" },
  { value: "chat", label: "Chat", group: "account" },
  { value: "apps", label: "Linked apps", group: "account" },
  // Only where the server has AI: each app passes whether it does.
  { value: "ai", label: "Frapp Intelligence", group: "account" },
  { value: "account", label: "Account", group: "account" },
  { value: "blocked", label: "Blocked members", group: "chapter" },
] as const;

export type PersonalSettingsPage =
  (typeof PERSONAL_SETTINGS_PAGES)[number]["value"];

/**
 * The pages the phone's Settings screen pushes (`/preferences?page=…`).
 * Blocked members opens a sheet from the first page, so it isn't one.
 */
export type PhoneSettingsPage = Exclude<PersonalSettingsPage, "blocked">;
