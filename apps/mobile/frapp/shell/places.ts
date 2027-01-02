import {
  settingEntryById,
  type SettingsPageView,
} from "@repo/hooks/settings-search";
import type { OldSettingsLink } from "@repo/hooks/settings-old-links";
import type { TaskViewScope } from "@repo/hooks/calendar-task-view";
import type { CreateKind } from "@repo/hooks/create-drafts";
import type { ProfileDoor } from "@repo/hooks/profile-records";
import {
  CHAPTER_TAB_WORDS,
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
  CHECK_IN_LINK_TOKEN_PARAM,
  COUNCIL_CHECK_IN_PARAM,
  DOCUMENTS_TYPE_PARAM,
  MINUTES_TYPE_PARAM_VALUE,
  ONE_SHOT_ADDRESS_PARAMS,
  RUSH_BOUNTIES_VIEW,
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  WEB_ADDRESS_PARAMS,
  hasCouncilCalendar,
  type NewActionKey,
  type ShellAccess,
  type ShellPlace,
} from "@repo/validation";
import { COUNCIL_CHECK_IN_FLOW_PATH } from "../start/paths";
import type { SymbolName } from "@repo/ui/phone/symbol";
import {
  backworkUploadSearch,
  type BackworkCourseFields,
} from "@repo/hooks/backwork-fields";
import type { FileFrom } from "@repo/hooks/file-opened";

/**
 * The phone shell's one table of where things open (#6447), as web's
 * `PLACE_PATHS` and `SHELL_PAGES` are for web: a tab, a row, a notification
 * and the gate all read a path from here, so none of them types one.
 */
export const TAB_KEYS = ["chapter", "chat", "calendar", "profile"] as const;

export type TabKey = (typeof TAB_KEYS)[number];

/** Each tab's route, its name and its symbol, in the bar's order (#9142). */
export const TABS: Record<
  TabKey,
  { path: string; label: string; symbol: SymbolName; place: ShellPlace | null }
> = {
  // A council's is named Council (`tabLabel`).
  chapter: {
    path: "/chapter",
    label: SHELL_WORDS.chapter,
    symbol: "home",
    place: null,
  },
  chat: {
    path: "/chat",
    label: SHELL_WORDS.chat,
    symbol: "chat",
    place: null,
  },
  calendar: {
    path: "/calendar",
    label: SHELL_PLACE_NAMES.calendar,
    symbol: "calendar",
    place: "calendar",
  },
  profile: {
    path: "/profile",
    label: SHELL_WORDS.profile,
    symbol: "profile",
    place: null,
  },
};

/** A tab's name: a council's own is Council, not Chapter. */
export const tabLabel = (tab: TabKey, council: boolean) =>
  tab === "chapter" && council ? CHAPTER_TAB_WORDS.council : TABS[tab].label;

/** Whether this member has the tab: a council's Calendar is its own events. */
export function hasTab(
  tab: TabKey,
  { places, access }: { places: readonly ShellPlace[]; access: ShellAccess },
): boolean {
  const { place } = TABS[tab];
  if (tab === "calendar" && access.kind === "council") {
    return hasCouncilCalendar(access);
  }
  return place === null || places.includes(place);
}

/** The tab the new Frapp opens on, and goes back to: Chat. */
export const HOME_TAB = "chat" satisfies TabKey;
export const HOME_PATH = TABS[HOME_TAB].path;

/** Where each of the shell's places opens. Calendar is a tab. */
export const PLACE_PATHS: Record<ShellPlace, string> = {
  messages: "/messages",
  calendar: TABS.calendar.path,
  resources: "/resources",
  directory: "/directory",
  recruitment: "/recruitment",
  photos: "/photos",
  chapterSettings: "/chapter-settings",
};

/** Each place's symbol, in the bar's Go to. */
export const PLACE_SYMBOLS: Record<ShellPlace, SymbolName> = {
  messages: "messages",
  calendar: "calendar",
  resources: "folder",
  directory: "people",
  recruitment: "recruitment",
  photos: "photos",
  chapterSettings: "settings",
};

