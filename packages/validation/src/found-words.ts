/**
 * The founder's words (Cutover 4.4, #6562), the same on web and the phone:
 * the chapter's colour, the chapter being set up, the house opening,
 * bringing the members in, and their rooms lighting as they join. Finding the chapter comes first and
 * has its own words (`find-chapter-words.ts`). Boards: `M-Found` and the
 * "Marcus founding" lane of `O-Paths` (`spec/ui/reference/onboarding/`);
 * `G-Found`'s flow and picks bind (no chat display step, #6459).
 *
 * Counts come from the chapter, never from the boards: nobody knows a new
 * chapter's size until its members arrive, so the house says how many are
 * home, not "of 47".
 */

import { firstNameOf } from "./name-parts";

export const FOUND_WORDS = {
  /** Frapp speaking, before the chapter exists: the gold eyebrow. */
  eyebrow: "Frapp",

  // 1. The colour.
  colourTitle: (chapter: string) => `${chapter}'s colour`,
  colourLabel: "Chapter colour",
  addLogo: "Add a logo",
  changeLogo: "Change the logo",
  removeLogo: "Remove the logo",
  open: (chapter: string) => `Open ${chapter}`,
  openFailed: "Couldn't open the chapter.",
  back: "Back",
  /** The 409: someone founded this row while the founder was on the colour step. */
  alreadyOnFrapp:
    "This chapter just opened on Frapp. Ask a member for their link to join it.",
  logoFailed:
    "The chapter is open, but the logo didn't upload. Add it from Settings.",

  // 2. The chapter being set up, while it is made (#8311). The rows are
  // what the chapter now has, so the screen has no sentence of its own.
  /** What the screen is, for a screen reader. */
  settingUp: (chapter: string) => `Setting up ${chapter}`,
  /**
   * The founder's title under their name: whoever opens a chapter is its
   * President (the API seeds the role and gives it to them).
   */
  founderTitle: "President",
  /** The founder's row before their name is read. */
  you: "You",
  inviteLink: "Invite link",
  /** A row's state, said after its words to a screen reader. */
  setupState: {
    doing: "Setting up",
    done: "Done",
    missed: "Not ready yet",
  },

  // 3. The chapter is open.
  openTitle: (chapter: string) => `${chapter} is open.`,
  /** "One room lit: yours. Spring 2025 class." A founder without a class: the ground floor. */
  openLine: (className: string | null) =>
    className
      ? `One room lit: yours. ${className} class.`
      : "One room lit: yours, on the ground floor.",
  /** The seeded channels, after the first three: "and 3 more". */
  moreChannels: (count: number) => `and ${count} more`,
  bringThemIn: "Bring them in",
  later: "Later",

  // 4. Bring them in.
  shareTitle: "Bring them in",
  /** The link's preview line, as the share sheet shows it. */
  previewTitle: (founder: string | null, chapter: string) =>
    founder
      ? `${firstNameOf(founder) ?? founder} saved you a seat at ${chapter}`
      : `There is a seat for you at ${chapter}`,
  previewLine: "frapp.live · your room is waiting",
  messageLabel: "Message",
  message: "We're moving off this chat. Grab your seat",
  share: "Share the link",
  copy: "Copy the link",
  copied: "Link copied",
  moreWays: "More ways to share",
  shareFailed: "The link couldn't be shared. Copy it instead.",
  noLink: "Your link isn't ready yet.",
  /** Share's hover word while the link is being made. */
  noLinkWord: "Link not ready",
  linkFailed: "Your link couldn't be made.",

  // 5. They are moving in.
  movingTitle: "They are moving in.",
  /** "4 home · your link is out". */
  movingLine: (home: number) => `${home} home · your link is out`,
  /** Nobody yet, after sharing. */
  waitingLine: "Your link is out. Rooms light as members tap it.",
  /** The one line naming who just moved in. */
  movedIn: (name: string) => `${name} moved in`,
  movedInClass: (className: string | null) =>
    className ? `${className} class` : "Joined just now",
  openChapter: (chapter: string) => `Open ${chapter}`,
  shareAgain: "Share again",

} as const;
