import { Logger } from '@nestjs/common';
import { rowsWritten } from '#test/helpers/written-rows';
import {
  recordEvent,
  setRecordingRules,
} from '../../infrastructure/observability/rows';
import { RecordingRulesService } from './recording-rules.service';

describe('RecordingRulesService', () => {
  const repository = { findOff: jest.fn(), findUserIds: jest.fn() };
  let service: RecordingRulesService;
  let warn: jest.SpyInstance;
  const saved = { ...process.env };

  /** What a row of the team's own, in this chapter, may say now. */
  const says = async (chapterId: string) => {
    const [row] = await rowsWritten(() =>
      recordEvent('task-created', { userId: 'user-team', chapterId }, {}),
    );
    if (!row) return 'nothing';
    return row.person && row.chapter ? 'who' : 'no chapter, nobody';
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new RecordingRulesService(repository);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    repository.findOff.mockResolvedValue(new Set(['chapter-off']));
    repository.findUserIds.mockResolvedValue(new Set(['user-team']));
    process.env.TEAM_ACCOUNT_EMAILS = 'One@example.com';
    process.env.ANALYTICS_HMAC_SALT = 'recording-rules-spec-salt';
  });
  afterEach(() => {
    process.env = { ...saved };
    setRecordingRules(undefined);
    jest.restoreAllMocks();
  });

  it('loads who is off and who is on the team before the first request', async () => {
    expect(await says('chapter-1')).toBe('no chapter, nobody');
    await service.onApplicationBootstrap();
    expect(repository.findUserIds).toHaveBeenCalledWith(['one@example.com']);
    expect(await says('chapter-1')).toBe('who');
    expect(await says('chapter-off')).toBe('nothing');
    expect(warn).not.toHaveBeenCalled();
  });

  it('says once, at start, that nobody is on the team, and fails nothing', async () => {
    delete process.env.TEAM_ACCOUNT_EMAILS;
    repository.findUserIds.mockResolvedValue(new Set());
    await service.onApplicationBootstrap();
    await service.handleRecordingRulesLoad();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('TEAM_ACCOUNT_EMAILS'),
    );
  });

  it('keeps the last answer, and still boots, when the read fails', async () => {
    await service.handleRecordingRulesLoad();
    repository.findOff.mockRejectedValue(new Error('down'));
    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
    await expect(service.handleRecordingRulesLoad()).resolves.toBeUndefined();
    expect(await says('chapter-1')).toBe('who');
    expect(await says('chapter-off')).toBe('nothing');
  });

  it('keeps reading on a staging whose chapter moved to production', async () => {
    process.env.NODE_ENV = 'staging';
    process.env.SUPABASE_URL = 'https://hnoyzpidbmizhbqaiity.supabase.co';
    process.env.MOVED_TO_PRODUCTION = 'true';
    await service.handleRecordingRulesLoad();
    expect(repository.findOff).toHaveBeenCalledTimes(1);
  });

  describe('after a chapter saves its choice', () => {
    it('holds it, whatever a load begun before the save answers later', async () => {
      let answer: (off: Set<string>) => void = () => {};
      repository.findOff.mockReturnValueOnce(
        new Promise((resolve) => (answer = resolve)),
      );
      const older = service.handleRecordingRulesLoad();
      repository.findOff.mockResolvedValue(new Set(['chapter-1']));
      await service.reload();
      expect(await says('chapter-1')).toBe('nothing');
      answer(new Set());
      await older;
      expect(await says('chapter-1')).toBe('nothing');
    });

    it('names no chapter and nobody while it cannot be read, until it can', async () => {
      await service.onApplicationBootstrap();
      repository.findOff.mockRejectedValueOnce(new Error('down'));
      await expect(service.reload()).resolves.toBeUndefined();
      expect(await says('chapter-1')).toBe('no chapter, nobody');
      await service.handleRecordingRulesLoad();
      expect(await says('chapter-1')).toBe('who');
    });
  });
});