/** The shell's own pushed screens. */
export const SHELL_PATHS = {
  /** Every notification, over your Profile. */
  notifications: "/notifications",
  /** Everything that needs the member, over the Chapter tab (#9142). */
  needsYou: "/needs-you",
  /** One channel, pushed over Chat (#6851): `channelPath` names which. */
  channel: "/channel",
  /** A thread, pushed over its channel (#6979): `threadPath` names which. */
  thread: "/thread",
  /** A channel's members, pushed over its details (#6979): `membersPath`. */
  members: "/members",
  /** A channel's details, pushed over it (#7899): `channelDetailsPath`. */
  channelDetails: "/channel-details",
  /** A search inside a conversation, pushed over it (#6993). */
  channelSearch: "/channel-search",
  /** A conversation's pinned messages, pushed over it (#6993). */
  channelPinned: "/channel-pinned",
  /** A message's PDF, pushed over its conversation: `chatFilePath`. */
  chatFile: "/chat-file",
  /** A channel's Links, pushed over its details (#7871): `channelLinksPath`. */
  channelLinks: "/channel-links",
  /** A form a chat card opened, to answer or its Responses (#7590): `formPath`. */
  form: "/form",
  /** Arrange channels, pushed over Chat or Settings (3H step 4, #7696). */
  arrangeChannels: "/arrange-channels",
  /** One event, pushed over Calendar or a chat card (#7005): `eventPath`. */
  event: "/event",
  /** Its council's event, as the chapter sees it (#8909): `councilVisitPath`. */
  councilVisit: "/chapter-council-event",
  /** A part of an event's minutes, pushed over it (#7287): `minutesPartPath`. */
  minutesPart: "/minutes-part",
  /** One set of minutes in the one-page editor (#7288): `minutesPath`. */
  minutes: "/minutes",
  /** Posted minutes with no event, read on their own (#7809): `meetingMinutesPath`. */
  meeting: "/meeting",
  /** A link for one chapter, switching to it on the way (#9371): `inSpacePath`. */
  inSpace: "/in-space",
  /** One task, pushed over Calendar or a chat card (#7007): `taskPath`. */
  task: "/task",
  /** New event, pushed over Calendar or a posted meeting (#7008): `newEventPath`. */
  eventNew: "/event-new",
  /** An event's Edit, pushed over its screen (#7008): `eventEditPath`. */
  eventEdit: "/event-edit",
  /** Tasks, over Calendar (#9143): `tasksPostingPath` holds one of them. */
  tasks: "/tasks",
  /** New task, pushed over Tasks (#7008). */
  taskNew: "/task-new",
  /** Upload over Resources (3C6, #7298): `resourceUploadPath`. */
  resourceUpload: "/resource-upload",
  /** Files to Backwork, from its heading or a class: `backworkUploadPath`. */
  backworkUpload: "/backwork-upload",
  /** One of them, opened over the rest: `backworkUploadFilePath`. */
  backworkUploadFile: "/backwork-upload-file",
  /** A folder's or a file's Permissions, over Resources (3C9, #7301): `resourceAccessPath`. */
  resourceAccess: "/resource-access",
  /** A file opened, over Resources (3C8, #7300): `resourceFilePath`. */
  resourceFile: "/resource-file",
  /** A task's Edit, pushed over its screen (#7008): `taskEditPath`. */
  taskEdit: "/task-edit",
  /** A posting up for grabs, pushed over Tasks (#7840): `postingPath`. */
  posting: "/posting",
  /** A plus form (a new poll), pushed over its conversation (#7037). */
  channelCreate: "/channel-create",
  /** A new message, pushed from the bar (#6989). */
  newMessage: "/new-message",
  /** The other chapters someone can write to or ask, pushed over New message. */
  otherChapters: "/other-chapters",
  /** One of them, pushed over that list: `otherChapterPath`. */
  otherChapter: "/other-chapter",
  /** Someone at another chapter, pushed over what named them: `otherPersonPath`. */
  otherPerson: "/other-person",
  /** The requests waiting, or one of them: `requestPath`. */
  messageRequest: "/message-request",
  ask: "/ask",
  /** Every thread, pushed over a thread by its header's button (#7369). */
  askThreads: "/ask-threads",
  /** One page of Settings or Chapter settings (#6456): `settingsPageRoute`. */
  settingsPage: "/settings-page",
  /** A member's page, pushed over what named them (#9146): `memberPath`. */
  member: "/member",
  /** Another member's points, line by line, over their page: `memberPointsPath`. */
  memberPoints: "/member-points",
  /** Edit profile, pushed over your Profile (3D5, #7437): `editProfilePath`. */
  editProfile: "/edit-profile",
  /** One of your service entries, pushed over Profile's Hours (3D6, #7438): `serviceEntryPath`. */
  serviceEntry: "/service-entry",
  /** One prospect, pushed over Recruitment's list (3G8, #7501): `prospectPath`. */
  prospect: "/prospect",
  /** A vote on bids (#7674): `bidVotePath`. */
  bidVote: "/bid-vote",
  /** One album, pushed over Photos (#7694): `albumPath`. */
  photoAlbum: "/photo-album",
  /** Recruitment's sign-up codes at the table, pushed over its list (3G10, #7502). */
  recruitmentSignups: "/recruitment-signups",
  /**
   * A council's Chapters (#8307), pushed from the council's page, as web's
   * sidebar opens `/chapters`. Not `/chapters`: that is sign-in's list of
   * your chapters (`(auth)/chapters`).
   */
  councilChapters: "/council-chapters",
  /** One of them, pushed over that list: `councilChapterPath`. */
  councilChapter: "/council-chapter",
  /**
   * A council's Recruitment (#8788), pushed from the council's page, as web's
   * sidebar opens `/recruitment`: that path is a chapter's own here.
   */
  councilRecruitment: "/council-recruitment",
  /** One candidate, pushed over that list: `councilCandidatePath`. */
  councilCandidate: "/council-candidate",
  /** One chapter's candidates, pushed over it: `councilRecruitmentChapterPath`. */
  councilRecruitmentChapter: "/council-recruitment-chapter",
  /** One event of a council's, pushed over its Calendar: `councilEventPath`. */
  councilEvent: "/council-event",
  /** One chapter at an event, pushed over it: `councilEventChapterPath`. */
  councilEventChapter: "/council-event-chapter",
  /** Its New event, and Edit: `councilEventEditPath`. */
  councilEventNew: "/council-event-new",
  /** The council's own sign-up form (#8802), as web's `?form=1`. */
  councilForm: "/council-form",
  /** The officer setup checklist (#6563), opened from its note on the Chapter tab. */
  setup: "/setup",
  whatsNew: "/whats-new",
  /** Suggestions for Frapp (#8869), pushed from your own menu. */
  suggestions: "/suggestions",
  /** One suggestion, pushed over that list: `suggestionScreenPath`. */
  suggestion: "/suggestion",
  /** New minutes: pick the meeting, then Write minutes (#8191): `SHELL_PATHS.minutesNew`. */
  minutesNew: "/minutes-new",
  gallery: "/gallery",
  glassTest: "/glass-test",
} as const;

/**
 * The path of one channel's conversation, `/channel?channel=<id>`, named
 * by the parameter a chat link carries. The Chat tab's rows open it, and so
 * do a chat link tapped in a message (`frapp/chat/open-link.ts`) and one
 * from a notification or the system (the flip map's `/chat`, #6460).
 */
export function channelPath(
  channelId: string,
  messageId?: string,
  options?: { still?: boolean; resume?: boolean },
): string {
  const path = `${SHELL_PATHS.channel}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(channelId)}`;
  // A message to go to as it opens (#6993): a link's, or a search hit's in
  // another conversation.
  const withMessage = messageId
    ? `${path}&${CHAT_LINK_MESSAGE_PARAM}=${encodeURIComponent(messageId)}`
    : path;
  const withStill = options?.still
    ? `${withMessage}&${STILL_PARAM}=1`
    : withMessage;
  // The swipe left on Chat brings it back at the member's place (#7155,
  // `frapp/chat/swipe-to-last.tsx`).
  return options?.resume ? `${withStill}&${RESUME_PARAM}=1` : withStill;
}

/**
 * The route param that opens a channel with no slide (`channelPath`): the
 * swipe left on the Chat list with reduced motion on.
 */
