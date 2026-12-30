/**
 * Every word on the screens before the app, once for web and the phone:
 * signing in, joining from an invite, finding your chapter, and starting one.
 * They are the words of the drawing Paul approved (2026-12-23), less the lines
 * that explained how something works (Paul, 2026-12-23: "Let some stuff be left
 * to assumption"). A line says what is so, in one sentence, and no more.
 *
 * They never take the reader for someone new, or for a member of one kind of
 * organization: a member of forty years signs in here too.
 */

import type { ArchetypeKey } from "@repo/org-archetypes";
import { FRAPP_TEAM_EMAIL } from "./council-review";
import { MINIMUM_AGE } from "./legal";
import { SWITCH_CHAPTER_FAILED } from "./shell-places";

/** A name kept on one line, unless it is too long to be. */
const together = (name: string): string =>
  name.length < 21 ? name.replace(/ /g, "\u00a0") : name;

const SCHOOL_MISSING = "My school isn't on Frapp";

/** The longest name a button has room for on the narrowest phone. */
const FITS_A_BUTTON = 23;

export const START_WORDS = {
  /** What each kind of screen is, for a screen reader, where it has no title. */
  signInLabel: "Sign in to Frapp",
  brand: "Frapp",
  back: "Back",
  menu: "Account",

  /* The house: every way in. */
  apple: "Continue with Apple",
  google: "Continue with Google",
  email: "Continue with email",
  /** Android: Apple, for an account made on an iPhone, tucked behind this. */
  otherWays: "Other ways to sign in",
  terms: {
    lead: "By continuing, you agree to Frapp's ",
    terms: "Terms",
    middle: " and ",
    privacy: "Privacy Policy",
    tail: ` and confirm you're ${MINIMUM_AGE} or older.`,
  },

  /* Your email, and the code that goes to it. */
  emailTitle: "What's your email?",
  emailLabel: "Email",
  sendCode: "Send code",
  havePassword: "Have a password?",
  passwordTitle: "Sign in with your password",
  passwordLabel: "Password",
  signIn: "Sign in",
  codeTitle: "Check your email",
  codeLine: (email: string) => `We sent a 6-digit code to ${email}.`,
  codeLabel: "6-digit code",
  confirmTitle: "Confirm your email",
  confirmLine: (email: string) =>
    `Your sign-up email to ${email} has a 6-digit code.`,
  sendAgain: "Send again",
  sendAgainIn: (clock: string) => `Send again in ${clock}`,
  tryAgain: "Try again",

  /* Signed in, and in no chapter. */
  findTitle: "Find your chapter",
  search: "Organization, chapter or school",
  haveLink: "I have an invite link",
  startCouncil: "Start a council",
  signedInAs: (email: string) => `Signed in as ${email}.`,
  otherSignIn: "Try another sign-in",
  onFrapp: "On Frapp",
  notOnFrapp: "Not on Frapp yet",
  setUp: "Set up",
  add: (typed: string) => `Add "${typed}"`,
  noMatch: "No chapter by that name.",
  searching: "Searching",
  /** How many the search found, for a screen reader. */
  foundCount: (count: number) =>
    count === 1 ? "1 chapter" : `${count} chapters`,
  /** The search failed, or is taking too long: Try again stands beside it. */
  searchFailed: "Search isn't working right now.",
  /** An invite that is waiting for this account, under its chapter's name. */
  inviteFrom: (who: string | null) =>
    who ? `Invite from ${who}` : "Invite for your email",
  /** Here for a second chapter, from the app. */
  joinAnother: "Join another chapter",
  alreadyOn: (name: string) =>
    `${together(name)} is already ${together("on Frapp")}`,
  alreadyIn: (name: string) => `Already in ${name} on Frapp?`,

  /* An invite link, pasted. */
  pasteLink: "Paste an invite link",
  linkLabel: "Invite link",
  linkHint: "app.frapp.live/join",
  openLink: "Open",
  badLink: "That isn't a Frapp invite link.",
  /** An iPhone draws its own button for this, in its own word. */
  paste: "Paste",
  /** The phone wouldn't say what was copied. */
  pasteFailed: "Couldn't paste. Try again.",

  /* A chapter that isn't in the list, one thing at a time. */
  organization: "Organization",
  chapter: "Chapter",
  chapterHint: "Optional, like Epsilon Chi",
  school: "School",
  /** How many on Frapp's list it could be, for a screen reader. */
  schoolCount: (count: number) =>
    count === 1 ? "1 school" : `${count} schools`,
  next: "Next",
  /** Why Next can't be pressed yet. */
  needed: (what: string) => `${what} needed`,
  kindTitle: "What kind of organization?",
  /** In the order they are offered. */
  kinds: {
    ifc: "Fraternity",
    npc: "Sorority",
    nphc: "Divine Nine",
    mgc: "Multicultural",
    professional: "Professional",
    service: "Service",
    honor: "Honor society",
    colony: "Something else",
  } satisfies Record<ArchetypeKey, string>,

  /* Its color and its logo. */
  colorTitle: "Chapter color",
  continue: "Continue",
  addLogo: "Add a logo",
  changeLogo: "Change logo",
  /** Once the chapter is there and the logo isn't. */
  logoFailed: "The logo didn't upload.",

  /* You. */
  nameTitle: "Your name",
  firstName: "First name",
  lastName: "Last name",
  addPhoto: "Add a photo",
  changePhoto: "Change photo",
  /** Once they are in the chapter and the photo isn't. */
  photoFailed: "Your photo didn't upload.",
  /** Before the reader's own highlight, as a chat shows a mention of you. */
  waitingOn: "Waiting on ",
  you: "@you",

  /* The chapter being made, and ready. */
  /** A name too long for the button is on the wall over it. */
  setUpNamed: (name: string) =>
    name.length > FITS_A_BUTTON ? "Set up" : `Set up ${together(name)}`,
  settingUp: (name: string) => `Setting up ${together(name)}`,
  asTitle: (person: string, title: string) => `${person}, ${title}`,
  president: "President",
  channels: (count: number) =>
    count === 1 ? "1 channel" : `${count} channels`,
  /** Before they have been counted. */
  channelsNamed: "Channels",
  inviteLink: "Invite link",
  /** How far along a row is, said after its words to a screen reader. */
  rowState: { doing: "Setting up", done: "Done", missed: "Not ready yet" },
  setUpFailed: "Couldn't set up the chapter.",
  /** Someone else started it while this one was being put together. */
  justOpened: "This chapter just opened on Frapp.",
  isReady: (name: string) => `${together(name)} is ready`,
  inviteMembers: "Invite members",
  later: "Later",
  messageLabel: "Message",
  shareMessage: (name: string) =>
    `${name} is on Frapp now, for chat, events and tasks.`,
  shareLink: "Share link",
  copyLink: "Copy link",
  copied: "Copied",
  /** Where the link goes, on the card it is sent as. */
  site: "frapp.live",
  linkNotReady: "Link not ready",
  linkFailed: "Your link couldn't be made.",
  shareFailed: "The link couldn't be shared.",

  /* A council: the school first, by the email its founder has there. */
  schoolEmail: "Your school email",
  schoolEmailHint: "you@school.edu",
  notASchoolEmail: "Enter your school email address.",
  codeFailed: "Couldn't send the code.",
  codeCheckFailed: "Couldn't check the code.",
  schoolMissing: SCHOOL_MISSING,
  /** Told to the Frapp team, from their own mail. */
  schoolMissingMail: `mailto:${FRAPP_TEAM_EMAIL}?subject=${encodeURIComponent(SCHOOL_MISSING)}`,
  /** One address several campuses share, or a school of theirs to pick. */
  whichSchool: "Which school?",
  schoolsFailed: "Couldn't load your school.",
  whichCouncil: "Which council?",
  /** The councils the school has already, over the ones it doesn't. */
  councilsThere: "Already on Frapp",
  councilsNew: "Start a new one",
  startedBy: (name: string) => `Started by ${name}`,
  ask: "Ask to join",
  asked: "Asked",
  openCouncil: "Open",
  askFailed: "Couldn't ask to join.",
  councilsFailed: "Couldn't load your school's councils.",
  councilName: "Council name",
  title: "Your title",
  otherTitle: "Something else",
  ownTitle: "Your title, as you'd write it",
  ownTitleHint: "Recruitment Chair",
  setUpCouncil: "Start council",
  startingCouncil: (name: string) => `Starting ${together(name)}`,
  councilFailed: "Couldn't start the council.",
  contacted: "The Frapp team has been contacted",
  meanwhile: "You can set up your council while you wait.",
  willEmail: "We'll email you here when your council is approved.",
  setUpYourCouncil: "Set up your council",
  /** The council is there, and this session couldn't go into it. */
  openFailed: (name: string) => `Couldn't open ${name}.`,

  /* An invite. */
  invited: (who: string, name: string) =>
    `${who} invited you to ${together(name)} ${together("on Frapp")}`,
  /** The link says who made it only while they are still a member. */
  invitedBy: (name: string) =>
    `You're invited to ${together(name)} ${together("on Frapp")}`,
  /** Where the link is shown before it is opened, and nobody can say whose it is. */
  invitedToFrapp: "You're invited to Frapp",
  /** After the sharer's own name: ", President". */
  sharerTitle: (title: string) => `, ${title}`,
  inside: (count: number) =>
    count === 1
      ? "Chat, events and tasks for 1 member"
      : `Chat, events and tasks for ${count} members`,
  join: "Join",
  getFrapp: "Get Frapp",
  /** Said as they leave to get the app. */
  inviteCopied: "Invite copied",
  /** Open in Frapp, on the same page, still has it. */
  inviteNotCopied:
    "Couldn't copy the invite. Open it here once you have Frapp.",
  openInFrapp: "Open in Frapp",
  /** On an invite's door, for the account it would let in. */
  notYou: (email: string) => `Not ${email}?`,
  findAnother: "Find another chapter",
  /** A name too long for the button is in the title over it. */
  openChapter: (name: string) =>
    name.length > FITS_A_BUTTON ? "Open" : `Open ${together(name)}`,
  alreadyMember: (name: string) => `You're already in ${together(name)}`,
  deadLink: "This invite link has expired",
  unknownLink: "This invite link doesn't work",
  inviteFailed: "Couldn't load this invite",
  /** Over "Kamryn Gavin is already a member of Kappa Tau Gamma." */
  maybeMember: "Already a member?",
  /** The server's own sentence, with its chapter's name kept on one line. */
  maybeMemberLine: (line: string, name: string) =>
    line.replace(name, together(name)),
  anotherSignIn: "Sign in another way",
  joinAsNew: "Join with this account",
  /** They are in, and the app still takes them for someone joining. */
  finishFailed: "Your chapter didn't open.",

  /* Notifications. */
  notifyTitle: "Turn on notifications?",
  notifyLine: "Mentions, event reminders and your tasks.",
  notifyOn: "Turn on notifications",
  notNow: "Not now",
  /** The phone can't ask here any more: its own settings can. */
  openSettings: "Open Settings",

  /* An account in more than one chapter. */
  chaptersTitle: "Your chapters",
  chapterFailed: SWITCH_CHAPTER_FAILED,
  /** The server refused: they were removed from it since. */
  chapterRefused: "You're no longer a member of that chapter.",

  /* The Terms and Privacy Policy, when either has changed. */
  termsTitle: "Frapp's policies have changed",
  agree: "Agree and continue",

  /* Signed in with an address Apple made up. */
  relay: "Apple hid your email.",

  /* Connecting the reader's own Claude or ChatGPT (`AI_APPS`). */
  connectTitle: (app: string) => `Connect ${app}`,
  connectReads: ["Reads tasks, events and minutes", "Reads names and roles"],
  /** The page goes by the chapter's own word, such as Rush. */
  connectNever: (recruitment: string) =>
    `Not messages, the ${recruitment} page or contact info`,
  connect: "Connect",
  connectTerms: {
    lead: (app: string) => `${app}'s `,
    terms: "terms",
    middle: " and ",
    privacy: "privacy policy",
    tail: " apply.",
  },
  connectReturn: (site: string) => `You'll go back to ${site}.`,
  changeChapter: "Change chapter",
  /** Said to a screen reader at once, and on the page once it takes long. */
  connecting: (app: string) => `Connecting ${app}`,
  connected: (app: string) => `${app} is connected`,
  closeTab: "You can close this tab.",
  closeTabTitle: "You can close this tab",
  connectFailed: (app: string) => `${app} didn't connect.`,
  /** Saying no failed, or going back after being refused. */
  goBackFailed: (app: string) => `Couldn't go back to ${app}.`,
  connectRefused: (app: string) => `You can't connect ${app} here`,
  switchAccount: "Switch account",
  switchFailed: "Couldn't switch account.",
  backTo: (app: string) => `Back to ${app}`,
  connectOver: "This link has expired",
  connectOverLine: "Start again from the app.",
  connectUnknown: "Frapp doesn't connect to this app",
  openFrapp: "Open Frapp",

  signOut: "Sign out",
  deleteAccount: "Delete account",
  /** The API stopped taking the session (an account deleted elsewhere). */
  sessionEnded: "You've been signed out.",
} as const;
