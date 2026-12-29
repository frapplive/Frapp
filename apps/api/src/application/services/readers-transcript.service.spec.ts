import type { IMeetingRepository } from '#domain/repositories/meeting.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { Meeting } from '#domain/entities/meeting.entity';
import type { MinutesPrivateOutput } from '#domain/utils/minutes-private';
import type { AiConsentService } from './ai/ai-consent.service';
import type { AiGatewayService } from './ai/ai-gateway.service';
import { AiRunFailure, AiRunRegistry } from './ai-run-registry';
import type { AiRunService } from './ai-run.service';
import type { MeetingService, PostedMinutesListener } from './meeting.service';
import type { RbacService } from './rbac.service';
import { ReadersTranscriptService } from './readers-transcript.service';

const CHAPTER = 'chapter-1';
const NOW = new Date('2026-12-29T05:00:00.000Z');
const POSTED_AT = '2026-12-28T01:00:00.000Z';
const WHOLE = [
  'Speaker 1: Who’s still out on dues?',
  'Speaker 2: Uh, Sam. Kim is on photos for formal.',
].join('\n');

const minutes = (overrides: Partial<Meeting> = {}) =>
  ({
    id: 'meeting-1',
    chapter_id: CHAPTER,
    status: 'posted',
    posted_at: POSTED_AT,
    posted_by: 'poster',
    updated_by: 'editor',
    created_by: 'starter',
    whole_transcript: WHOLE,
    transcript: '',
    ...overrides,
  }) as Meeting;

const ok = (lines: MinutesPrivateOutput['lines']) => ({
  status: 'ok' as const,
  value: { lines },
});

