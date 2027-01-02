import type { ScheduledWorkKey } from '#domain/repositories/scheduled-work.repository.interface';
import { SCHEDULED_WORK_KEYS } from '#domain/repositories/scheduled-work.repository.interface';
import { workDue } from '#test/helpers/scheduled-work-probe.stub';
import type { ScheduledWorkProbe } from './scheduled-work-probe.service';
import { ChatReminderSweepService } from './chat-reminder-sweep.service';
import { ChatScheduledMessageSweepService } from './chat-scheduled-message-sweep.service';
import { ChatTimeoutSweepService } from './chat-timeout-sweep.service';
import { CorpusIndexSweepService } from './corpus-index-sweep.service';
import { GoogleCalendarSyncSweepService } from './google-calendar-sync-sweep.service';
import { GoogleDriveAccessSweepService } from './google-drive-access-sweep.service';
import { GoogleDriveSyncSweepService } from './google-drive-sync-sweep.service';
import { LinkTitleSweepService } from './link-title-sweep.service';
import { MeetingDateReminderSweepService } from './meeting-date-reminder-sweep.service';

/**
 * Every every-minute handler asks the probe for its own key and, when that key
 * isn't due, touches nothing (#6061 step 5). A handler gated on another job's
 * key would only run in minutes when that job had work, so each pairing is
 * pinned here. The probe is each service's last constructor argument; every
 * other dependency is a proxy that records any reach. (`@ReportedCron` and the
 * Discord handler catch a throw, so the record, not the throw, is the check.)
 */

type Service = new (...args: never[]) => object;

const reached: string[] = [];

const untouchable = (name: string): unknown =>
  new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') return undefined;
        reached.push(`${name}.${String(prop)}`);
        throw new Error(
          `${name}.${String(prop)} was reached on a tick with nothing due`,
        );
      },
    },
  );

function build(service: Service, work: ScheduledWorkProbe): object {
  const deps = Array.from({ length: service.length - 1 }, (_, i) =>
    untouchable(`${service.name} dependency ${i}`),
  );
  return new service(...(deps as never[]), work as never);
}

const GATES: Array<[Service, string, ScheduledWorkKey]> = [
  [ChatTimeoutSweepService, 'handleTimeoutSweep', 'chat_timeouts'],
  [LinkTitleSweepService, 'handleLinkTitleSweep', 'link_titles'],
  [
    MeetingDateReminderSweepService,
    'handleDateReminderSweep',
    'meeting_date_reminders',
  ],
  [ChatReminderSweepService, 'handleReminderSweep', 'chat_reminders'],
  [
    ChatScheduledMessageSweepService,
    'handleScheduledMessageSweep',
    'chat_scheduled_messages',
  ],
  [
    GoogleCalendarSyncSweepService,
    'handleGoogleCalendarSync',
    'google_calendar',
  ],
  [
    GoogleDriveSyncSweepService,
    'handleGoogleDriveSync',
    'google_drive_folders',
  ],
  [
    GoogleDriveAccessSweepService,
    'handleGoogleDriveAccess',
    'google_drive_access',
  ],
  [
    GoogleDriveSyncSweepService,
    'handleGoogleDriveLinkSync',
    'google_drive_links',
  ],
  [CorpusIndexSweepService, 'handleCorpusIndexSweep', 'corpus_index'],
];

describe('every-minute handlers ask the shared read for their own key (#6061)', () => {
  it.each(GATES)(
    '%p.%s asks for %s and reads nothing when it is not due',
    async (service, handler, key) => {
      reached.length = 0;
      const work = workDue(false);
      const instance = build(service, work) as Record<
        string,
        () => Promise<void>
      >;

      await expect(instance[handler]()).resolves.toBeUndefined();

      expect(work.isDue.mock.calls).toEqual([[key]]);
      expect(reached).toEqual([]);
    },
  );

  it('gives every key the probe knows a handler', () => {
    expect(new Set(GATES.map(([, , key]) => key))).toEqual(
      new Set(SCHEDULED_WORK_KEYS),
    );
  });
});
