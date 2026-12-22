import { GUARDS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { StudyTimerService } from '../../application/services/study-timer.service';
import { SystemPermissions } from '#domain/constants/permissions';
import type { StudySession } from '#domain/entities/study.entity';
import { NotFoundError } from '#domain/errors/domain-error';
import { REQUIRED_MODULE_KEY } from '../decorators/module.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { StartStudySessionDto } from '../dtos/study-hours.dto';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { StudySessionController } from './study-session.controller';

const CHAPTER = 'chapter-1';
const CALLER = 'user-caller';
const SESSION = {
  id: 'session-1',
  status: 'ACTIVE',
} as StudySession;

describe('StudySessionController', () => {
  const timer = {
    start: jest.fn(),
    stop: jest.fn(),
    running: jest.fn(),
    remove: jest.fn(),
    list: jest.fn(),
  };
  let controller: StudySessionController;

  beforeEach(async () => {
    const module = await createUnguardedTestingModule({
      controllers: [StudySessionController],
      providers: [{ provide: StudyTimerService, useValue: timer }],
    }).compile();
    controller = module.get(StudySessionController);
  });

  afterEach(() => jest.resetAllMocks());

  it('is any member’s, where the chapter keeps hours', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, StudySessionController),
    ).toEqual([SupabaseAuthGuard, ChapterGuard, PermissionsGuard]);
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, StudySessionController),
    ).toEqual([SystemPermissions.MEMBERS_VIEW]);
    expect(
      Reflect.getMetadata(REQUIRED_MODULE_KEY, StudySessionController),
    ).toBe('hours');
  });

  it('starts and stops the caller’s own timer', async () => {
    timer.start.mockResolvedValue(SESSION);
    timer.stop.mockResolvedValue({ ...SESSION, status: 'COMPLETED' });

    await expect(controller.start(CALLER, CHAPTER, {})).resolves.toBe(SESSION);
    await expect(controller.stop(CALLER, CHAPTER)).resolves.toMatchObject({
      status: 'COMPLETED',
    });
    expect(timer.start).toHaveBeenCalledWith(CALLER, CHAPTER);
    expect(timer.stop).toHaveBeenCalledWith(CALLER, CHAPTER);
  });

  // The service decides whose session a caller may take off, so it has to be
  // told who is asking.
  it('takes a session off as the caller', async () => {
    await expect(
      controller.remove(CALLER, CHAPTER, 'session-1'),
    ).resolves.toBeUndefined();
    expect(timer.remove).toHaveBeenCalledWith('session-1', CHAPTER, CALLER);
  });

  describe('for the phone builds already in the stores', () => {
    it('starts with the zone and place an old build sends, or with nothing', async () => {
      const problems = async (body: object) =>
        validate(plainToInstance(StartStudySessionDto, body), {
          whitelist: true,
          forbidNonWhitelisted: true,
        });

      await expect(problems({})).resolves.toEqual([]);
      await expect(
        problems({
          geofence_id: '6f1c1f39-52a9-4b1c-9d0a-3f3c0f6f2a11',
          lat: 40.1,
          lng: -75.2,
        }),
      ).resolves.toEqual([]);

      timer.start.mockResolvedValue(SESSION);
      await controller.start(CALLER, CHAPTER, { lat: 40.1, lng: -75.2 });
      expect(timer.start).toHaveBeenCalledWith(CALLER, CHAPTER);
    });

    it.each(['heartbeat', 'pause', 'resume'] as const)(
      '%s answers the running timer and changes nothing',
      async (call) => {
        timer.running.mockResolvedValue(SESSION);

        await expect(controller[call](CALLER, CHAPTER)).resolves.toBe(SESSION);
        expect(timer.start).not.toHaveBeenCalled();
        expect(timer.stop).not.toHaveBeenCalled();
      },
    );

    it.each(['heartbeat', 'pause', 'resume'] as const)(
      '%s is not found when none is running',
      async (call) => {
        timer.running.mockResolvedValue(null);

        await expect(controller[call](CALLER, CHAPTER)).rejects.toThrow(
          new NotFoundError('Your timer is not running.'),
        );
      },
    );

    it('lists the caller’s sessions', async () => {
      timer.list.mockResolvedValue([SESSION]);

      await expect(controller.list(CALLER, CHAPTER)).resolves.toEqual([
        SESSION,
      ]);
      expect(timer.list).toHaveBeenCalledWith(CALLER, CHAPTER);
    });
  });
});
