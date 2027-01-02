"use client";

import { useEffect, type ComponentType, type ReactNode } from "react";
import {
  settingsAddress,
  settingsPageBySlug,
} from "@repo/hooks/settings-pages";
import { timing } from "@repo/theme/tokens";
import { LOADING_WORDS } from "@repo/validation";
import { HoldContent } from "@repo/ui/web/hold-content";
import { SkeletonRecord } from "@repo/ui/web/skeleton";
import {
  ALL_SETTINGS_PAGES,
  settingsPageCode,
} from "../settings/settings-page-views";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import {
  isLevel,
  partsOf,
  recordAt,
  type LevelKind,
  type RecordKind,
} from "./opens-as";
import { ALL_BOXES } from "./box-views";
import { view, warmQuietly, type View } from "./page-code";

/**
 * The shell's pages, drawn by the shell (#9423).
 *
 * Next draws a page from what the web server answers for its address. After
 * a deploy that answer is a newer build's, and Next then loads the whole app
 * again to show it: opening Settings took three to five seconds on
 * production. So the shell holds every page itself and picks one by the
 * address. A move (`screen-history.ts`) asks the server nothing, and the
 * pages' code is fetched while the app is idle, so it is there after the
 * build it came from is gone.
 *
 * The route files stay: they serve an address opened from outside, with its
 * title and its not-found. An old address goes on to its page by the same
 * rules either way (`moved-addresses.ts`).
 */

/** A record's pane while its code is on the way. */
function RecordLoading() {
  return (
    <Pane>
      <PaneHeader title={LOADING_WORDS.label} titleHidden />
      <PaneBody>
        <SkeletonRecord label={LOADING_WORDS.label} />
      </PaneBody>
    </Pane>
  );
}

const record = (load: () => Promise<ComponentType<object>>) =>
  view(load, RecordLoading);

const chat = view(() =>
  import("../chat/chat-pages").then((page) => page.ChatPage),
);
const messages = view(() =>
  import("../chat/chat-pages").then((page) => page.MessagesPage),
);
const formResponses = record(() =>
  import("../chat/form-responses-record").then(
    (page) => page.FormResponsesRecord,
  ),
);
const calendar = view(() =>
  import("../calendar/calendar-place").then((page) => page.CalendarPlace),
);
const calendarRecord = record(() =>
  import("../events/calendar-record").then((page) => page.CalendarRecord),
);
const meeting = record(() =>
  import("../events/meeting-record").then((page) => page.MeetingRecord),
);
const resources = view(() =>
  import("../resources/resources-page").then((page) => page.ResourcesPage),
);
const file = record(() =>
  import("../resources/resource-file").then((page) => page.FileRecord),
);
const backworkFile = record(() =>
  import("../resources/backwork/backwork-file-record").then(
    (page) => page.BackworkFileRecord,
  ),
);
const permissions = record(() =>
  import("../resources/resource-access").then((page) => page.PermissionsRecord),
);
const upload = record(() =>
  import("../resources/resource-upload").then((page) => page.UploadRecord),
);
const importFolder = record(() =>
  import("../resources/folder-import").then((page) => page.ImportRecord),
);
const driveSettings = record(() =>
  import("../resources/drive-settings").then((page) => page.DriveRecord),
);
const driveAccess = record(() =>
  import("../resources/drive-settings").then((page) => page.DriveAccessRecord),
);
const newMinutes = record(() =>
  import("../resources/new-minutes").then((page) => page.NewMinutesRecord),
);
const backworkUpload = view(() =>
  import("../resources/backwork/backwork-upload-page").then(
    (page) => page.BackworkUploadPage,
  ),
);
const directory = view(() =>
  import("../directory/directory-page").then((page) => page.DirectoryPage),
);
const memberPoints = record(() =>
  import("../directory/member-points").then((page) => page.MemberPoints),
);
const profile = record(() =>
  import("../profile/profile-page").then((page) => page.ProfilePage),
);
const recruitment = view(() =>
  import("../recruitment/recruitment-page").then(
    (page) => page.RecruitmentPage,
  ),
);
const recruitmentRecord = record(() =>
  import("../recruitment/recruitment-record").then(
    (page) => page.RecruitmentRecord,
  ),
);
const photos = view(() =>
  import("../photos/photos-page").then((page) => page.PhotosPage),
);
/** A window over the page: until its code is here, the page stands alone. */
const settings = view(
  () =>
    import("../settings/settings-window").then((page) => page.SettingsWindow),
  HoldContent,
);
const serviceReview = record(() =>
  import("../settings/service-review-page").then(
    (page) => page.ServiceReviewPage,
  ),
);
const channelReports = record(() =>
  import("../settings/channel-reports-page").then(
    (page) => page.ChannelReportsPage,
  ),
);
const whatsNew = record(() =>
  import("./whats-new-page").then((page) => page.WhatsNewPage),
);
const suggestions = record(() =>
  import("../suggestions/suggestions-page").then(
    (page) => page.SuggestionsPage,
  ),
);
const suggestionRecord = record(() =>
  import("../suggestions/suggestion-record").then(
    (page) => page.SuggestionRecord,
  ),
);
const setup = view(() => import("./setup-page").then((page) => page.SetupPage));
const chapters = view(() =>
  import("../council/chapters-page").then((page) => page.ChaptersPage),
);
const chapterRecord = record(() =>
  import("../council/chapter-record").then((page) => page.ChapterRecord),
);
const councilCalendar = view(() =>
  import("../council/events-page").then((page) => page.CouncilEventsPage),
);
const councilEventRecord = record(() =>
  import("../council/event-record").then((page) => page.CouncilEventRecord),
);
const councilRecruitment = view(() =>
  import("../council/recruitment-page").then(
    (page) => page.CouncilRecruitmentPage,
  ),
);

