/** The words around starting a council, and on its own pages, on web and phone. */

/** The way in, wherever a chapter can be started or joined. */
export const START_COUNCIL_ENTRY = {
  action: "Start a council",
} as const;

/** The officer setup checklist's heading in a council's chat. */
export const COUNCIL_SETUP_TITLE = "Set up your council";

export const COUNCIL_HOME_COPY = {
  pending: "Pending approval",
  invite: "Invite delegates",
  /** The new Chapters page's "..." row to the council's settings (#7695). */
  settings: "Council settings",
} as const;

export const COUNCIL_SETTINGS_COPY = {
  profile: "Council profile",
  name: "Name",
  type: "Type",
  school: "School",
  status: "Status",
  verified: "Approved",
  unverified: "Pending approval",
} as const;
