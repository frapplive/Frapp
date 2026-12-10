/**
 * Words the phone's Recruitment list says that web's page has no need of
 * (R14Phones, #7500): the Yours and Everyone switch, the board's chip row,
 * and the empty line under a section or a stage. Everything else comes from
 * `@repo/hooks`' shared words: `RUSH_BOARD_WORDS` and `RUSH_MOVE_WORDS`,
 * which web says too, and `RUSH_WORK_SECTION_TITLES`, the phone's alone.
 */
export const RECRUITMENT_LIST_WORDS = {
  yours: "Yours",
  everyone: "Everyone",
  stages: "Stages",
  /** A section of the list with nobody in it. */
  sectionEmpty: {
    due: "No follow-ups due.",
    quiet: "Nobody is going quiet.",
    onTrack: "Nobody else right now.",
  },
  nobodyIn: (stage: string) => `Nobody in ${stage}.`,
} as const;