export const STILL_PARAM = "still";

/**
 * The route param that opens a channel at the place the member left it
 * (`channelPath`): the swipe left on the Chat list.
 */
export const RESUME_PARAM = "resume";

/** Chat home's param naming the page a landing goes on to (`landInApp`). */
export const LANDING_THEN_PARAM = "then";

/** The address's name for a thread's first message, beside `channel`. */
export const CHAT_THREAD_PARAM = "thread";

/**
 * The path of one thread, `/thread?channel=<id>&thread=<first message>`,
 * pushed over its channel (#6979): the phone has no room beside the
 * conversation for web's pane, so the thread is its own screen. With a
 * `messageId`, it opens at that reply (#8577).
 */
export function threadPath(
  channelId: string,
  rootId: string,
  messageId?: string,
): string {
  const path = `${SHELL_PATHS.thread}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(channelId)}&${CHAT_THREAD_PARAM}=${encodeURIComponent(rootId)}`;
  return messageId
    ? `${path}&${CHAT_LINK_MESSAGE_PARAM}=${encodeURIComponent(messageId)}`
    : path;
}

/** The address's names for the form a card opened and which of its screens. */
export const FORM_MESSAGE_PARAM = CHAT_LINK_MESSAGE_PARAM;
export const FORM_VIEW_PARAM = "view";

/**
 * The path of a form a chat card opened (#7590),
 * `/form?channel=<id>&message=<card>`, with `&view=responses` for its
 * creator's Responses; without it, the form to answer.
 */
export function formPath(
  channelId: string,
  messageId: string,
  view: "fill" | "responses" = "fill",
): string {
  const path = `${SHELL_PATHS.form}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(channelId)}&${FORM_MESSAGE_PARAM}=${encodeURIComponent(messageId)}`;
  return view === "responses" ? `${path}&${FORM_VIEW_PARAM}=responses` : path;
}

/** The path of one channel's members, `/members?channel=<id>` (#6979). */
export function membersPath(channelId: string): string {
  return `${SHELL_PATHS.members}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(channelId)}`;
}

/**
 * The path of one channel's details, `/channel-details?channel=<id>`
 * (#7899): its own screen, pushed from the channel's title, its row's long
 * press and Settings › Chat › Channels, as web opens its Details pane.
 */
export function channelDetailsPath(channelId: string): string {
  return `${SHELL_PATHS.channelDetails}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(channelId)}`;
}

/** Which field Edit profile opens on: the one an Add on Profile named. */
export const FOCUS_PARAM = "focus";

/** Edit profile, opened on `focus` when an Add named a field (3D5, #7437). */
export function editProfilePath(focus: string | null = null): string {
  return focus
    ? `${SHELL_PATHS.editProfile}?${FOCUS_PARAM}=${encodeURIComponent(focus)}`
    : SHELL_PATHS.editProfile;
}

/** Which suggestion a suggestion's screen shows. */
export const SUGGESTION_ID_PARAM = "id";

/** One suggestion, `/suggestion?id=<id>` (#8869), as web's `?suggestion=`. */
export function suggestionScreenPath(id: string): string {
  return `${SHELL_PATHS.suggestion}?${SUGGESTION_ID_PARAM}=${encodeURIComponent(id)}`;
}

/** Whether it opens into Edit: `edit=1`, from its row's menu. */
export const SUGGESTION_EDIT_PARAM = "edit";

export function editSuggestionPath(id: string): string {
  return `${suggestionScreenPath(id)}&${SUGGESTION_EDIT_PARAM}=1`;
}

/** A service entry's page's name for which entry it is. */
export const ENTRY_PARAM = "entry";

/** One of your service entries, `/service-entry?entry=<id>` (3D6, #7438). */
export function serviceEntryPath(entryId: string): string {
  return `${SHELL_PATHS.serviceEntry}?${ENTRY_PARAM}=${encodeURIComponent(entryId)}`;
}

/** Whose page it is: their `users.id`, as web's `?member=`. */
export const MEMBER_PARAM = "member";

/**
 * A member's page, `/member?member=<userId>` (#9146), from a name anywhere:
 * a chat, the Directory, Search, a link, the bell. Back goes to what named
 * them.
 */
export function memberPath(userId: string): string {
  return `${SHELL_PATHS.member}?${MEMBER_PARAM}=${encodeURIComponent(userId)}`;
}

/** Their points this semester, for an officer who reads the ledger. */
export function memberPointsPath(userId: string): string {
  return `${SHELL_PATHS.memberPoints}?${MEMBER_PARAM}=${encodeURIComponent(userId)}`;
}

/**
 * Where a person opens (#7546): your own row opens your Profile tab, as web
 * opens your Profile beside the list, and anyone else's their page.
 * A tab path, so `useShellNav` goes down to it rather than pushing a second
 * copy of the tabs (`isTabPath`).
 */
export function personPath(
  userId: string,
  viewerId: string | null | undefined,
): string {
  return viewerId && userId === viewerId
    ? TABS.profile.path
    : memberPath(userId);
}

/**
 * Your Profile on a tab, `/profile?open=points|service|study` (3D7,
 * #7439), as web's `/profile?open=`; with `logHours`, New's Log hours too
 * (`&new=1`). A tab path: opened by going down to the tabs (`isTabPath`).
 */
export function profilePath(
  door: ProfileDoor,
  { logHours = false }: { logHours?: boolean } = {},
): string {
  const open = `${TABS.profile.path}?${WEB_ADDRESS_PARAMS.profile.open}=${door}`;
  return logHours ? `${open}&${ONE_SHOT_ADDRESS_PARAMS.new}=1` : open;
}

/** The prospect screen's name for who it shows: their candidate id, as web's `?prospect=`. */
export const PROSPECT_PARAM = "prospect";

/** One prospect's screen, `/prospect?prospect=<id>` (3G8, #7501), pushed from Recruitment. */
export function prospectPath(candidateId: string): string {
  return `${SHELL_PATHS.prospect}?${PROSPECT_PARAM}=${encodeURIComponent(candidateId)}`;
}

