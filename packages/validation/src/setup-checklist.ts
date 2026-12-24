import { runsRecruitment, type RecruitmentModel } from "./council";
import { isModuleEnabled } from "./module-enablement";
import { canAll, EVENT_CREATE_PERMISSIONS } from "./permissions";
import type { TenantKind } from "./tenant-slug";

/**
 * The officer "Set up your chapter" checklist (#6563;
 * `spec/product/modules.md` § Setup checklist), and a council's (#8757):
 * which lines there are, who gets each, and its words. The API answers the lines with it
 * (`ChapterSetupService`), and both apps ask it whether to read them at all.
 */
export const SETUP_LINE_KEYS = [
  "members",
  "roles",
  "event",
  "document",
  "council-chapters",
  "council-officers",
  "council-season",
  "council-form",
  "council-school",
] as const;

export type SetupLineKey = (typeof SETUP_LINE_KEYS)[number];

/**
 * What a line takes: its kind of space, every permission its action needs, its
 * module, and for a council whether it is one that runs recruitment.
 */
const SETUP_LINE_RULES: Readonly<
  Record<
    SetupLineKey,
    {
      kind: TenantKind;
      permissions: readonly string[];
      module: string | null;
      recruits?: true;
    }
  >
> = {
  members: {
    kind: "chapter",
    permissions: ["members:invite"],
    module: null,
  },
  roles: { kind: "chapter", permissions: ["roles:manage"], module: null },
  // An officer's line: every member holds `events:create` (#3709), so it also
  // takes `events:update`, which the officers who run the calendar hold.
  event: {
    kind: "chapter",
    permissions: [...EVENT_CREATE_PERMISSIONS, "events:update"],
    module: "events",
  },
  document: {
    kind: "chapter",
    permissions: ["chapter_docs:upload"],
    module: "documents",
  },
  "council-chapters": {
    kind: "council",
    permissions: ["council:chapters_manage"],
    module: null,
  },
  "council-officers": {
    kind: "council",
    permissions: ["members:invite"],
    module: null,
  },
  "council-season": {
    kind: "council",
    permissions: ["council:recruitment_manage"],
    module: null,
    recruits: true,
  },
  "council-form": {
    kind: "council",
    permissions: ["council:recruitment_manage"],
    module: null,
    recruits: true,
  },
  "council-school": {
    kind: "council",
    permissions: ["council:recruitment_manage"],
    module: null,
  },
};

/** A line setup is finished without: most councils share nothing with their school. */
export function isOptionalSetupLine(key: SetupLineKey): boolean {
  return key === "council-school";
}

/** The space a checklist is for, as far as its lines depend on it. */
export interface SetupTenant {
  kind: TenantKind;
  /** A council's; a chapter has none. */
  recruitmentModel?: RecruitmentModel | null;
}

/** The lines this officer can do, in the order an officer does them. */
export function setupLinesFor(
  permissions: readonly string[],
  enabledModules: Record<string, boolean> | null | undefined,
  tenant: SetupTenant = { kind: "chapter" },
): SetupLineKey[] {
  return SETUP_LINE_KEYS.filter((key) => {
    const rule = SETUP_LINE_RULES[key];
    const { permissions: needs, module } = rule;
    return (
      rule.kind === tenant.kind &&
      (!rule.recruits || runsRecruitment(tenant.recruitmentModel)) &&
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
    "council-chapters": "Chapters",
    "council-officers": "Officers",
    "council-season": "This season",
    "council-form": "The sign-up form",
    "council-school": "A school address",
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
  noChapters: "No chapters yet",
  inCouncil: (count: number) => `${count} in the council`,
  noSeason: "No dates yet",
  formOpen: "Open",
  formNotOpen: "Not open yet",
  optional: "Optional",
  addresses: (count: number) => `${count} addresses`,
  hide: "Hide setup",
  hidden: "Setup hidden",
  failed: "Setup didn't load",
  hideFailed: "Couldn't save that.",
} as const;
