/**
 * The words the cards #7590 brought over from today's chat say that no
 * shared package holds yet: each is today's phone card's own wording, copied
 * as it stands (`components/chat/*-card.tsx`), not new copy. They belong in
 * `CHAT_CARD_WORDS` (`@repo/validation`) beside the event, poll and task
 * cards' words, where web's new cards can read them too; until they move,
 * they are kept here, in one place, rather than in each card.
 */
export const MORE_CARD_WORDS = {
  /** Each card's type line. */
  form: "Form",
  points: "Points",
  hours: "Service hours",
  rolePicker: "Role picker",
  announcement: "Announcement",
  /** A form's line once the viewer's answers are in. */
  formAnswered: "You answered",
  /** A Find a time's time that was scheduled. */
  scheduled: "Scheduled",
  /** A headcount's note on the viewer's own answer. */
  addNote: "Add a note",
  editNote: "Edit your note",
  notePlaceholder: "Running late, bringing a friend…",
  noteLabel: "Note on your answer",
  saveNote: "Save",
  /** A sign-up's list, shared as a spreadsheet by its organizer. */
  exportList: "Export",
  exporting: "Exporting…",
  exportHint: "Shares who signed up as a spreadsheet file.",
  exportTitle: "Export sign-ups",
  exportFailed: "Couldn't export. Try again in a moment.",
  /** A sign-up holder the roster can't name. */
  aMember: "A member",
  /** The service-hours sentence: "Maya logged 2h on Dec 3, 2026". */
  logged: "logged",
  on: "on",
  /** A role picker's rows. */
  join: "Join",
  leave: "Leave",
  joinRole: (name: string) => `Join ${name}`,
  leaveRole: (name: string) => `Leave ${name}`,
  joinFailed: (name: string) => `Couldn't join ${name}.`,
  leaveFailed: (name: string) => `Couldn't leave ${name}.`,
  rolesLoading: "Loading roles…",
  rolesFailed: "Couldn't load these roles.",
  rolesGone: "These roles are gone.",
  /** A rush card's controls. */
  vote: "Vote",
  voted: "Voted",
  voteFailed: "Couldn't record that vote.",
  bidFailed: "Couldn't extend that bid.",
  addedBy: (name: string) => `Added by ${name}`,
} as const;
