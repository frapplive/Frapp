/**
 * The words of the cards #7590 brought into the new look that no shared
 * package holds yet: each is today's web card's own literal
 * (`components/chat/renderers/*`), carried over word for word, except where
 * a line says it is new. Local until they move to `CHAT_CARD_WORDS` in
 * `@repo/validation`, where the phone's cards can read them too (#7590).
 */
export const OTHER_CARD_WORDS = {
  form: "Form",
  /**
   * New: a form card's mark that the viewer has sent their answers. Today's
   * card says it on its button ("Edit your answers"), which waits for the
   * form's screens (#7590 part 3b).
   */
  formAnswered: "You answered",
  rolePicker: "Role picker",
  rolesLoading: "Loading roles…",
  rolesFailed: "Couldn't load these roles.",
  rolesGone: "These roles are gone.",
  tryAgain: "Try again",
  join: "Join",
  leave: "Leave",
  joinRole: (name: string) => `Join ${name}`,
  leaveRole: (name: string) => `Leave ${name}`,
  joinFailed: (name: string) => `Couldn't join ${name}. Try again.`,
  leaveFailed: (name: string) => `Couldn't leave ${name}. Try again.`,
  points: "Points",
  serviceHours: "Service hours",
  /** "Sam logged 2 hours on Nov 14". */
  logged: "logged",
  on: "on",
  announcement: "Announcement",
  /** "Jordan Ellis · added by Sam Abernathy". */
  addedBy: (name: string) => `added by ${name}`,
  vote: "Vote",
  voted: "Voted",
  extendBid: "Extend bid",
  voteFailed: "Couldn't record that vote",
  bidFailed: "Couldn't extend that bid",
  /** A headcount's note on the viewer's own answer. */
  addNote: "Add a note",
  editNote: "Edit your note",
  notePlaceholder: "Running late, bringing a friend…",
  noteLabel: "Note on your answer",
  save: "Save",
  cancel: "Cancel",
  /** A slot button's name: "Sign up: Friday 6 PM". */
  slotSpoken: (action: string, slot: string) => `${action}: ${slot}`,
  /** A Find a time option's answers, for a screen reader. */
  yourAnswerFor: (label: string) => `Your answer for ${label}`,
  scheduled: "Scheduled",
  /** "Yes: You, Ryan Castellano". */
  answerNames: (answer: string, names: string) => `${answer}: ${names}`,
} as const;
