import { SystemPermissions } from '#domain/constants/permissions';
import type { Event } from '#domain/entities/event.entity';
import type { Meeting } from '#domain/entities/meeting.entity';
import {
  ActivityMinutesService,
  minutesToWriteWindow,
} from './activity-minutes.service';
import type { MeetingListFacts } from './meeting.service';

const CHAPTER = 'chapter-1';
const ME = 'user-me';
const OTHER = 'user-other';
const NOW = new Date('2026-11-24T18:00:00.000Z').getTime();
const DAY = 24 * 60 * 60 * 1000;
const RECORDER = [
  SystemPermissions.MEMBERS_VIEW,
  SystemPermissions.MEETINGS_RECORD,
];

const event = (id: string, name: string, daysAgo: number): Event =>
  ({
    id,
    chapter_id: CHAPTER,
    name,
    start_time: new Date(NOW - daysAgo * DAY).toISOString(),
    end_time: new Date(NOW - daysAgo * DAY + 60 * 60 * 1000).toISOString(),
  }) as Event;

const draft = (id: string, overrides: Partial<Meeting> = {}): Meeting =>
  ({
    id,
    chapter_id: CHAPTER,
    event_id: `event-${id}`,
    event_name: 'Exec meeting',
    event_start_time: new Date(NOW - DAY).toISOString(),
    status: 'draft',
    created_by: ME,
    ...overrides,
  }) as Meeting;

const facts = (
  overrides: Partial<MeetingListFacts> = {},
): MeetingListFacts => ({
  series_key: null,
  series_rule: null,
  decision_count: 0,
  action_item_count: 0,
  recorded: false,
  gist: null,
  in_short: [],
  decided: [],
  event_type_id: null,
  event_timing: 'timed',
  event_start_date: null,
  event_end_date: null,
  started: true,
  recording_by: null,
  ...overrides,
});

/** Another officer's draft, as `draftsVisibleTo` gives it. */
const othersDraft = (id: string, daysAgo = 1): Meeting =>
  draft(id, {
    event_name: 'Recruitment Committee',
    event_start_time: new Date(NOW - daysAgo * DAY).toISOString(),
    meeting_type: 'committee',
    created_by: OTHER,
  });

/** The member's own notes row on a draft: added by its author, or not. */
const notesRow = (meetingId: string, added: boolean) => ({
  chapter_id: CHAPTER,
  meeting_id: meetingId,
  user_id: ME,
  notes: '',
  added_by: added ? OTHER : null,
});

function build() {
  // The events Activity hands in for To write (`EventService.activityReads`).
  const ended = jest.fn().mockResolvedValue([] as Event[]);
  // What the one Minutes read returns (`MeetingService.activityReads`).
  const reads = {
    withMinutes: new Set<string>(),
    noMinutes: new Set<string>(),
    drafts: {
      rows: [] as Meeting[],
      facts: new Map<string, MeetingListFacts>(),
    },
    notes: [] as ReturnType<typeof notesRow>[],
  };
  const meetings = {
    activityReads: jest.fn(
      async (
        _chapterId: string,
        _userId: string,
        options: { notes: boolean },
      ) => ({
        ...reads,
        notes: options.notes ? reads.notes : [],
      }),
    ),
    draftsVisibleTo: jest.fn().mockResolvedValue([]),
  };
  const memberRepo = {
    findChapterMemberIdentities: jest.fn().mockResolvedValue([
      { user_id: ME, display_name: 'Me Member' },
      { user_id: OTHER, display_name: 'Other Member' },
    ]),
  };
  const userRepo = {
    findDisplayIdentitiesByIds: jest
      .fn()
      .mockResolvedValue([
        { id: OTHER, display_name: 'Other Member', avatar_url: null },
      ]),
  };
  const service = new ActivityMinutesService(
    meetings as never,
    memberRepo as never,
    userRepo as never,
  );
  const listFor = (
    chapterId: string,
    userId: string,
    permissions: readonly string[],
    now: number,
  ) => service.listFor(chapterId, userId, permissions, now, ended);
  return { listFor, ended, meetings, reads, userRepo };
}

/** The settings `isAiEnabled` reads: any one configured turns AI on. */
const AI_PROVIDER_KEYS = [
  'AI_PROVIDER',
  'ANTHROPIC_API_KEY',
  'GOOGLE_VERTEX_PROJECT',
  'GOOGLE_VERTEX_CREDENTIALS_JSON',
] as const;