const councilRecruitmentRecord = record(() =>
  import("../council/recruitment-record").then(
    (page) => page.CouncilRecruitmentRecord,
  ),
);

/** What a pane draws. */
export type Drawn = {
  warm: () => Promise<unknown>;
  draw: () => ReactNode;
};

const drawnBy = ({ warm, Draw }: View<object>): Drawn => ({
  warm,
  draw: () => <Draw />,
});

/** A place, and each of its own levels. */
const PAGES: Readonly<Record<string, Drawn>> = {
  "/chat": drawnBy(chat),
  "/messages": drawnBy(messages),
  "/events": drawnBy(calendar),
  "/documents": drawnBy(resources),
  "/backwork/upload": drawnBy(backworkUpload),
  "/members": drawnBy(directory),
  "/rush": drawnBy(recruitment),
  "/photos": drawnBy(photos),
  "/setup": drawnBy(setup),
  "/chapters": drawnBy(chapters),
  "/council-events": drawnBy(councilCalendar),
  "/recruitment": drawnBy(councilRecruitment),
};

/**
 * What each record draws, over a page (`opens-as.ts`). A level of a place (a
 * folder, an album, a conversation) is drawn by the place's own page.
 */
const RECORDS: Readonly<
  Record<Exclude<RecordKind, "settings" | LevelKind>, Drawn>