/** Recruitment's screen on its bounty board, as web's `/rush?view=bounties` (#9507). */
export function recruitmentBountiesPath(): string {
  return `${PLACE_PATHS.recruitment}?${RECRUITMENT_VIEW_PARAM}=${RUSH_BOUNTIES_VIEW}`;
}

/** Recruitment's name for the view a link opens it on, as web's `?view=`. */
export const RECRUITMENT_VIEW_PARAM = "view";

/** The vote screen's name for which vote it shows, as web's `/rush?vote=`. */
export const BID_VOTE_PARAM = WEB_ADDRESS_PARAMS.rush.vote;

/** A vote on bids, `/bid-vote?vote=<id>` (#7674). */
export function bidVotePath(voteId: string): string {
  return `${SHELL_PATHS.bidVote}?${BID_VOTE_PARAM}=${encodeURIComponent(voteId)}`;
}

/** One candidate on a council's list (#8788), as web's `?candidate=`. */
export const COUNCIL_CANDIDATE_PARAM = "candidate";
/** The season a link names, on either record's screen. */
export const COUNCIL_SEASON_PARAM = "season";
export function councilCandidatePath(
  candidateId: string,
  season: string | null = null,
): string {
  const path = `${SHELL_PATHS.councilCandidate}?${COUNCIL_CANDIDATE_PARAM}=${encodeURIComponent(candidateId)}`;
  return season === null
    ? path
    : `${path}&${COUNCIL_SEASON_PARAM}=${encodeURIComponent(season)}`;
}

/** Which list a council's Recruitment or Chapters opens on, as web's `?view=`. */
export const COUNCIL_VIEW_PARAM = "view";

/** One chapter on it, with everyone who picked it, as web's `?chapter=`. */
export const COUNCIL_CHAPTER_PARAM = "chapter";
export function councilRecruitmentChapterPath(chapterId: string): string {
  return `${SHELL_PATHS.councilRecruitmentChapter}?${COUNCIL_CHAPTER_PARAM}=${encodeURIComponent(chapterId)}`;
}

/** A council's event in one of its chapters (#8909), as web's `?council=`. */
export const COUNCIL_VISIT_EVENT_PARAM = "event";
export function councilVisitPath(eventId: string): string {
  return `${SHELL_PATHS.councilVisit}?${COUNCIL_VISIT_EVENT_PARAM}=${encodeURIComponent(eventId)}`;
}

/** One scan of a council event's code (#8909), under the link's own names. */
export function councilCheckInPath(eventId: string, token: string): string {
  return `${COUNCIL_CHECK_IN_FLOW_PATH}?${COUNCIL_CHECK_IN_PARAM}=${encodeURIComponent(eventId)}&${CHECK_IN_LINK_TOKEN_PARAM}=${encodeURIComponent(token)}`;
}

/** One of a council's chapters (#9148), as web's `/chapters?chapter=`. */
export function councilChapterPath(chapterId: string): string {
  return `${SHELL_PATHS.councilChapter}?${COUNCIL_CHAPTER_PARAM}=${encodeURIComponent(chapterId)}`;
}

/** One other chapter. */
export const OTHER_CHAPTER_PARAM = "chapter";
export function otherChapterPath(chapterId: string): string {
  return `${SHELL_PATHS.otherChapter}?${OTHER_CHAPTER_PARAM}=${encodeURIComponent(chapterId)}`;
}

/**
 * Someone at another chapter. They can hold office in two, so the path says
 * for which. `openIn` is the conversation they were opened from, and
 * `openInRequest` the request, whose card has no Message.
 */
export const OTHER_PERSON_PARAM = "person";
export function otherPersonPath(
  userId: string,
  chapterId: string,
  {
    openIn = null,
    openInRequest = null,
  }: { openIn?: string | null; openInRequest?: string | null } = {},
): string {
  const path = `${SHELL_PATHS.otherPerson}?${OTHER_PERSON_PARAM}=${encodeURIComponent(userId)}&${OTHER_CHAPTER_PARAM}=${encodeURIComponent(chapterId)}`;
  return [
    path,
    openIn && `${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(openIn)}`,
    openInRequest && `${REQUEST_PARAM}=${encodeURIComponent(openInRequest)}`,
  ]
    .filter(Boolean)
    .join("&");
}

/**
 * A request between chapters, as web's `?request=`, or every one waiting
 * (`REQUESTS_ALL`).
 */
export const REQUEST_PARAM = WEB_ADDRESS_PARAMS.messages.request;
export function requestPath(requestId: string): string {
  return `${SHELL_PATHS.messageRequest}?${REQUEST_PARAM}=${encodeURIComponent(requestId)}`;
}

/** One event on a council's calendar (#8909), as web's `?council-event=`. */
export const COUNCIL_EVENT_PARAM = WEB_ADDRESS_PARAMS.councilEvents.event;
export function councilEventPath(eventId: string): string {
  return `${SHELL_PATHS.councilEvent}?${COUNCIL_EVENT_PARAM}=${encodeURIComponent(eventId)}`;
}
/** A council's New event, on a day where it was opened from one. */
export function newCouncilEventPath(day?: string): string {
  return day
    ? `${SHELL_PATHS.councilEventNew}?${EVENT_DAY_PARAM}=${encodeURIComponent(day)}`
    : SHELL_PATHS.councilEventNew;
}
export function councilEventEditPath(eventId: string): string {
  return `${SHELL_PATHS.councilEventNew}?${COUNCIL_EVENT_PARAM}=${encodeURIComponent(eventId)}`;
}
export function councilEventChapterPath(
  eventId: string,
  chapterId: string,
): string {
  return `${SHELL_PATHS.councilEventChapter}?${COUNCIL_EVENT_PARAM}=${encodeURIComponent(eventId)}&${COUNCIL_CHAPTER_PARAM}=${encodeURIComponent(chapterId)}`;
}

/**
 * An album's screen's names: which album (`id`, as today's `/photo-album`
 * and the link table's phone row name it), and `add=1` when a new album
 * opens straight into Add photos.
 */
export const ALBUM_PARAM = "id";
export const ALBUM_ADD_PARAM = "add";