describe('ActivityMinutesService (#5949)', () => {
  const saved = Object.fromEntries(
    AI_PROVIDER_KEYS.map((key) => [key, process.env[key]]),
  );
  beforeEach(() => {
    for (const key of AI_PROVIDER_KEYS) delete process.env[key];
    process.env.AI_PROVIDER = 'scripted';
  });
  afterAll(() => {
    for (const key of AI_PROVIDER_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  describe('to write', () => {
    it('lists the meetings the member can see that ended with no minutes, newest first', async () => {
      const { listFor, ended } = build();
      ended.mockResolvedValue([
        event('older', 'Chapter meeting', 6),
        event('newer', 'Exec Board', 2),
        // A social never asks for minutes.
        event('formal', 'Chapter Formal', 3),
        // Past the 30 days.
        event('stale', 'Chapter meeting', 40),
      ]);

      const minutes = await listFor(CHAPTER, ME, RECORDER, NOW);

      expect(minutes.to_write.map((row) => row.event_id)).toEqual([
        'newer',
        'older',
      ]);
      expect(minutes.to_write[0]).toEqual({
        event_id: 'newer',
        name: 'Exec Board',
        start_time: new Date(NOW - 2 * DAY).toISOString(),
        end_time: new Date(NOW - 2 * DAY + 60 * 60 * 1000).toISOString(),
      });
    });

    it('looks at the events that overlap the last 30 days up to now', () => {
      // Activity reads the member's calendar in this window, as the member
      // (`EventService.activityReads`): whatever it leaves out of their
      // calendar never reaches a row.
      expect(minutesToWriteWindow(NOW)).toEqual({
        endsAfter: new Date(NOW - 30 * DAY).toISOString(),
        startsBefore: new Date(NOW).toISOString(),
      });
    });

    it('leaves out a meeting with minutes by anyone, a draft the member can’t read included', async () => {
      const { listFor, ended, meetings, reads } = build();
      ended.mockResolvedValue([
        event('theirs', 'Chapter meeting', 2),
        event('open', 'Exec meeting', 3),
      ]);
      // Another officer's draft: only its existence is asked.
      reads.withMinutes.add('theirs');

      const minutes = await listFor(CHAPTER, ME, RECORDER, NOW);

      // One read, asking about only the meetings that ended in the window.
      expect(meetings.activityReads).toHaveBeenCalledTimes(1);
      expect(meetings.activityReads).toHaveBeenCalledWith(CHAPTER, ME, {
        endedEventIds: ['theirs', 'open'],
        draftLimit: 50,
        notes: true,
      });
      expect(minutes.to_write.map((row) => row.event_id)).toEqual(['open']);
    });

    it('leaves out a meeting marked "No minutes"', async () => {
      const { listFor, ended, reads } = build();
      ended.mockResolvedValue([
        event('marked', 'Chapter meeting', 2),
        event('open', 'Exec meeting', 3),
      ]);
      reads.noMinutes.add('marked');

      const minutes = await listFor(CHAPTER, ME, RECORDER, NOW);

      expect(minutes.to_write.map((row) => row.event_id)).toEqual(['open']);
    });

    it('gives a member without meetings:record no rows to write, and reads no calendar for them', async () => {
      const { listFor, ended, meetings } = build();
      ended.mockResolvedValue([event('open', 'Chapter meeting', 2)]);

      const minutes = await listFor(
        CHAPTER,
        ME,
        [SystemPermissions.MEMBERS_VIEW],
        NOW,
      );

      expect(minutes.to_write).toEqual([]);
      expect(ended).not.toHaveBeenCalled();
      expect(meetings.activityReads).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        expect.objectContaining({ endedEventIds: [] }),
      );
    });

    it('asks about no events when no meeting ended in the window', async () => {
      const { listFor, meetings } = build();

      const minutes = await listFor(CHAPTER, ME, RECORDER, NOW);

      expect(minutes.to_write).toEqual([]);
      expect(meetings.activityReads).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        expect.objectContaining({ endedEventIds: [] }),
      );
    });
  });

  describe('drafts', () => {
    it('lists the member’s own drafts with where each stands, naming another member recording it', async () => {
      const { listFor, meetings, reads, userRepo } = build();
      reads.drafts = {
        rows: [draft('mine'), draft('recorded'), draft('untouched')],
        facts: new Map([
          ['mine', facts({ recording_by: ME })],
          ['recorded', facts({ recording_by: OTHER })],
          ['untouched', facts({ started: false })],
        ]),
      };

      const minutes = await listFor(
        CHAPTER,
        ME,
        [SystemPermissions.MEMBERS_VIEW],
        NOW,
      );

      expect(meetings.activityReads).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        expect.objectContaining({ draftLimit: 50 }),
      );
      expect(userRepo.findDisplayIdentitiesByIds).toHaveBeenCalledWith([OTHER]);
      expect(
        minutes.drafts.map((row) => [
          row.meeting_id,
          row.started,
          row.recording_by,
          row.recording_by_name,
        ]),
      ).toEqual([
        ['mine', true, ME, null],
        ['recorded', true, OTHER, 'Other Member'],
        ['untouched', false, null, null],
      ]);
    });
  });

  describe('taking notes', () => {
    it('lists the drafts the member was added to or joined, newest meeting first', async () => {
      const { listFor, meetings, reads } = build();
      meetings.draftsVisibleTo.mockResolvedValue([
        othersDraft('older', 5),
        // An officer who records minutes may join any draft; one they have
        // no notes on waits on nobody.
        othersDraft('open', 2),
        othersDraft('newer', 1),
        // The member's own draft is under drafts, not here.
        draft('mine'),
        // Notes are never taken on Standards minutes.
        draft('standards', {
          created_by: OTHER,
          meeting_type: 'standards' as Meeting['meeting_type'],
        }),
      ]);
      reads.notes = [
        notesRow('older', false),
        notesRow('newer', true),
        notesRow('mine', false),
        notesRow('standards', true),
      ];

      const minutes = await listFor(CHAPTER, ME, RECORDER, NOW);

      // By the note rows' ids, not the chapter's newest meetings (#6434).
      expect(meetings.draftsVisibleTo).toHaveBeenCalledWith(CHAPTER, ME, {
        meetingIds: ['older', 'newer', 'mine', 'standards'],
      });
      expect(minutes.taking_notes.map((row) => row.meeting_id)).toEqual([
        'newer',
        'older',
      ]);
      expect(minutes.taking_notes[0]).toEqual({
        meeting_id: 'newer',
        event_id: 'event-newer',
        name: 'Recruitment Committee',
        event_start_time: new Date(NOW - DAY).toISOString(),
        author_name: 'Other Member',
        joined: true,
        added: true,
      });
    });

    it('lists only what a member without meetings:record was added to', async () => {
      const { listFor, meetings, reads } = build();
      meetings.draftsVisibleTo.mockResolvedValue([
        othersDraft('added'),
        othersDraft('joined'),
      ]);
      // A notes row nobody added them to: they could join only while they
      // recorded minutes.
      reads.notes = [notesRow('added', true), notesRow('joined', false)];

      const minutes = await listFor(
        CHAPTER,
        ME,
        [SystemPermissions.MEMBERS_VIEW],
        NOW,
      );

      expect(minutes.taking_notes.map((row) => row.meeting_id)).toEqual([
        'added',
      ]);
    });

    it('reads no drafts when the member has no notes anywhere, and none for an editor', async () => {
      const { listFor, meetings, reads } = build();

      await listFor(CHAPTER, ME, RECORDER, NOW);
      expect(meetings.draftsVisibleTo).not.toHaveBeenCalled();

      reads.notes = [notesRow('added', true)];
      const minutes = await listFor(
        CHAPTER,
        ME,
        [...RECORDER, SystemPermissions.MEETINGS_EDIT],
        NOW,
      );
      expect(minutes.taking_notes).toEqual([]);
      // An editor's note rows aren't read at all.
      expect(meetings.activityReads).toHaveBeenLastCalledWith(
        CHAPTER,
        ME,
        expect.objectContaining({ notes: false }),
      );
      expect(meetings.draftsVisibleTo).not.toHaveBeenCalled();
    });

    it('reads no note-taking on a server with AI off, where its routes don’t exist', async () => {
      delete process.env.AI_PROVIDER;
      const { listFor, meetings, reads } = build();
      reads.notes = [notesRow('added', true)];

      const minutes = await listFor(CHAPTER, ME, RECORDER, NOW);

      expect(meetings.activityReads).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        expect.objectContaining({ notes: false }),
      );
      expect(minutes.taking_notes).toEqual([]);
    });
  });
});
