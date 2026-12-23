/**
 * Two lines every Frapp Intelligence prompt shares, so no prompt tells the
 * model its reader is in a fraternity, and nothing it writes calls someone a
 * brother or guesses "he" (#8818). A chapter is a sorority, a council or
 * another student organization just as often as a fraternity.
 *
 * Bump a prompt's own version when a change here changes its bytes.
 */
export const AI_A_CHAPTER =
  'a chapter (a fraternity, a sorority or another student organization)';

/** For the prompts that write about people rather than sort or fill. */
export const AI_PERSON_WORDS_RULE =
  'Refer to a person by name, or as a member. Never guess "he" or "she", and never write "brother" or "sister" for a member unless the words you are quoting do.';