/** One album, `/photo-album?id=<id>` (#7694), pushed from Photos; `add` opens Add photos once. */
export function albumPath(albumId: string, { add = false } = {}): string {
  const path = `${SHELL_PATHS.photoAlbum}?${ALBUM_PARAM}=${encodeURIComponent(albumId)}`;
  return add ? `${path}&${ALBUM_ADD_PARAM}=1` : path;
}

/** The Directory's name for the list it opens on (`directoryListAsked`). */
export const DIRECTORY_LIST_PARAM = "list";

/**
 * The Directory, `/directory`, or opened on one of its lists: Invited
 * (`/directory?list=invited`), as Members and invites' "Invited, not joined
 * yet" opens it, and the members, as a council's ask to join does. Web's
 * are `/members?tab=`.
 */
export function directoryPath(list?: "invited" | "actives"): string {
  return list
    ? `${PLACE_PATHS.directory}?${DIRECTORY_LIST_PARAM}=${list}`
    : PLACE_PATHS.directory;
}

/**
 * The Directory with its Invite sheet open once (#8191), where New's Invite
 * opens it: `/directory?new=1`, as web's New opens a page's own form by
 * the same one-shot mark.
 */
export const DIRECTORY_INVITE_PATH = `${PLACE_PATHS.directory}?${ONE_SHOT_ADDRESS_PARAMS.new}=1`;

/** Resources' name for the place it stands in (3C3, #7295). */
export const RESOURCES_FOLDER_PARAM = "folder";

/**
 * The path of Resources standing in a place, `/resources?folder=<key>`,
 * or the top with no key. A place is keyed as `buildResourceIndex` keys it
 * (a folder's id, or `gap:<id>` for the "…" row), as web's `?folder=` is.
 */
export function resourcesPath(key: string | null): string {
  return key
    ? `${PLACE_PATHS.resources}?${RESOURCES_FOLDER_PARAM}=${encodeURIComponent(key)}`
    : PLACE_PATHS.resources;
}

/**
 * Resources opened on today's Minutes view (3C13, #7305), the phone's twin of
 * web's `/documents?type=minutes`: the param and value both apps share
 * (`@repo/validation` `document-links`). With no folder named it stands in
 * the Minutes folder (`placeFromAddress`).
 */
export const RESOURCES_TYPE_PARAM = DOCUMENTS_TYPE_PARAM;

/** Resources' names for Backwork (`view=backwork`) and one class in it, web's own. */
export const RESOURCES_VIEW_PARAM = WEB_ADDRESS_PARAMS.documents.view;
export const RESOURCES_CLASS_PARAM = WEB_ADDRESS_PARAMS.documents.class;
export const RESOURCES_BACKWORK_VIEW = "backwork";

/** Backwork, or one class in it by its key (`backworkClassKey`). */
export function backworkPath(classKey?: string): string {
  const path = `${PLACE_PATHS.resources}?${RESOURCES_VIEW_PARAM}=${RESOURCES_BACKWORK_VIEW}`;
  return classKey
    ? `${path}&${RESOURCES_CLASS_PARAM}=${encodeURIComponent(classKey)}`
    : path;
}

/** Upload to Backwork, with the class it is opened from filled in. */
export function backworkUploadPath(
  course?: BackworkCourseFields | null,
): string {
  return `${SHELL_PATHS.backworkUpload}${backworkUploadSearch(course)}`;
}

/** The file of an upload to open, by its own id or its draft's. */
export const BACKWORK_FILE_PARAM = WEB_ADDRESS_PARAMS.backworkUpload.file;
export const backworkUploadFilePath = (id: string): string =>
  `${SHELL_PATHS.backworkUploadFile}?${BACKWORK_FILE_PARAM}=${encodeURIComponent(id)}`;

/** Resources standing in the Minutes folder, for a hand-off from today's routes. */
export const RESOURCES_MINUTES_PATH = `${PLACE_PATHS.resources}?${RESOURCES_TYPE_PARAM}=${MINUTES_TYPE_PARAM_VALUE}`;

/** Resources' Permissions screen's name for its folder or file (3C9). */
export const RESOURCE_ACCESS_ID_PARAM = "id";

/**
 * Upload over Resources (3C6, #7298), preset to a folder by its full name,
 * or the top with none.
 */
export function resourceUploadPath(folder: string | null): string {
  return folder
    ? `${SHELL_PATHS.resourceUpload}?${RESOURCES_FOLDER_PARAM}=${encodeURIComponent(folder)}`
    : SHELL_PATHS.resourceUpload;
}

/** A folder's or a file's Permissions, by its id. */
export function resourceAccessPath(id: string): string {
  return `${SHELL_PATHS.resourceAccess}?${RESOURCE_ACCESS_ID_PARAM}=${encodeURIComponent(id)}`;
}

/**
 * Resources' file viewer's names for its file (3C8), and where it was opened,
 * which is no name `moveScreenFor` knows: its timings go by one name.
 */
export const RESOURCE_FILE_ID_PARAM = "id";
export const RESOURCE_FILE_FROM_PARAM = "opened";

/** A file opened in the phone's viewer, by its id. */
export function resourceFilePath(id: string, from: FileFrom): string {
  return `${SHELL_PATHS.resourceFile}?${RESOURCE_FILE_ID_PARAM}=${encodeURIComponent(id)}&${RESOURCE_FILE_FROM_PARAM}=${from}`;
}

/** The event screen's names for its event, Ask to be excused, and tab. */
export const EVENT_ID_PARAM = "id";
export const EVENT_EXCUSE_PARAM = "excuse";
export const EVENT_TAB_PARAM = "tab";

/**
 * The path of one event's screen, `/event?id=<id>` (#7005), with
 * `excuse=1` to open Ask to be excused as it opens (a link's Can't make it),
 * or `tab=people` to open on People, where attendance is marked (#7006;
 * Paul, 2026-12-14).
 */
export function eventPath(
  eventId: string,
  options?: { excuse?: boolean; tab?: "people" },
): string {
  let path = `${SHELL_PATHS.event}?${EVENT_ID_PARAM}=${encodeURIComponent(eventId)}`;
  if (options?.excuse) path += `&${EVENT_EXCUSE_PARAM}=1`;
  if (options?.tab) path += `&${EVENT_TAB_PARAM}=${options.tab}`;
  return path;
}