describe('ReadersTranscriptService', () => {
  const aiEnv = process.env.AI_PROVIDER;
  beforeEach(() => {
    process.env.AI_PROVIDER = 'scripted';
  });
  afterEach(() => {
    if (aiEnv === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = aiEnv;
  });

  function setup({
    row = minutes(),
    inChapter = ['poster', 'editor', 'starter'],
    saidYes = ['poster', 'editor', 'starter'],
  }: {
    row?: Meeting | null;
    inChapter?: string[];
    saidYes?: string[];
  } = {}) {
    const meetings = {
      findById: jest.fn(async () => row),
      findReadersTranscriptsDue: jest.fn(async () => (row ? [row] : [])),
      markReadersTranscriptsTried: jest.fn(async () => undefined),
      saveReadersTranscript: jest.fn(
        async (_chapter: string, _id: string, _at: string, _text: string) =>
          true,
      ),
    };
    const members = {
      findByUserAndChapter: jest.fn(async (userId: string) =>
        inChapter.includes(userId) ? { user_id: userId } : null,
      ),
      findChapterMemberIdentities: jest.fn(async () => [
        { user_id: 'sam', display_name: 'Sam Rivera', role_ids: [] },
        { user_id: 'kim', display_name: 'Kim Osei', role_ids: [] },
      ]),
    };
    const consent = {
      check: jest.fn(async ({ actingUserId }: { actingUserId: string }) => ({
        allowed: saidYes.includes(actingUserId),
      })),
    };
    const generateObject = jest.fn();
    const enqueue = jest.fn(async (_request: unknown) => ({}));
    const listeners: PostedMinutesListener[] = [];
    const service = new ReadersTranscriptService(
      meetings as unknown as IMeetingRepository,
      members as unknown as IMemberRepository,
      consent as unknown as AiConsentService,
      { findByChapter: jest.fn(async () => []) } as unknown as RbacService,
      { generateObject } as unknown as AiGatewayService,
      { enqueue } as unknown as AiRunService,
      new AiRunRegistry(),
      {
        onPostedMinutesSaved: (listener: PostedMinutesListener) =>
          listeners.push(listener),
      } as unknown as MeetingService,
    );
    service.onModuleInit();
    const run = () =>
      service.run({
        run: {
          id: 'run-1',
          chapter_id: CHAPTER,
          kind: 'readers_transcript',
          requested_by: null,
          acting_user_id: 'poster',
          attempt_count: 1,
          max_attempts: 3,
        },
        input: { meeting_id: 'meeting-1' },
        signal: new AbortController().signal,
      });
    return {
      service,
      meetings,
      consent,
      generateObject,
      enqueue,
      saved: (change: 'posted' | 'edited', meeting = minutes()) =>
        listeners[0](meeting, { reason: change, actorId: 'poster' }),
      run,
    };
  }

  describe('asking for it', () => {
    it('asks once minutes with a transcript post, for whoever posted them', async () => {
      const { saved, enqueue, meetings } = setup();
      await saved('posted');
      expect(enqueue).toHaveBeenCalledWith({
        chapterId: CHAPTER,
        kind: 'readers_transcript',
        dedupeKey: expect.stringContaining(
          `meeting-1:${Date.parse(POSTED_AT)}:`,
        ),
        requestedBy: null,
        actingUserId: 'poster',
        input: { meeting_id: 'meeting-1' },
      });
      expect(meetings.markReadersTranscriptsTried).toHaveBeenCalledWith(
        ['meeting-1'],
        expect.any(String),
      );
    });

    it('asks nothing for an edit, or for minutes with no recording', async () => {
      const { saved, enqueue } = setup();
      await saved('edited');
      await saved('posted', minutes({ whole_transcript: null }));
      expect(enqueue).not.toHaveBeenCalled();
    });

    it('sweeps what is due, a day after it was last tried', async () => {
      const { service, meetings, enqueue } = setup();
      await expect(service.sweep(NOW)).resolves.toBe(1);
      expect(meetings.findReadersTranscriptsDue).toHaveBeenCalledWith(
        '2026-12-28T05:00:00.000Z',
        expect.any(Number),
      );
      expect(enqueue).toHaveBeenCalledTimes(1);
      expect(meetings.markReadersTranscriptsTried).toHaveBeenCalledWith(
        ['meeting-1'],
        NOW.toISOString(),
      );
    });

    it('asks for another run the next day, whatever became of the last', async () => {
      const { service, enqueue } = setup();
      await service.sweep(NOW);
      await service.sweep(NOW);
      await service.sweep(new Date(NOW.getTime() + 24 * 60 * 60 * 1000));
      const keys = (
        enqueue.mock.calls as unknown as [{ dedupeKey: string }][]
      ).map(([asked]) => asked.dedupeKey);
      expect(keys[1]).toBe(keys[0]);
      expect(keys[2]).not.toBe(keys[0]);
    });

    it.each([
      ['left the chapter', { inChapter: ['editor', 'starter'] }],
      ['said no to AI', { saidYes: ['editor'] }],
    ])('reads it for the next officer when the poster %s', async (_, who) => {
      const { service, enqueue } = setup(who);
      await service.sweep(NOW);
      expect(enqueue).toHaveBeenCalledWith(
        expect.objectContaining({ actingUserId: 'editor' }),
      );
    });

    it('waits, and does not ask every sweep, when nobody can have it read', async () => {
      const { service, enqueue, meetings } = setup({ saidYes: [] });
      await expect(service.sweep(NOW)).resolves.toBe(0);
      expect(enqueue).not.toHaveBeenCalled();
      expect(meetings.markReadersTranscriptsTried).toHaveBeenCalledWith(
        ['meeting-1'],
        NOW.toISOString(),
      );
    });

    it('reads nothing while the server has no AI', async () => {
      delete process.env.AI_PROVIDER;
      const { service, meetings } = setup();
      await expect(service.sweep(NOW)).resolves.toBe(0);
      expect(meetings.findReadersTranscriptsDue).not.toHaveBeenCalled();
    });
  });

  describe('making it', () => {
    it('writes a count where the name stood, and nothing else', async () => {
      const { run, generateObject, meetings } = setup();
      generateObject.mockResolvedValue(ok([{ line: 2, names: ['Sam'] }]));
      await expect(run()).resolves.toEqual({
        meeting_id: 'meeting-1',
        private_line_count: 1,
        left_out_count: 0,
      });
      expect(meetings.saveReadersTranscript).toHaveBeenCalledWith(
        CHAPTER,
        'meeting-1',
        POSTED_AT,
        WHOLE.replace('Sam', 'one member'),
      );
      const [task, request, context] = generateObject.mock.calls[0];
      expect(task).toBe('transcript.private');
      expect(request.messages[0].content).toContain('Sam Rivera');
      expect(context).toEqual({
        chapterId: CHAPTER,
        actingUserId: 'poster',
        runId: 'run-1',
        chapterUpkeep: true,
      });
    });

    it('copies a transcript that names nobody as it is', async () => {
      const { run, generateObject, meetings } = setup();
      generateObject.mockResolvedValue(ok([]));
      await run();
      expect(meetings.saveReadersTranscript.mock.calls[0][3]).toBe(WHOLE);
    });

    it('asks once more when it names someone its line doesn’t write', async () => {
      const { run, generateObject, meetings } = setup();
      generateObject
        .mockResolvedValueOnce(ok([{ line: 2, names: ['Samm'] }]))
        .mockResolvedValueOnce(ok([{ line: 2, names: ['Sam'] }]));
      await expect(run()).resolves.toMatchObject({ left_out_count: 0 });
      expect(generateObject).toHaveBeenCalledTimes(2);
      expect(meetings.saveReadersTranscript.mock.calls[0][3]).toBe(
        WHOLE.replace('Sam', 'one member'),
      );
    });

    it('takes out a name said late in a long meeting, that only the last part reads', async () => {
      const talk = 'Speaker 1: We went over the plan for formal again.\n';
      const long = `${talk.repeat(1500)}Speaker 2: Sam still owes $90.`;
      const { run, generateObject, meetings } = setup({
        row: minutes({ whole_transcript: long }),
      });
      generateObject.mockImplementation(
        async (
          _task: string,
          { messages }: { messages: { content: string }[] },
        ) => {
          const said = /^(\d+)\| .*\bSam still owes/mu.exec(
            messages[0].content,
          );
          return ok(said ? [{ line: Number(said[1]), names: ['Sam'] }] : []);
        },
      );
      await run();
      expect(generateObject.mock.calls.length).toBeGreaterThan(1);
      expect(meetings.saveReadersTranscript.mock.calls[0][3]).toBe(
        long.replace('Sam', 'One member'),
      );
    });

    it('reads a long meeting in parts, and saves it only when every part is read', async () => {
      const long = `${WHOLE}\n`.repeat(900);
      const { run, generateObject, meetings } = setup({
        row: minutes({ whole_transcript: long }),
      });
      generateObject.mockResolvedValue(ok([]));
      generateObject.mockResolvedValueOnce({ status: 'refused' });
      await expect(run()).rejects.toThrow(AiRunFailure);
      expect(generateObject.mock.calls.length).toBeGreaterThan(1);
      expect(meetings.saveReadersTranscript).not.toHaveBeenCalled();
    });

    it.each([
      [{ status: 'unavailable', reason: 'consent' }, 'not_permitted', false],
      [{ status: 'unavailable', reason: 'spend_cap' }, 'spend_limit', false],
      [{ status: 'refused' }, 'handler_failed', false],
      [{ status: 'invalid_output' }, 'handler_failed', true],
    ])(
      'saves nothing when the read ends as %j',
      async (answer, reason, retry) => {
        const { run, generateObject, meetings } = setup();
        generateObject.mockResolvedValue(answer);
        await expect(run()).rejects.toMatchObject({
          reason,
          retryable: retry,
        });
        expect(meetings.saveReadersTranscript).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['deleted', null],
      ['back in draft', minutes({ status: 'draft', posted_at: null })],
      ['already has one', minutes({ transcript: 'Done.' })],
    ])('reads nothing when the minutes are %s', async (_, row) => {
      const { run, generateObject } = setup({ row });
      await expect(run()).resolves.toBeUndefined();
      expect(generateObject).not.toHaveBeenCalled();
    });
  });
});