> = {
  event: drawnBy(calendarRecord),
  "edit-event": drawnBy(calendarRecord),
  "new-event": drawnBy(calendarRecord),
  "council-visit": drawnBy(calendarRecord),
  task: drawnBy(calendarRecord),
  "edit-task": drawnBy(calendarRecord),
  "new-task": drawnBy(calendarRecord),
  posting: drawnBy(calendarRecord),
  "edit-posting": drawnBy(calendarRecord),
  minutes: drawnBy(meeting),
  transcript: drawnBy(meeting),
  "edit-minutes": drawnBy(calendarRecord),
  file: drawnBy(file),
  "backwork-file": drawnBy(backworkFile),
  permissions: drawnBy(permissions),
  upload: drawnBy(upload),
  "import-folder": drawnBy(importFolder),
  "drive-settings": drawnBy(driveSettings),
  "drive-access": drawnBy(driveAccess),
  "new-minutes": drawnBy(newMinutes),
  "form-responses": drawnBy(formResponses),
  profile: drawnBy(profile),
  "member-points": drawnBy(memberPoints),
  prospect: drawnBy(recruitmentRecord),
  "bid-vote": drawnBy(recruitmentRecord),
  "signup-form": drawnBy(recruitmentRecord),
  "signup-code": drawnBy(recruitmentRecord),
  candidate: drawnBy(councilRecruitmentRecord),
  "recruiting-chapter": drawnBy(councilRecruitmentRecord),
  "council-form": drawnBy(councilRecruitmentRecord),
  "council-chapter": drawnBy(chapterRecord),
  "council-event": drawnBy(councilEventRecord),
  "edit-council-event": drawnBy(councilEventRecord),
  "new-council-event": drawnBy(councilEventRecord),
  suggestions: drawnBy(suggestions),
  suggestion: drawnBy(suggestionRecord),
  "edit-suggestion": drawnBy(suggestionRecord),
  "new-suggestion": drawnBy(suggestionRecord),
  "service-review": drawnBy(serviceReview),
  "channel-reports": drawnBy(channelReports),
  "whats-new": drawnBy(whatsNew),
};

/** Every page's code, the ones opened most first. */
const ALL_PAGES: readonly (() => Promise<unknown>)[] = [
  ...new Set([
    chat.warm,
    messages.warm,
    calendar.warm,
    calendarRecord.warm,
    resources.warm,
    settings.warm,
    ...[...Object.values(PAGES), ...Object.values(RECORDS)].map(
      ({ warm }) => warm,
    ),
    ...ALL_BOXES,
    ...ALL_SETTINGS_PAGES,
  ]),
];

/** The Settings window, which reads its page from the address itself. */
function settingsAt(pathname: string): Drawn | null {
  const at = settingsAddress(pathname);
  if (!at) return null;
  return at.slug === undefined || settingsPageBySlug(at.area, at.slug)
    ? {
        // The window's code and its open page's side by side, not one after
        // the other.
        warm: () =>
          Promise.all([settings.warm(), settingsPageCode(at.area, at.slug)]),
        draw: () => <settings.Draw {...at} />,
      }
    : null;
}

/** What an address's pane draws, `null` for an address left to Next. */
export function drawnAt(address: string): Drawn | null {
  const { pathname } = partsOf(address);
  const opens = recordAt(address);
  if (opens?.kind === "settings") return settingsAt(pathname);
  if (opens && !isLevel(opens.kind)) return RECORDS[opens.kind];
  return Object.hasOwn(PAGES, pathname) ? PAGES[pathname]! : null;
}

/** Whether the shell draws the page at a path, whatever its query says. */
export const isOwnPage = (pathname: string): boolean =>
  drawnAt(pathname) !== null;

/**
 * Fetches every page's code once the app is idle, one at a time, so a press
 * waits on nothing and a version that goes out later can't take a page away.
 */
export function useKeepPagesReady(): void {
  useEffect(() => {
    let stopped = false;
    const waiting = [...ALL_PAGES];
    const next = () => {
      const one = waiting.shift();
      if (stopped || !one) return;
      void warmQuietly(one).then(() => whenIdle(next));
    };
    whenIdle(next);
    return () => {
      stopped = true;
    };
  }, []);
}

function whenIdle(run: () => void): void {
  // Safari has no idle callback.
  if (typeof window.requestIdleCallback !== "function") {
    window.setTimeout(run, timing.pageWarmIdle);
  } else window.requestIdleCallback(run, { timeout: timing.pageWarmIdle });
}
