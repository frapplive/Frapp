import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Event } from '#domain/entities/event.entity';
import { eventChangeOf } from './event-announcement.service';
import {
  baseEvent,
  createEventServiceFixture,
  type EventServiceFixture,
} from '#test/helpers/event-service.fixture';
import { BASE_ROLE } from '#test/helpers/inclusions.fixture';
import {
  eventInclusions,
  LEFT_OUT_OF_EVENTS,
  olderEventAudience,
} from '#test/helpers/event-audience.fixture';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';

jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureException = jest.mocked(Sentry.captureException);

// Moved out of `event.service.spec.ts` with the methods (#3270). Cases drive
// `EventService.create` / `update`, which announce through this service.
/** The maker of these events, an `events:update` holder (#3709). */
const OFFICER = 'user-maker';

describe('EventAnnouncementService', () => {
  let service: EventServiceFixture['service'];
  let announcements: EventServiceFixture['announcements'];
  let mockEventRepo: EventServiceFixture['mockEventRepo'];
  let mockNotificationService: EventServiceFixture['mockNotificationService'];
  let mockUserRepo: EventServiceFixture['mockUserRepo'];
  let mockMemberRepo: EventServiceFixture['mockMemberRepo'];
  let mockChatService: EventServiceFixture['mockChatService'];
  let mockRbacService: EventServiceFixture['mockRbacService'];

  beforeEach(async () => {
    captureException.mockClear();
    ({
      service,
      announcements,
      mockEventRepo,
      mockNotificationService,
      mockUserRepo,
      mockMemberRepo,
      mockChatService,
      mockRbacService,
    } = await createEventServiceFixture());
    // An officer makes these events: making anyone required takes
    // `events:update` (#3709).
    mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
  });

  /** The copy one recipient reads from the last `notifyMembers` call. */
  function copyFor(userId: string, timeZone: string | null = null) {
    const payload = mockNotificationService.notifyMembers.mock.calls.at(-1)![2];
    return payload.personalize!({ userId, timeZone });
  }

  function recipients(): readonly string[] {
    return mockNotificationService.notifyMembers.mock.calls.at(-1)![1];
  }

  // 2026-11-26T23:00Z is Thu Nov 26, 6 PM in New York and 3 PM in Los Angeles.
  const thanksgiving = {
    ...baseEvent,
    name: 'Chapter',
    start_time: '2026-11-26T23:00:00.000Z',
    end_time: '2026-11-27T00:00:00.000Z',
  };

  describe('notifications', () => {
    // A date is said without its year only in that year.
    beforeEach(() => jest.useFakeTimers({ now: new Date('2026-11-20') }));
    afterEach(() => jest.useRealTimers());

    beforeEach(() => {
      mockMemberRepo.findByChapter.mockResolvedValue([
        { user_id: 'user-creator', role_ids: ['role-member'] },
        { user_id: 'user-a', role_ids: ['role-member'] },
        { user_id: 'user-alum', role_ids: ['role-alumni'] },
      ]);
    });

    it("names the event, when it is in the reader's zone, and where, and skips its creator", async () => {
      mockEventRepo.create.mockResolvedValue({
        ...thanksgiving,
        location: 'The Lodge',
      });

      await service.create({
        chapter_id: 'ch-1',
        name: 'Chapter',
        start_time: thanksgiving.start_time,
        end_time: thanksgiving.end_time,
        created_by: 'user-creator',
      });

      expect(recipients()).toEqual(['user-a', 'user-alum']);
      expect(mockNotificationService.notifyMembers).toHaveBeenCalledWith(
        'ch-1',
        expect.any(Array),
        expect.objectContaining({ priority: 'SILENT', category: 'events' }),
      );
      expect(copyFor('user-a', 'America/New_York')).toEqual({
        title: 'Chapter',
        body: 'Optional · Thursday, November 26, 6–7 PM · The Lodge',
      });
      expect(copyFor('user-a', 'America/Los_Angeles').body).toBe(
        'Optional · Thursday, November 26, 3–4 PM · The Lodge',
      );
    });

    it('tells its creator too when it was made for them (#9181)', async () => {
      await announcements.notifyEventCreated(
        'ch-1',
        thanksgiving,
        'user-creator',
        { tellActor: true },
      );
      expect(recipients()).toEqual(['user-creator', 'user-a', 'user-alum']);
    });

    it('says Required to members a mandatory event holds, and Optional to whoever it doesn’t hold', async () => {
      mockEventRepo.create.mockResolvedValue({
        ...thanksgiving,
        is_mandatory: true,
        ...olderEventAudience(),
      });

      await service.create({
        chapter_id: 'ch-1',
        name: 'Chapter',
        start_time: thanksgiving.start_time,
        end_time: thanksgiving.end_time,
        is_mandatory: true,
        created_by: 'user-creator',
      });

      expect(copyFor('user-a', 'America/New_York').body).toBe(
        'Required · Thursday, November 26, 6–7 PM',
      );
      expect(copyFor('user-alum', 'America/New_York').body).toBe(
        'Optional · Thursday, November 26, 6–7 PM',
      );
    });

    it('tells nobody a new event for everyone leaves out (#8816)', async () => {
      mockRbacService.inclusions.mockResolvedValue(eventInclusions());
      mockMemberRepo.findByChapter.mockResolvedValue([
        { user_id: 'user-active', role_ids: [BASE_ROLE.actives] },
        { user_id: 'user-new', role_ids: [BASE_ROLE.newMember] },
        ...LEFT_OUT_OF_EVENTS.map(([who, role_ids]) => ({
          user_id: who,
          role_ids,
        })),
      ]);
      mockEventRepo.create.mockImplementation(async (row) => ({
        ...thanksgiving,
        ...row,
      }));

      await service.create({
        chapter_id: 'ch-1',
        name: 'Chapter',
        start_time: thanksgiving.start_time,
        end_time: thanksgiving.end_time,
        created_by: 'user-creator',
      });

      expect(recipients()).toEqual(['user-active', 'user-new']);
    });

    // Attendance by role: each reader's answer is the one their roles reach,
    // an alumnus a role names is held to it, and a role left out hears nothing.
    it('says each reader the answer their roles reach, and skips a role left out', async () => {
      mockMemberRepo.findByChapter.mockResolvedValue([
        { user_id: 'user-a', role_ids: ['role-member'] },
        { user_id: 'user-alum', role_ids: ['role-alumni'] },
        { user_id: 'user-new', role_ids: ['role-new'] },
      ]);
      mockEventRepo.create.mockResolvedValue({
        ...thanksgiving,
        is_mandatory: false,
        required_role_ids: ['role-alumni'],
        excluded_role_ids: ['role-new'],
        others_invited: true,
      });

      await service.create({
        created_by: OFFICER,
        chapter_id: 'ch-1',
        name: 'Chapter',
        start_time: thanksgiving.start_time,
        end_time: thanksgiving.end_time,
        required_role_ids: ['role-alumni'],
        excluded_role_ids: ['role-new'],
        others_invited: true,
      });

      expect(recipients()).toEqual(['user-a', 'user-alum']);
      expect(copyFor('user-a', 'America/New_York').body).toBe(
        'Optional · Thursday, November 26, 6–7 PM',
      );
      expect(copyFor('user-alum', 'America/New_York').body).toBe(
        'Required · Thursday, November 26, 6–7 PM',
      );
    });

    it("reads a reader with no zone in the creator's zone, labelled", async () => {
      mockEventRepo.create.mockResolvedValue(thanksgiving);
      mockNotificationService.timeZoneFor.mockResolvedValue('America/Chicago');

      await service.create({
        chapter_id: 'ch-1',
        name: 'Chapter',
        start_time: thanksgiving.start_time,
        end_time: thanksgiving.end_time,
        created_by: 'user-creator',
      });

      expect(mockNotificationService.timeZoneFor).toHaveBeenCalledWith(
        'user-creator',
      );
      expect(copyFor('user-a', null).body).toBe(
        'Optional · Thursday, November 26, 5–6 PM CST',
      );
    });

    it('announces a series once, as its pattern', async () => {
      mockEventRepo.create.mockResolvedValue({
        ...thanksgiving,
        recurrence_rule: 'WEEKLY',
      });

      await service.create({
        chapter_id: 'ch-1',
        name: 'Chapter',
        start_time: thanksgiving.start_time,
        end_time: thanksgiving.end_time,
        recurrence_rule: 'WEEKLY',
        created_by: 'user-creator',
      });

      expect(mockNotificationService.notifyMembers).toHaveBeenCalledTimes(1);
      expect(copyFor('user-a', 'America/New_York').body).toBe(
        'Optional · Every Thursday, 6–7 PM, from November 26',
      );
    });

    it('announces a reschedule with the new time, and not to whoever moved it', async () => {
      mockEventRepo.findById.mockResolvedValue(thanksgiving);
      mockEventRepo.update.mockResolvedValue({
        ...thanksgiving,
        start_time: '2026-11-27T23:00:00.000Z',
        end_time: '2026-11-28T00:00:00.000Z',
      });

      await service.update(
        'evt-1',
        'ch-1',
        {
          start_time: '2026-11-27T23:00:00.000Z',
          end_time: '2026-11-28T00:00:00.000Z',
        },
        'instance',
        'user-creator',
      );

      expect(recipients()).toEqual(['user-a', 'user-alum']);
      expect(mockNotificationService.notifyMembers).toHaveBeenCalledWith(
        'ch-1',
        expect.any(Array),
        expect.objectContaining({ priority: 'NORMAL', category: 'events' }),
      );
      expect(copyFor('user-a', 'America/New_York')).toEqual({
        title: 'Chapter rescheduled',
        body: 'Now Friday, November 27, 6–7 PM · Optional',
      });
    });

    describe('dated, tentative and calendar-only events (#6098)', () => {
      // Its bounds are a New York request's midnights; the push names days.
      const firstDay = {
        ...thanksgiving,
        start_time: '2027-01-11T05:00:00.000Z',
        end_time: '2027-01-12T05:00:00.000Z',
        timing: 'all_day' as const,
        start_date: '2027-01-11',
        end_date: '2027-01-11',
      };
      const createTimed = () =>
        service.create({
          chapter_id: 'ch-1',
          name: 'Chapter',
          start_time: thanksgiving.start_time,
          end_time: thanksgiving.end_time,
          created_by: 'user-creator',
        });

      it('names an all-day event by its day, never a clock time', async () => {
        mockEventRepo.create.mockResolvedValue(firstDay);
        await createTimed();

        expect(copyFor('user-a', 'America/Los_Angeles').body).toMatch(
          /^Optional · Monday, January 11(, 2027)? · All day$/,
        );
      });

      it('names a multi-day all-day event by its first and last days', async () => {
        mockEventRepo.create.mockResolvedValue({
          ...firstDay,
          start_date: '2027-01-22',
          end_date: '2027-02-12',
        });
        await createTimed();

        expect(copyFor('user-a', 'America/New_York').body).toMatch(
          /^Optional · January 22 – February 12(, 2027)? · All day$/,
        );
      });

      it('names a time-TBD event by its day and Time TBD', async () => {
        mockEventRepo.create.mockResolvedValue({
          ...firstDay,
          timing: 'time_tbd',
          start_date: '2027-01-14',
          end_date: '2027-01-14',
        });
        await createTimed();

        expect(copyFor('user-a', 'America/New_York').body).toMatch(
          /^Optional · Thursday, January 14(, 2027)? · Time TBD$/,
        );
      });

      it('says Tentative after the attendance', async () => {
        mockEventRepo.create.mockResolvedValue({
          ...thanksgiving,
          is_tentative: true,
        });
        await createTimed();

        expect(copyFor('user-a', 'America/New_York').body).toBe(
          'Optional · Tentative · Thursday, November 26, 6–7 PM',
        );
      });

      it('says nothing about attendance for an event on the calendar only', async () => {
        mockEventRepo.create.mockResolvedValue({
          ...thanksgiving,
          is_mandatory: true,
          calendar_only: true,
        });
        await createTimed();

        const body = copyFor('user-a', 'America/New_York').body;
        expect(body).toBe('Thursday, November 26, 6–7 PM');
        expect(body).not.toMatch(/Required|Optional/);
      });
    });

    it('announces a new location', async () => {
      mockEventRepo.findById.mockResolvedValue(thanksgiving);
      mockEventRepo.update.mockResolvedValue({
        ...thanksgiving,
        location: 'The Lodge',
      });

      await service.update('evt-1', 'ch-1', { location: 'The Lodge' });

      expect(copyFor('user-a', 'America/New_York')).toEqual({
        title: 'Chapter moved',
        body: 'Now at The Lodge · Thursday, November 26, 6–7 PM · Optional',
      });
    });

    it('stays quiet for an event created silently (minutes for a meeting not on the calendar)', async () => {
      mockEventRepo.create.mockResolvedValue(thanksgiving);

      await service.create({
        chapter_id: 'ch-1',
        name: 'Chapter',
        start_time: thanksgiving.start_time,
        end_time: thanksgiving.end_time,
        created_by: 'user-creator',
        silent: true,
      });

      expect(mockNotificationService.notifyMembers).not.toHaveBeenCalled();
    });

    it('stays quiet for a save that round-trips the same time and place', async () => {
      mockEventRepo.findById.mockResolvedValue({
        ...thanksgiving,
        location: 'The Lodge',
      });
      mockEventRepo.update.mockResolvedValue({
        ...thanksgiving,
        name: 'Chapter (formal)',
        location: 'The Lodge',
      });

      await service.update('evt-1', 'ch-1', {
        name: 'Chapter (formal)',
        // Postgres spells it +00:00; the client sends Z. Not a move.
        start_time: '2026-11-26T23:00:00+00:00',
        end_time: thanksgiving.end_time,
        location: 'The Lodge',
      });

      expect(mockNotificationService.notifyMembers).not.toHaveBeenCalled();
    });

    it('should not fail if notification throws on create, and reports it once', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);
      mockNotificationService.notifyMembers.mockRejectedValue(
        new Error('push failed'),
      );
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      const result = await service.create({
        created_by: OFFICER,
        chapter_id: 'ch-1',
        name: 'Chapter Meeting',
        start_time: baseEvent.start_time,
        end_time: baseEvent.end_time,
      });

      expect(result).toEqual(baseEvent);
      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'push failed' }),
        expect.objectContaining({
          level: 'error',
          tags: { caught_at: 'event-created-announce-failed' },
          fingerprint: [
            'caught-failure',
            'event-created-announce-failed',
            'Error',
          ],
        }),
      );
      error.mockRestore();
    });

    it('should not fail if notification throws on update', async () => {
      const moved = { ...baseEvent, location: 'New Location' };
      mockEventRepo.findById.mockResolvedValue(baseEvent);
      mockEventRepo.update.mockResolvedValue(moved);
      mockNotificationService.notifyMembers.mockRejectedValue(
        new Error('push failed'),
      );
      const error = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      await expect(
        service.update('evt-1', 'ch-1', { location: 'New Location' }),
      ).resolves.toEqual(moved);
      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'push failed' }),
        expect.objectContaining({
          fingerprint: [
            'caught-failure',
            'event-updated-announce-failed',
            'Error',
          ],
        }),
      );
      error.mockRestore();
    });

    // A role-targeted event's push must not name it to a member who correctly
    // 404s reading the event itself (#1463), and its role holders are required
    // whatever `is_mandatory` says, as the attendance sweep holds them.
    describe('role-targeted notifications (#1463)', () => {
      beforeEach(() => {
        mockMemberRepo.findByChapter.mockResolvedValue([
          { user_id: 'user-officer', role_ids: ['role-officer'] },
          { user_id: 'user-member', role_ids: ['role-member'] },
        ]);
      });

      it('notifies only eligible members, as required, when a role-targeted event is created', async () => {
        mockEventRepo.create.mockResolvedValue({
          ...thanksgiving,
          name: 'Exec Meeting',
          required_role_ids: ['role-officer'],
          others_invited: false,
        });

        await service.create({
          created_by: OFFICER,
          chapter_id: 'ch-1',
          name: 'Exec Meeting',
          start_time: thanksgiving.start_time,
          end_time: thanksgiving.end_time,
          required_role_ids: ['role-officer'],
          others_invited: false,
        });

        expect(mockNotificationService.notifyChapter).not.toHaveBeenCalled();
        expect(recipients()).toEqual(['user-officer']);
        expect(copyFor('user-officer', 'America/New_York')).toEqual({
          title: 'Exec Meeting',
          body: 'Required · Thursday, November 26, 6–7 PM',
        });
      });

      it('notifies only eligible members when a role-targeted event is updated', async () => {
        const exec = {
          ...thanksgiving,
          name: 'Exec Meeting',
          required_role_ids: ['role-officer'],
          others_invited: false,
        };
        mockEventRepo.findById.mockResolvedValue(exec);
        mockEventRepo.update.mockResolvedValue({
          ...exec,
          location: 'New Location',
        });

        await service.update('evt-1', 'ch-1', { location: 'New Location' });

        expect(recipients()).toEqual(['user-officer']);
        expect(copyFor('user-officer', 'America/New_York').title).toBe(
          'Exec Meeting moved',
        );
      });
    });
  });

  describe('event card (slash command)', () => {
    const chatInput = {
      chapter_id: 'ch-1',
      name: 'Spring Formal',
      start_time: baseEvent.start_time,
      end_time: baseEvent.end_time,
      created_by: 'user-1',
      channel_id: 'chan-1',
      client_message_id: 'cmid-1',
    };

    it('posts a server-originated event card when chat fields are present', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);
      mockUserRepo.findByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Alice' },
      ]);

      await service.create(chatInput);

      expect(mockChatService.sendMessage).toHaveBeenCalledTimes(1);
      const arg = mockChatService.sendMessage.mock.calls[0][0];
      expect(arg).toMatchObject({
        chapter_id: 'ch-1',
        channel_id: 'chan-1',
        sender_id: 'user-1',
        kind: 'event',
        client_message_id: 'cmid-1',
        system_originated: true,
      });
      expect(arg.payload).toMatchObject({
        event_id: 'evt-1',
        name: 'Chapter Meeting',
        point_value: 10,
        location: null,
        is_mandatory: false,
        required_role_ids: [],
        optional_role_ids: [],
        excluded_role_ids: [],
        others_invited: true,
      });
      expect(arg.content).toContain('Chapter Meeting');
    });

    it('names a creator with no display name by id prefix, never a blank (#2765)', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);
      mockUserRepo.findByIds.mockResolvedValue([
        { id: 'user-1', display_name: '' },
      ] as never);

      await service.create(chatInput);

      const arg = mockChatService.sendMessage.mock.calls[0][0];
      expect(arg.content).toMatch(/^Member user-1 scheduled "Chapter Meeting"/);
    });

    it("carries the event's own role lists, so the card can tell whom it requires (#4660)", async () => {
      // Everyone is invited (a card is refused otherwise); one role is
      // required and another optional on top of that.
      mockEventRepo.create.mockResolvedValue({
        ...baseEvent,
        required_role_ids: ['role-new'],
        optional_role_ids: ['role-alumni'],
        excluded_role_ids: [],
        others_invited: true,
      });
      mockUserRepo.findByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Alice' },
      ]);

      await service.create(chatInput);

      const arg = mockChatService.sendMessage.mock.calls[0][0];
      expect(arg.payload).toMatchObject({
        required_role_ids: ['role-new'],
        optional_role_ids: ['role-alumni'],
        excluded_role_ids: [],
        others_invited: true,
      });
    });

    it('does not post a card for a dashboard create (no chat fields)', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);

      await service.create({
        created_by: OFFICER,
        chapter_id: 'ch-1',
        name: 'Chapter Meeting',
        start_time: baseEvent.start_time,
        end_time: baseEvent.end_time,
      });

      expect(mockChatService.sendMessage).not.toHaveBeenCalled();
    });

    it('is best-effort: a failed card post still returns the event', async () => {
      mockEventRepo.create.mockResolvedValue(baseEvent);
      mockUserRepo.findByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Alice' },
      ]);
      mockChatService.sendMessage.mockRejectedValue(new Error('chat down'));

      const result = await service.create(chatInput);

      expect(result).toEqual({ ...baseEvent, card_posted: false });
    });

    // #1717: the client renders an optimistic `loading` placeholder keyed on
    // `client_message_id` and waits for the Realtime echo of the card to
    // reconcile it. A failed post means no echo ever arrives, so the caller
    // has to be told — otherwise the placeholder is permanent and an officer
    // cannot tell a committed create from a lost one.
    describe('card_posted (#1717)', () => {
      it('reports card_posted: true when the card posts', async () => {
        mockEventRepo.create.mockResolvedValue(baseEvent);
        mockUserRepo.findByIds.mockResolvedValue([
          { id: 'user-1', display_name: 'Alice' },
        ]);

        const result = await service.create(chatInput);

        expect(result).toEqual({ ...baseEvent, card_posted: true });
      });

      it('reports card_posted: false when the card post throws', async () => {
        mockEventRepo.create.mockResolvedValue(baseEvent);
        mockUserRepo.findByIds.mockResolvedValue([
          { id: 'user-1', display_name: 'Alice' },
        ]);
        mockChatService.sendMessage.mockRejectedValue(new Error('chat down'));

        const result = await service.create(chatInput);

        expect(result).toEqual({ ...baseEvent, card_posted: false });
      });

      it('omits card_posted entirely for a dashboard create', async () => {
        mockEventRepo.create.mockResolvedValue(baseEvent);

        const result = await service.create({
          created_by: OFFICER,
          chapter_id: 'ch-1',
          name: 'Chapter Meeting',
          start_time: baseEvent.start_time,
          end_time: baseEvent.end_time,
        });

        expect(result).toEqual(baseEvent);
        expect('card_posted' in result).toBe(false);
        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
      });

      it('omits card_posted when only one half of the chat context is given', async () => {
        mockEventRepo.create.mockResolvedValue(baseEvent);

        const result = await service.create({
          chapter_id: 'ch-1',
          name: 'Chapter Meeting',
          start_time: baseEvent.start_time,
          end_time: baseEvent.end_time,
          created_by: 'user-1',
          channel_id: 'chan-1',
        });

        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
        expect('card_posted' in result).toBe(false);
      });
    });

    // #1469: the card is broadcast to every reader of the channel, so it would
    // show an ineligible member exactly what #1463 made `GET /v1/events/:id`
    // 404 to hide. Refused before the write, so no event row is orphaned.
    describe('role-targeted events (#1469, #8279)', () => {
      it('posts a role-targeted event as its record mention, never its card', async () => {
        const targeted = {
          ...baseEvent,
          required_role_ids: ['role-officer'],
          others_invited: false,
        };
        mockEventRepo.create.mockResolvedValue(targeted);

        await expect(
          service.create({
            ...chatInput,
            required_role_ids: ['role-officer'],
            others_invited: false,
            content: 'Officers only',
          }),
        ).resolves.toMatchObject({ card_posted: true });

        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
        expect(mockChatService.sendRecordMention).toHaveBeenCalledWith(
          expect.objectContaining({
            record: { kind: 'event', id: 'evt-1' },
            channel_id: 'chan-1',
            client_message_id: 'cmid-1',
            content: 'Officers only',
          }),
        );
      });

      // An event required for one role but open to everyone else hides
      // nothing from the channel, so its card may post.
      it('posts a card for an event required for a role and open to everyone else', async () => {
        mockEventRepo.create.mockResolvedValue(baseEvent);
        mockUserRepo.findByIds.mockResolvedValue([
          { id: 'user-1', display_name: 'Alice' },
        ]);

        await service.create({
          ...chatInput,
          required_role_ids: ['role-officer'],
          others_invited: true,
        });

        expect(mockChatService.sendMessage).toHaveBeenCalledTimes(1);
      });

      it('sends an event that leaves a role out as its record mention', async () => {
        mockEventRepo.create.mockResolvedValue({
          ...baseEvent,
          excluded_role_ids: ['role-new'],
        });
        await service.create({ ...chatInput, excluded_role_ids: ['role-new'] });
        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
        expect(mockChatService.sendRecordMention).toHaveBeenCalledTimes(1);
      });

      it('still posts a card when required_role_ids is an empty array', async () => {
        // `[]` is untargeted per the spec's wire semantics, so it must not be
        // caught by a truthiness check on the array itself.
        mockEventRepo.create.mockResolvedValue(baseEvent);
        mockUserRepo.findByIds.mockResolvedValue([
          { id: 'user-1', display_name: 'Alice' },
        ]);

        await service.create({ ...chatInput, required_role_ids: [] });

        expect(mockChatService.sendMessage).toHaveBeenCalledTimes(1);
      });

      it('still creates a role-targeted event with no card requested', async () => {
        // The dashboard path: no chat fields, so nothing goes to chat. The
        // stub must return a *targeted* row:
        // `create` feeds the returned row's `required_role_ids` into
        // `notifyEligibleMembers`, so resolving the untargeted `baseEvent`
        // here would silently exercise the chapter-wide notification branch.
        mockEventRepo.create.mockResolvedValue({
          ...baseEvent,
          required_role_ids: ['role-officer'],
          others_invited: false,
        });

        await service.create({
          created_by: OFFICER,
          chapter_id: 'ch-1',
          name: 'Exec Review',
          start_time: baseEvent.start_time,
          end_time: baseEvent.end_time,
          required_role_ids: ['role-officer'],
          others_invited: false,
        });

        expect(mockEventRepo.create).toHaveBeenCalledTimes(1);
        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
      });
    });

    describe('the note sent with the card (#8187)', () => {
      const picks = [{ user_id: 'user-2', label: 'Sam Lee' }];

      beforeEach(() => {
        mockEventRepo.create.mockResolvedValue(baseEvent);
        mockUserRepo.findByIds.mockResolvedValue([
          { id: 'user-1', display_name: 'Alice' },
        ]);
      });

      it('posts the note as the text, with content_is_label false and its picks', async () => {
        await service.create({
          ...chatInput,
          content: 'Bring a plus one, @Sam Lee',
          mention_picks: picks,
        });
        const arg = mockChatService.sendMessage.mock.calls[0][0];
        expect(arg).toMatchObject({
          kind: 'event',
          content: 'Bring a plus one, @Sam Lee',
          mention_picks: picks,
        });
        expect(arg.payload).toMatchObject({
          event_id: 'evt-1',
          content_is_label: false,
        });
      });

      it('keeps the card’s line, marked as the label, with no note', async () => {
        await service.create({
          ...chatInput,
          content: '',
          mention_picks: picks,
        });
        const arg = mockChatService.sendMessage.mock.calls[0][0];
        expect(arg.content).toMatch(/^Alice scheduled "Chapter Meeting"/);
        expect(arg.mention_picks).toBeNull();
        expect(arg.payload).toMatchObject({ content_is_label: true });
      });

      it.each([
        ['content', { content: 'hi' }],
        ['mention_picks', { mention_picks: picks }],
      ])('refuses %s with no channel, writing nothing', async (_l, extra) => {
        await expect(
          service.create({
            created_by: OFFICER,
            chapter_id: 'ch-1',
            name: 'Chapter Meeting',
            start_time: baseEvent.start_time,
            end_time: baseEvent.end_time,
            ...extra,
          }),
        ).rejects.toThrow('content and mention_picks go with channel_id');
        expect(mockEventRepo.create).not.toHaveBeenCalled();
      });
    });
  });

  describe('shareToChat (#8187)', () => {
    const card = { channel_id: 'chan-1', client_message_id: 'cmid-7' };

    beforeEach(() => {
      mockEventRepo.findById.mockResolvedValue(baseEvent);
      mockUserRepo.findByIds.mockResolvedValue([
        { id: 'user-1', display_name: 'Alice' },
      ]);
    });

    it('posts the event’s card as the sharer, its line naming no scheduler', async () => {
      await service.shareToChat('evt-1', 'ch-1', 'user-1', card);
      const arg = mockChatService.sendMessage.mock.calls[0][0];
      expect(arg).toMatchObject({
        chapter_id: 'ch-1',
        channel_id: 'chan-1',
        sender_id: 'user-1',
        kind: 'event',
        client_message_id: 'cmid-7',
        system_originated: true,
        mention_picks: null,
      });
      expect(arg.content).toMatch(/^"Chapter Meeting" — /);
      expect(arg.payload).toMatchObject({
        event_id: 'evt-1',
        content_is_label: true,
      });
    });

    it('sends the sharer’s note as the text', async () => {
      const picks = [{ user_id: 'user-2', label: 'Sam Lee' }];
      await service.shareToChat('evt-1', 'ch-1', 'user-1', {
        ...card,
        content: 'See you there @Sam Lee',
        mention_picks: picks,
      });
      const arg = mockChatService.sendMessage.mock.calls[0][0];
      expect(arg).toMatchObject({
        content: 'See you there @Sam Lee',
        mention_picks: picks,
      });
      expect(arg.payload).toMatchObject({ content_is_label: false });
    });

    it('is a 404 for an event the sender can’t read, posting nothing', async () => {
      mockEventRepo.findById.mockResolvedValue(null);
      await expect(
        service.shareToChat('evt-1', 'ch-1', 'user-1', card),
      ).rejects.toThrow(NotFoundError);
      expect(mockChatService.sendMessage).not.toHaveBeenCalled();
    });

    it.each([
      ['is all day', { timing: 'all_day', start_date: '2026-12-01' }],
      ['is on the calendar only', { calendar_only: true }],
    ] as Array<[string, Partial<Event>]>)(
      'refuses an event that %s',
      async (_label, fields) => {
        mockEventRepo.findById.mockResolvedValue({ ...baseEvent, ...fields });
        // An officer reads every event, so the refusal is the card's own rule.
        mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
        await expect(
          service.shareToChat('evt-1', 'ch-1', 'user-1', card),
        ).rejects.toThrow(InvalidInputError);
        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
        expect(mockChatService.sendRecordMention).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'leaves a role out',
        { others_invited: false, required_role_ids: ['r'] },
      ],
      ['excludes a role', { excluded_role_ids: ['r'] }],
      ['excludes a person', { excluded_user_ids: ['user-3'] }],
    ] as Array<[string, Partial<Event>]>)(
      'sends an event that %s as its record mention, never its details (#8279)',
      async (_label, fields) => {
        mockEventRepo.findById.mockResolvedValue({ ...baseEvent, ...fields });
        mockRbacService.memberHasAnyPermission.mockResolvedValue(true);
        const picks = [{ user_id: 'user-2', label: 'Sam Lee' }];
        await service.shareToChat('evt-1', 'ch-1', 'user-1', {
          ...card,
          content: 'Come early @Sam Lee',
          mention_picks: picks,
        });
        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
        expect(mockChatService.sendRecordMention).toHaveBeenCalledWith({
          record: { kind: 'event', id: 'evt-1' },
          chapter_id: 'ch-1',
          channel_id: 'chan-1',
          sender_id: 'user-1',
          content: 'Come early @Sam Lee',
          client_message_id: 'cmid-7',
          mention_picks: picks,
        });
      },
    );
  });
});