/** The minutes part screen's name for which part, beside the event's `id`. */
export const MINUTES_PART_PARAM = "part";

/**
 * The path of one part of an event's posted minutes,
 * `/minutes-part?id=<event>&part=<part>` (#7287): Announcements,
 * Discussion, the transcript, pushed from its Notes row.
 */
export function minutesPartPath(eventId: string, part: string): string {
  return `${SHELL_PATHS.minutesPart}?${EVENT_ID_PARAM}=${encodeURIComponent(eventId)}&${MINUTES_PART_PARAM}=${encodeURIComponent(part)}`;
}

/** A part of minutes with no event names them by this (#7809). */
export const MINUTES_MEETING_PARAM = "meeting";

/**
 * A part of posted minutes with no event (#7809),
 * `/minutes-part?meeting=<minutes>&part=<part>`.
 */
export function meetingMinutesPartPath(
  meetingId: string,
  part: string,
): string {
  return `${SHELL_PATHS.minutesPart}?${MINUTES_MEETING_PARAM}=${encodeURIComponent(meetingId)}&${MINUTES_PART_PARAM}=${encodeURIComponent(part)}`;
}

/**
 * Posted minutes with no event, read on their own screen (#7809),
 * `/meeting?id=<minutes>`.
 */
export function meetingMinutesPath(meetingId: string): string {
  return `${SHELL_PATHS.meeting}?${MINUTES_ID_PARAM}=${encodeURIComponent(meetingId)}`;
}

/** The minutes editor's name for which minutes. */
export const MINUTES_ID_PARAM = "id";

/**
 * The path of the one-page minutes editor, `/minutes?id=<minutes>`
 * (#7288): a draft written by hand, or posted minutes' Edit minutes.
 */
export function minutesPath(meetingId: string): string {
  return `${SHELL_PATHS.minutes}?${MINUTES_ID_PARAM}=${encodeURIComponent(meetingId)}`;
}

/** The address's name for the day Calendar opens on (`day=YYYY-MM-DD`). */
export const CALENDAR_DAY_PARAM = "day";

/** Calendar from one day on, `/calendar?day=<YYYY-MM-DD>` (#7009). */
export function calendarDayPath(day: string): string {
  return `${TABS.calendar.path}?${CALENDAR_DAY_PARAM}=${encodeURIComponent(day)}`;
}

/** The address's name for the thread Ask shows: its key on this phone. */
export const ASK_THREAD_PARAM = "thread";

/** One thread, `/ask?thread=<key>` (#8548), by a key `useAskThreads` gave. */
export function askThreadPath(key: string): string {
  return `${SHELL_PATHS.ask}?${ASK_THREAD_PARAM}=${encodeURIComponent(key)}`;
}

/** Every thread, over the one it was opened from. */
export function askThreadsPath(key: string): string {
  return `${SHELL_PATHS.askThreads}?${ASK_THREAD_PARAM}=${encodeURIComponent(key)}`;
}

/** The address's name for the task a task's screen shows. */
export const TASK_ID_PARAM = "id";

/** The path of one task's screen, `/task?id=<id>` (#7007). */
export function taskPath(taskId: string): string {
  return `${SHELL_PATHS.task}?${TASK_ID_PARAM}=${encodeURIComponent(taskId)}`;
}

/** What a link for one chapter names: the chapter, and the screen in it. */
export const IN_SPACE_PARAMS = { space: "space", to: "to" } as const;

/** `screen` in one of the member's chapters, whichever is open (#9371). */
export function inSpacePath(spaceId: string, screen: string): string {
  const { space, to } = IN_SPACE_PARAMS;
  return `${SHELL_PATHS.inSpace}?${new URLSearchParams({ [space]: spaceId, [to]: screen })}`;
}

/** New event's name for the day it opens on (`/event-new?day=`). */
export const EVENT_DAY_PARAM = "day";

/**
 * New event, `/event-new`, or `/event-new?day=<YYYY-MM-DD>` on a day
 * (3A9, #7008): web's `/events?new=1&day=`.
 */
export function newEventPath(day?: string): string {
  return day
    ? `${SHELL_PATHS.eventNew}?${EVENT_DAY_PARAM}=${encodeURIComponent(day)}`
    : SHELL_PATHS.eventNew;
}

/** The Find a time Schedule New event opens filled in from (`?schedule=`). */
export const EVENT_SCHEDULE_PARAM = "schedule";

/**
 * New event filled in from a Find a time's time (#7590),
 * `/event-new?schedule=<key>`: the key of the Schedule the card handed
 * (`handFindTimeSchedule`), which the screen reads back.
 */
export function scheduleEventPath(key: string): string {
  return `${SHELL_PATHS.eventNew}?${EVENT_SCHEDULE_PARAM}=${encodeURIComponent(key)}`;
}

/** The event New event is filled in from, an event's Duplicate (#7897). */
export const EVENT_DUPLICATE_PARAM = "duplicate";

/**
 * An event's Duplicate (#7897), `/event-new?duplicate=<id>`: web's
 * `/events?new=1&duplicate=<id>`.
 */
export function duplicateEventPath(eventId: string): string {
  return `${SHELL_PATHS.eventNew}?${EVENT_DUPLICATE_PARAM}=${encodeURIComponent(eventId)}`;
}

/** New event filled in from one of last year's suggestions (#7811). */
export const EVENT_LAST_YEAR_PARAM = "suggestion";

/**
 * This time last year's Add to calendar (#7811),
 * `/event-new?suggestion=<id>`: web's `/events?new=1&suggestion=<id>`.
 */
export function lastYearEventPath(suggestionId: string): string {
  return `${SHELL_PATHS.eventNew}?${EVENT_LAST_YEAR_PARAM}=${encodeURIComponent(suggestionId)}`;
}

/** An event's Edit, `/event-edit?id=<id>` (3A9, #7008). */
export function eventEditPath(eventId: string): string {
  return `${SHELL_PATHS.eventEdit}?${EVENT_ID_PARAM}=${encodeURIComponent(eventId)}`;
}

/**
 * A task's Duplicate (#7897), `/task-new?duplicate=<id>`: web's
 * `/events?new=task&duplicate=<id>`.
 */
