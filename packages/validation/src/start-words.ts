/**
 * Every word on the screens before the app, once for web and the phone:
 * signing in, joining from an invite, finding your chapter, and starting one.
 * They are the words of the drawing Paul approved (2026-12-23), so a change to
 * one is a change to what was approved.
 *
 * They never take the reader for someone new, or for a member of one kind of
 * organization: a member of forty years signs in here too.
 */

import { MINIMUM_AGE } from "./legal";

/** A name kept on one line, unless it is too long to be. */
const together = (name: string): string =>
  name.length < 21 ? name.replace(/ /g, "\u00a0") : name;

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
  usedBefore: "Used Frapp before?",
  otherSignIn: "Try another sign-in",
  onFrapp: "On Frapp",
  notOnFrapp: "Not on Frapp yet",
  setUp: "Set up",
  add: (typed: string) => `Add "${typed}"`,
  noMatch: "No chapter by that name.",
  alreadyOn: (name: string) => `${name} is already on Frapp`,
  alreadyOnLine: "Any member can send you an invite link.",
  alreadyIn: (name: string) => `Already in ${name} on Frapp?`,

  /* An invite link, pasted. */
  pasteLink: "Paste an invite link",
  linkLabel: "Invite link",
  linkHint: "app.frapp.live/join",
  openLink: "Open",
  badLink: "That isn't a Frapp invite link.",

  /* A chapter that isn't in the list, one thing at a time. */
  organization: "Organization",
  chapter: "Chapter",
  chapterHint: "Optional, like Epsilon Chi",
  school: "School",
  next: "Next",
  kindTitle: "What kind of organization?",

  /* Its color and its logo. */
  colorTitle: "Chapter color",
  continue: "Continue",
  addLogo: "Add a logo",
  changeLogo: "Change logo",

  /* You. */
  nameTitle: "Your name",
  firstName: "First name",
  lastName: "Last name",
  addPhoto: "Add a photo",
  changePhoto: "Change photo",
  asPresident: "You'll start as President.",
  /** Before the reader's own highlight, as a chat shows a mention of you. */
  waitingOn: "Waiting on ",
  you: "@you",

  /* The chapter being made, and ready. */
  setUpNamed: (name: string) => `Set up ${together(name)}`,
  settingUp: (name: string) => `Setting up ${together(name)}`,
  asTitle: (person: string, title: string) => `${person}, ${title}`,
  president: "President",
  channels: (count: number) => (count === 1 ? "1 channel" : `${count} channels`),
  inviteLink: "Invite link",
  isReady: (name: string) => `${together(name)} is ready`,
  inviteMembers: "Invite members",
  later: "Later",
  messageLabel: "Message",
  shareMessage: (name: string) =>
    `${name} is on Frapp now, for chat, events and tasks. Join here:`,
  shareLink: "Share link",
  copyLink: "Copy link",
  copied: "Copied",

  /* An invite. */
  invited: (who: string, name: string) =>
    `${who} invited you to ${together(name)} on Frapp`,
  /** The link says who made it only while they are still a member. */
  invitedBy: (name: string) => `You're invited to ${together(name)} on Frapp`,
  inside: (count: number) =>
    count === 1
      ? "Chat, events and tasks for 1 member"
      : `Chat, events and tasks for ${count} members`,
  join: "Join",
  getFrapp: "Get Frapp",
  openInFrapp: "Open in Frapp",
  findAnother: "Find another chapter",
  openChapter: (name: string) => `Open ${together(name)}`,
  alreadyMember: (name: string) => `You're already in ${together(name)}`,
  deadLink: "This invite link has expired",
  deadLinkLine: "Ask a member for a new one.",

  /* Notifications. */
  notifyTitle: "Turn on notifications?",
  notifyLine: "Mentions, event reminders and your tasks.",
  notifyOn: "Turn on notifications",
  notNow: "Not now",

  /* An account in more than one chapter. */
  chaptersTitle: "Your chapters",

  /* The Terms, when they have changed. */
  termsTitle: "Frapp's Terms have changed",
  agree: "Agree and continue",

  /* Signed in with an address Apple made up, which no chapter knows. */
  relayTitle: "Apple hid your email",
  relayLine: "Your chapter knows you by another address.",

  signOut: "Sign out",
  deleteAccount: "Delete account",
  /** The API stopped taking the session (an account deleted elsewhere). */
  sessionEnded:
    "You've been signed out. This account no longer exists or its session ended.",
} as const;
