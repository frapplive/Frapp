import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CONTROLLERS = join(__dirname, '../controllers');

/**
 * Every place `@FreeTier()` stands, read from the source: `Class` for a whole
 * controller, `Class.method` for one route.
 */
function freeTierRoster(): string[] {
  const found: string[] = [];
  for (const file of readdirSync(CONTROLLERS)) {
    if (!file.endsWith('.controller.ts')) continue;
    const lines = readFileSync(join(CONTROLLERS, file), 'utf8').split('\n');
    let owner = '';
    lines.forEach((line, index) => {
      owner = /^export class (\w+)/.exec(line)?.[1] ?? owner;
      const marker = /^( *)@FreeTier\(/.exec(line);
      if (!marker) return;
      const rest = lines.slice(index + 1);
      const pattern = marker[1]
        ? /^ {2}(?:async )?(\w+)\(/
        : /^export class (\w+)/;
      const name = rest.map((next) => pattern.exec(next)?.[1]).find(Boolean);
      found.push(marker[1] ? `${owner}.${name}` : `${name}`);
    });
  }
  return found.sort();
}

/**
 * What a chapter that isn't paying can still change (#8877). A new entry is a
 * decision about what stays free, so it is added here by hand.
 */
const ROSTER = {
  chat: [
    'ActivityController.clearLinkState',
    'ActivityController.getNeedsYou',
    'ActivityController.markRead',
    'ActivityController.setLinkState',
    'ActivityController.snooze',
    'ActivityController.startUnread',
    'ActivityController.unsnooze',
    'ChatBackgroundController',
    'ChatBookmarkController',
    'ChatController',
    'ChatFormController',
    'ChatImportantController',
    'ChatOrderController',
    'ChatReminderController',
    'ChatScheduledMessageController',
    'ChatSidebarController',
    'ChatThreadController',
    'ChatTimeoutController',
    'DiscordAuthorLinkController',
    'FrappLinkController',
    'GifController',
    'NotificationController.clearNotifications',
    'NotificationController.listNotifications',
    'NotificationController.markAllRead',
    'NotificationController.markRead',
    'PhotoAlbumController',
    'PollController',
    // Only the settings about chat, inviting and privacy (`fields`).
    'ChapterConfigController.patchConfig',
  ],
  whoIsInAndWhoLeads: [
    'ChapterGroupController',
    'ChapterSetupController',
    'CustomRoleController',
    'HouseController',
    'InviteController',
    'MemberController',
    'MemberThreadController',
    'PresidencyController',
    'RbacController',
    'RoleEmailController',
    'RoleTierController',
  ],
  paying: [
    'BillingController',
    'BlockController',
    'FinancialInvoiceController.createPaymentIntent',
  ],
  safety: [
    'AiReportController.create',
    'ChatBlockController',
    'ChatReportController',
    'GoogleDriveController.disconnect',
    'GoogleDriveController.turnAccessOff',
  ],
  aMembersOwnCalendarLink: [
    'CalendarFeedController',
    'GoogleCalendarController',
  ],
  takingYourOwnThingsAway: [
    'AiChapterSettingsController',
    'AiConsentController',
    'AskFeedbackController.clear',
    'AskHistoryDeleteController',
    'BackworkController.deleteDraft',
    'BackworkController.deleteDrafts',
    'ConnectedAiAppsController',
    'EventExcuseController.withdraw',
    'MeetingDraftController.discard',
    'MeetingNotesController.remove',
    'MeetingRecordingController.remove',
    'ServiceEntryController.delete',
    'OtherChaptersController',
    'SharedConversationController',
    'StudySessionController.remove',
  ],
  councils: [
    'ChapterAffiliationController.decideCouncil',
    'ChapterCouncilEventController',
    'ChapterCouncilOfficersController',
    'CouncilChaptersController',
    'CouncilController',
    'CouncilSchoolSharesController.stop',
  ],
  readsSentAsAPost: [
    'InterestFormController.makePage',
    'ReportController',
    'SearchController',
  ],
  theCallersOwnAccount: [
    'MemberDeviceController',
    'MemberReleaseRingController',
    'NewFrappPreviewController',
    'ReleaseRingController',
    'SuggestionController',
    'SuggestionTeamController',
    'UserController',
  ],
};

describe('@FreeTier()', () => {
  it('stands exactly where the roster says', () => {
    expect(freeTierRoster()).toEqual(Object.values(ROSTER).flat().sort());
  });
});