export function duplicateTaskPath(taskId: string): string {
  return `${SHELL_PATHS.taskNew}?${EVENT_DUPLICATE_PARAM}=${encodeURIComponent(taskId)}`;
}

/** New task's address for a suggested task's Change before creating. */
export const TASK_SUGGESTION_PARAM = "suggestion";

/**
 * Change before creating (#7976), `/task-new?suggestion=1`: New task's
 * screen, opened on what the card handed (`handSuggestionChange`).
 */
export function changeSuggestionPath(): string {
  return `${SHELL_PATHS.taskNew}?${TASK_SUGGESTION_PARAM}=1`;
}

/** New event's address for a suggested task's Create event (#8159). */
export const EVENT_SUGGESTION_PARAM = "made-from";

/**
 * Create event on a suggested task's card (#8159),
 * `/x/event-new?made-from=suggestion`: New event's screen, opened on what
 * the card handed (`handSuggestionEvent`), pushed over the meeting so Back
 * comes to it again.
 */
export function suggestionEventPath(): string {
  return `${SHELL_PATHS.eventNew}?${EVENT_SUGGESTION_PARAM}=suggestion`;
}

/** New task's address for Make a task on a minutes row (#6062). */
export const TASK_ITEM_PARAM = "item";

/**
 * Make a task (#6062), `/task-new?item=1`: New task's screen, opened on
 * the action item the row handed (`handActionItemTask`).
 */
export function makeTaskOfItemPath(): string {
  return `${SHELL_PATHS.taskNew}?${TASK_ITEM_PARAM}=1`;
}

/** A task's Edit, `/task-edit?id=<id>` (3A9, #7008). */
export function taskEditPath(taskId: string): string {
  return `${SHELL_PATHS.taskEdit}?${TASK_ID_PARAM}=${encodeURIComponent(taskId)}`;
}

/** The address's name for the posting a posting's screen or its Edit shows. */
export const POSTING_ID_PARAM = "posting";

/** Tasks on one of its scopes, `/tasks?whose=<scope>`, as web's. */
export function tasksPath(whose: TaskViewScope): string {
  return `${SHELL_PATHS.tasks}?${WEB_ADDRESS_PARAMS.events.whose}=${whose}`;
}

/**
 * Tasks with one up for grabs scrolled to and held, `/tasks?posting=<id>`
 * (#7713), as web's.
 */
export function tasksPostingPath(postingId: string): string {
  return `${SHELL_PATHS.tasks}?${POSTING_ID_PARAM}=${encodeURIComponent(postingId)}`;
}

/** A posting up for grabs on its own screen, `/posting?posting=<id>` (#7840). */
export function postingPath(postingId: string): string {
  return `${SHELL_PATHS.posting}?${POSTING_ID_PARAM}=${encodeURIComponent(postingId)}`;
}

/**
 * A posting's Edit, `/task-edit?posting=<id>` (#7840): the task form in
 * its `posting` mode, as web's `&posting=<id>&edit=1`.
 */
export function postingEditPath(postingId: string): string {
  return `${SHELL_PATHS.taskEdit}?${POSTING_ID_PARAM}=${encodeURIComponent(postingId)}`;
}

/** The path of a search inside one conversation (#6993). */
export function channelSearchPath(channelId: string): string {
  return `${SHELL_PATHS.channelSearch}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(channelId)}`;
}

/** The path of one conversation's pinned messages (#6993). */
export function channelPinnedPath(channelId: string): string {
  return `${SHELL_PATHS.channelPinned}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(channelId)}`;
}

/** The address's name for which of the message's files, beside `channel` and `message`. */
export const CHAT_FILE_PARAM = "file";

/** The path of one message's PDF, opened to read. */
export function chatFilePath(file: {
  channelId: string;
  messageId: string;
  fileId: string;
}): string {
  return `${SHELL_PATHS.chatFile}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(file.channelId)}&${CHAT_LINK_MESSAGE_PARAM}=${encodeURIComponent(file.messageId)}&${CHAT_FILE_PARAM}=${encodeURIComponent(file.fileId)}`;
}

/** The path of one channel's Links (#7871). */
export function channelLinksPath(channelId: string): string {
  return `${SHELL_PATHS.channelLinks}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(channelId)}`;
}

/** The address's name for which plus form opens, beside `channel`. */
export const CREATE_KIND_PARAM = "kind";

/**
 * The path of one plus form,
 * `/channel-create?channel=<id>&kind=poll|event|find_time|task` (#7037,
 * #7090): a form with several sections to fill in is a pushed screen, not a sheet
 * (`frapp-ui.md` § Sheet).
 */
export function createPath(channelId: string, kind: CreateKind): string {
  return `${SHELL_PATHS.channelCreate}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(channelId)}&${CREATE_KIND_PARAM}=${encodeURIComponent(kind)}`;
}

/**
 * Whether a carried path (a landing's `then`) is one of the app's own routes:
 * one leading slash, never `//host` or `/\host`, which would name another
 * site.
 */
export function isOwnPath(path: unknown): path is string {
  return typeof path === "string" && /^\/(?![/\\])/.test(path);
}

/**
 * A tab's path is opened by going down to the tabs, never pushed over them,
 * with or without the day it opens on (`calendarDayPath`).
 */
export function isTabPath(path: string): boolean {
  const [page = ""] = path.split("?");
  return TAB_KEYS.some((key) => TABS[key].path === page);
}

/**
 * The routes a council's space does not serve: every page of them reads a
 * chapter route that refuses a council (`hasShellPlace`). The gate sends an
 * account that lands on one to the app's first page.
 */
export const CHAPTER_ONLY_PATHS: readonly string[] = [
  SHELL_PATHS.tasks,
  PLACE_PATHS.resources,
  SHELL_PATHS.resourceUpload,
  SHELL_PATHS.backworkUpload,
  SHELL_PATHS.backworkUploadFile,
  SHELL_PATHS.resourceAccess,
  SHELL_PATHS.resourceFile,
  PLACE_PATHS.recruitment,
  SHELL_PATHS.bidVote,
  PLACE_PATHS.photos,
  SHELL_PATHS.photoAlbum,
  SHELL_PATHS.suggestions,
  SHELL_PATHS.suggestion,
];

