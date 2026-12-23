import {
  COUNCIL_CUSTOM_TITLE_KEY,
  defaultCouncilName,
  type CouncilType,
} from "./council";

/**
 * Start a council and a council's own pages on the web (#5933): their words,
 * and the form's two rules. Today's pages (`apps/web/components/councils/`)
 * and the new tree's (`apps/web/frapp/council/`, #7695) read one copy here,
 * so the two say the same thing until the flip deletes today's.
 */

export const START_COUNCIL_COPY = {
  title: "Start a council",
  schoolLabel: "School",
  noSchool: "Starting a council takes a verified school email.",
  /** A founder verified at several schools who hasn't picked one yet (#7695). */
  pickSchool: "Pick the council's school.",
  verifySchool: "Verify your school email",
  typeLabel: "Council type",
  typePlaceholder: "Pick a council type",
  nameLabel: "Council name",
  titleLabel: "Your title",
  titlePlaceholder: "Pick your title",
  somethingElse: "Something else",
  customTitleLabel: "Your title, as you'd write it",
  customTitlePlaceholder: "Recruitment Chair",
  /** What the Frapp team checks the council by (#8756). */
  referenceLabel: "Council's website or Instagram",
  referencePlaceholder: "@northfieldifc",
  submit: "Start council",
  typeRequired: "Pick a council type.",
  nameRequired: "Name the council.",
  titleRequired: "Pick your title.",
  customTitleRequired: "Type your title.",
  termsRequired: "Accept the Terms of Service and Privacy Policy to go on.",
  createFailed: "Couldn't start the council.",
  /** The council exists, but switching into it failed; Start retries the switch. */
  openFailed: (name: string) => `${name} is set up, but it didn't open.`,
  open: (name: string) => `Open ${name}`,
  inviteTitle: "Invite your delegates",
  finish: "Finish",
  skip: "Skip for now",
  backToChat: "Back to chat",
  startingChapter: "Starting a chapter?",
  createChapter: "Create a chapter",
  schoolBack: "Back",
} as const;

/** The way in, wherever a chapter can be started or joined. */
export const START_COUNCIL_ENTRY = {
  prompt: "Starting a council?",
  action: "Start a council",
} as const;

/** The officer setup checklist's heading in a council's chat. */
export const COUNCIL_SETUP_TITLE = "Set up your council";

export const COUNCIL_HOME_COPY = {
  pending: "Pending approval",
  nextLabel: "Next steps",
  invite: "Invite delegates",
  titles: "Edit titles",
  /** The new Chapters page's "..." row to the council's settings (#7695). */
  settings: "Council settings",
} as const;

export const COUNCIL_SETTINGS_COPY = {
  group: "Council",
  tab: "Council",
  profile: "Council profile",
  name: "Name",
  type: "Type",
  school: "School",
  status: "Status",
  verified: "Approved",
  unverified: "Pending approval",
  saved: "Saved",
  saveFailed: "Couldn't save the name.",
  nameRequired: "Name the council.",
  logo: "Logo",
  noAccess: "Your role can't change this.",
} as const;

/** What the Start a council form holds; `name` is `null` until the founder types one. */
export interface CouncilDraft {
  schoolId: string | null;
  type: CouncilType | null;
  name: string | null;
  titleKey: string | null;
  customTitle: string;
  /** The council's website or Instagram; blank when it has neither. */
  reference: string;
  accepted: boolean;
}

export type CouncilDraftField =
  "school" | "type" | "name" | "title" | "customTitle" | "terms";

/**
 * Start council's hover word for the first thing missing: its name, while
 * the field's own error keeps the sentence (spec/ui/design-system/frapp-ui.md
 * § HoverWord).
 */
export const COUNCIL_DRAFT_WORDS: Readonly<Record<CouncilDraftField, string>> =
  {
    school: "School needed",
    type: "Council type needed",
    name: "Name needed",
    title: "Title needed",
    customTitle: "Title needed",
    terms: "Terms not agreed",
  };

export const EMPTY_COUNCIL_DRAFT: CouncilDraft = {
  schoolId: null,
  type: null,
  name: null,
  titleKey: null,
  customTitle: "",
  reference: "",
  accepted: false,
};

/**
 * The name field's value: the founder's own once typed, else the type's
 * default at their school ("RPI IFC"), which follows the type they pick.
 */
export function councilNameValue(
  draft: CouncilDraft,
  school: { name: string; short_name?: string | null } | undefined,
): string {
  if (draft.name !== null) return draft.name;
  if (!draft.type || !school) return "";
  return defaultCouncilName(draft.type, school.short_name || school.name);
}

/** The first thing missing, in the form's order, or null when it can go. */
export function councilDraftProblem(
  draft: CouncilDraft,
  name: string,
): { field: CouncilDraftField; message: string } | null {
  const COPY = START_COUNCIL_COPY;
  if (!draft.schoolId) return { field: "school", message: COPY.noSchool };
  if (!draft.type) return { field: "type", message: COPY.typeRequired };
  if (!name.trim()) return { field: "name", message: COPY.nameRequired };
  if (!draft.titleKey) return { field: "title", message: COPY.titleRequired };
  if (draft.titleKey === COUNCIL_CUSTOM_TITLE_KEY && !draft.customTitle.trim())
    return { field: "customTitle", message: COPY.customTitleRequired };
  if (!draft.accepted) return { field: "terms", message: COPY.termsRequired };
  return null;
}