describe('eventChangeOf, dated events (#6098)', () => {
  const dated = {
    start_time: '2027-01-11T05:00:00.000Z',
    end_time: '2027-01-12T05:00:00.000Z',
    location: null,
    recurrence_rule: null,
    timing: 'all_day' as const,
    start_date: '2027-01-11',
    end_date: '2027-01-11',
  };

  it('reads a re-save of the same days from another zone as no change', () => {
    // Saved again from Los Angeles: the midnight bounds shift, the days don't.
    expect(
      eventChangeOf(dated, {
        timing: 'all_day',
        start_date: '2027-01-11',
        end_date: '2027-01-11',
        start_time: '2027-01-11T08:00:00.000Z',
        end_time: '2027-01-12T08:00:00.000Z',
      }),
    ).toBeNull();
  });

  it('reads a change of days as a reschedule', () => {
    expect(eventChangeOf(dated, { end_date: '2027-01-12' })).toBe('time');
    expect(eventChangeOf(dated, { start_date: '2027-01-10' })).toBe('time');
  });

  it('reads a switch between timed and dated as a reschedule', () => {
    expect(eventChangeOf(dated, { timing: 'time_tbd' })).toBe('time');
    expect(
      eventChangeOf(dated, {
        timing: 'timed',
        start_date: null,
        end_date: null,
        start_time: '2027-01-11T23:00:00.000Z',
        end_time: '2027-01-12T00:00:00.000Z',
      }),
    ).toBe('time');
    expect(
      eventChangeOf(
        { ...dated, timing: 'timed', start_date: null, end_date: null },
        { timing: 'all_day', start_date: '2027-01-11', end_date: '2027-01-11' },
      ),
    ).toBe('time');
  });

  it('keeps a timed event compared by its instants', () => {
    const timed = {
      ...dated,
      timing: 'timed' as const,
      start_date: null,
      end_date: null,
    };
    expect(
      eventChangeOf(timed, { start_time: '2027-01-11T05:00:00+00:00' }),
    ).toBeNull();
    expect(
      eventChangeOf(timed, { start_time: '2027-01-11T06:00:00.000Z' }),
    ).toBe('time');
  });
});