/**
 * The routes only a council's space serves: a chapter's space sends a
 * visit to the app's first page, as web's gate moves one off `/chapters`.
 */
export const COUNCIL_ONLY_PATHS: readonly string[] = [
  SHELL_PATHS.councilChapters,
  SHELL_PATHS.councilChapter,
  SHELL_PATHS.councilRecruitment,
  SHELL_PATHS.councilCandidate,
  SHELL_PATHS.councilRecruitmentChapter,
  SHELL_PATHS.councilForm,
  SHELL_PATHS.councilEvent,
  SHELL_PATHS.councilEventChapter,
  SHELL_PATHS.councilEventNew,
];

/** Each new action's symbol in the bar's Start. */
export const NEW_ACTION_SYMBOLS: Record<PhoneNewActionKey, SymbolName> = {
  newMinutes: "minutes",
  newEvent: "event",
  newTask: "task",
  invite: "invite",
  message: "message",
  logHours: "hours",
  study: "study",
  upload: "upload",
};

type NotOnPhone = "hostCheckIn" | "search";

/**
 * The New list's actions the phone's bar starts: all but Host check-in and
 * Search. There are no codes in the new Frapp (Paul, 2026-12-06, #7005):
 * attendance is the officer's Take attendance on the event's screen. Search
 * is the bar itself (#9140).
 */
export function phoneNewActions<T extends string>(
  available: readonly T[],
): Exclude<T, NotOnPhone>[] {
  return available.filter(
    (key): key is Exclude<T, NotOnPhone> =>
      key !== "hostCheckIn" && key !== "search",
  );
}

/** What the phone's bar starts (`phoneNewActions`). */
export type PhoneNewActionKey = Exclude<NewActionKey, NotOnPhone>;

/**
 * Points and hours' Waiting for review (#7897 row 12), where an approver's
 * "<Name> logged hours" notice and a chat hours card's Review open: the
 * `service-review` setting's own home.
 */
export function serviceReviewPath(): string {
  const home = settingEntryById("service-review")?.home;
  return settingsPageRoute(
    { id: home?.page ?? "points-and-hours" },
    { tab: home?.tab, view: home?.view },
  );
}

/**
 * One page of the phone's two Settings lists (3F, #6456),
 * `/settings-page?page=<id>`: the same pages as web's window.
 */
export function settingsPageRoute(
  page: { id: string },
  options: {
    straight?: boolean;
    view?: SettingsPageView;
    /** The tier, role or group that screen opens (3F5, #7447). */
    item?: string;
    /** The past semester whose study hours it opens someone in (#8758). */
    semester?: string;
    /** A feature page's tab (3F7, #7449). A list it opens has none. */
    tab?: string;
    /** One permission, opened from a feature page's row. */
    can?: string;
    /** The row it opens scrolled to (#8526). */
    setting?: string;
  } = {},
): string {
  let route = `${SHELL_PATHS.settingsPage}?page=${encodeURIComponent(page.id)}`;
  // A list a page opens as its own screen (3F2, #7444): Notifications'
  // Conversations you changed, Chat's Blocked members, Chapter › Chat's
  // reports (3F7).
  if (options.view) route = `${route}&view=${options.view}`;
  // The tier, role or group that screen opens (3F5, #7447).
  if (options.item) route = `${route}&item=${encodeURIComponent(options.item)}`;
  if (options.semester)
    route = `${route}&semester=${encodeURIComponent(options.semester)}`;
  if (options.tab && !options.view)
    route = `${route}&tab=${encodeURIComponent(options.tab)}`;
  if (options.can) route = `${route}&can=${encodeURIComponent(options.can)}`;
  if (options.setting)
    route = `${route}&setting=${encodeURIComponent(options.setting)}`;
  // A chair's one area, opened in the list's place: its back goes to the
  // Chapter tab, not to a list of one.
  return options.straight ? `${route}&straight=1` : route;
}

/**
 * What an address says of how its screen opens, and not of which one it is: an
 * event's first tab and its Ask to be excused, a suggestion's Edit, a form
 * opened once, a settings page with no list behind it (`straight`).
 */
export const OPENING_PARAMS: ReadonlySet<string> = new Set([
  EVENT_TAB_PARAM,
  EVENT_EXCUSE_PARAM,
  SUGGESTION_EDIT_PARAM,
  ONE_SHOT_ADDRESS_PARAMS.new,
  "straight",
]);

/**
 * What a screen takes off its own route once it has acted on it: a message to
 * go to, a form or Add photos to open, and how a channel or the tabs come up.
 */
export const ONE_SHOT_PARAMS: readonly string[] = [
  CHAT_LINK_MESSAGE_PARAM,
  ONE_SHOT_ADDRESS_PARAMS.new,
  ALBUM_ADD_PARAM,
  STILL_PARAM,
  RESUME_PARAM,
  LANDING_THEN_PARAM,
];

/** Chapter profile › School and council, where a council's link stands (#8916). */
export const SCHOOL_AND_COUNCIL_PATH = settingsPageRoute(
  { id: "chapter-profile" },
  { view: "type" },
);

/** What you are notified of, from the list of them. */
export const NOTIFICATION_SETTINGS_PATH = settingsPageRoute({
  id: "notifications",
});

/** Recruitment in Settings, at the card channel (#8526). */
export const CARD_CHANNEL_PATH = settingsPageRoute(
  { id: "recruitment" },
  { setting: "card-channel" },
);

/**
 * An old settings link's place in the new tree (3F10, #7452): its page
 * (`settingsPageRoute`), or its list for a link to a group: your Profile
 * holds your own. `null` for a link with no page of its own, which the flip
 * map (`frapp/flip-map.ts`) opens on your Profile.
 */
export function oldSettingsLinkPath(link: OldSettingsLink): string | null {
  if (link.to === "today") return null;
  if (link.to === "group") {
    return link.area === "chapter"
      ? PLACE_PATHS.chapterSettings
      : TABS.profile.path;
  }
  return settingsPageRoute(
    { id: link.home.page },
    { tab: link.home.tab, view: link.home.view, item: link.item },
  );
}
