import { isModuleEnabled } from "./module-enablement";
import { canAll, EVENT_CREATE_PERMISSIONS } from "./permissions";

/**
 * The officer "Set up your chapter" checklist (#6563;
 * `spec/product/modules.md` § Setup checklist): which lines there are, who
 * gets each, and its words. The API answers the lines with it
 * (`ChapterSetupService`), and both apps ask it whether to read them at all.
 */
export const SETUP_LINE_KEYS = [
  "members",
  "roles",
  "event",
  "document",
  "study-zone",
] as const;

export type SetupLineKey = (typeof SETUP_LINE_KEYS)[number];

/** What a line takes: every permission its action needs, and its module. */
const SETUP_LINE_RULES: Readonly<
  Record<
    SetupLineKey,
    { permissions: readonly string[]; module: string | null }
  >
> = {
  members: { permissions: ["members:invite"], module: null },
  roles: { permissions: ["roles:manage"], module: null },
  // An officer's line: every member holds `events:create` (#3709), so it also
  // takes `events:update`, which the officers who run the calendar hold.
  event: {
    permissions: [...EVENT_CREATE_PERMISSIONS, "events:update"],
    module: "events",
  },
  document: { permissions: ["chapter_docs:upload"], module: "documents" },
  "study-zone": { permissions: ["geofences:manage"], module: "geofences" },
};

/** The lines this officer can do, in the order an officer does them. */
export function setupLinesFor(
  permissions: readonly string[],
  enabledModules: Record<string, boolean> | null | undefined,
): SetupLineKey[] {
  return SETUP_LINE_KEYS.filter((key) => {
    const { permissions: needs, module } = SETUP_LINE_RULES[key];
    return (
      canAll(needs, permissions) &&
      (module === null || isModuleEnabled(enabledModules, module))
    );
  });
}

/** How long a chapter counts as new. */
export const SETUP_CHECKLIST_DAYS = 60;

/** Whether the chapter is still in its first {@link SETUP_CHECKLIST_DAYS}. */
export function isNewChapter(createdAt: string, now: Date): boolean {
  const created = Date.parse(createdAt);
  return (
    Number.isFinite(created) &&
    now.getTime() - created < SETUP_CHECKLIST_DAYS * 24 * 60 * 60 * 1000
  );
}

export const SETUP_CHECKLIST_WORDS = {
  title: (chapter: string | null | undefined) =>
    `Set up ${chapter?.trim() || "your chapter"}`,
  progress: (done: number, total: number) => `${done} of ${total} done`,
  lines: {
    members: "Bring them in",
    roles: "Give your exec their roles",
    event: "Schedule the first event",
    document: "Upload the bylaws",
    "study-zone": "Add a study zone",
  } satisfies Record<SetupLineKey, string>,
  /** Said of a line by a screen reader, after its name. */
  lineDone: "done",
  lineNotDone: "not done",
  justYou: "Just you so far",
  here: (count: number) => `${count} here`,
  waiting: (count: number) =>
    count === 1 ? "1 invite waiting" : `${count} invites waiting`,
  onlyYouHaveOne: "Only you have one",
  nobodyHasOne: "Nobody has one",
  haveOne: (count: number) =>
    count === 1 ? "1 person has one" : `${count} people have one`,
  noEvent: "Nothing on the calendar",
  noDocument: "Nothing in Resources",
  noZone: "No zones yet",
  /** The phone has no screen for zones: the line opens the web's. */
  onTheWeb: "On the web",
  hide: "Hide setup",
  hidden: "Setup hidden",
  failed: "Setup didn't load",
  hideFailed: "Couldn't save that. Try again.",
  openFailed: "Couldn't open Frapp on the web",
} as const;
