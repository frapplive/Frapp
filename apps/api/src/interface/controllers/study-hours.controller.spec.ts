import { ParseUUIDPipe } from '@nestjs/common';
import {
  GUARDS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
} from '@nestjs/common/constants';
import { FALLBACK_TIME_ZONE } from '@repo/validation';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { StudyHoursService } from '../../application/services/study-hours.service';
import { SystemPermissions } from '#domain/constants/permissions';
import { REQUIRED_MODULE_KEY } from '../decorators/module.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { StudyHoursController } from './study-hours.controller';

const CHAPTER = 'chapter-1';
const CALLER = 'user-caller';
const MEMBER = 'user-member';
const NOW = new Date('2026-12-22T18:00:00Z');

describe('StudyHoursController', () => {
  const service = {
    mine: jest.fn(),
    week: jest.fn(),
    semester: jest.fn(),
    person: jest.fn(),
    setRequirements: jest.fn(),
    endRequirement: jest.fn(),
  };
  let controller: StudyHoursController;

  beforeEach(async () => {
    jest.useFakeTimers({ now: NOW });
    const module = await createUnguardedTestingModule({
      controllers: [StudyHoursController],
      providers: [{ provide: StudyHoursService, useValue: service }],
    }).compile();
    controller = module.get(StudyHoursController);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.resetAllMocks();
  });

  /** Every route on the controller, by method name. */
  const routes = Object.getOwnPropertyNames(
    StudyHoursController.prototype,
  ).flatMap((name) => {
    const handler = Object.getOwnPropertyDescriptor(
      StudyHoursController.prototype,
      name,
    )!.value as object;
    return Reflect.hasMetadata(METHOD_METADATA, handler)
      ? [{ name, handler }]
      : [];
  });

  describe('who may read it', () => {
    it('checks the session, the chapter and the permission, in that order', () => {
      expect(
        Reflect.getMetadata(GUARDS_METADATA, StudyHoursController),
      ).toEqual([SupabaseAuthGuard, ChapterGuard, PermissionsGuard]);
      expect(
        Reflect.getMetadata(REQUIRED_MODULE_KEY, StudyHoursController),
      ).toBe('hours');
    });

    // Who owes hours is private to the member and whoever manages study
    // hours, so a route added here without the permission fails this.
    it('needs Manage study hours on every route but the caller’s own', () => {
      const open = routes
        .filter(({ handler }) => {
          const needs = Reflect.getMetadata(PERMISSIONS_KEY, handler) as
            string[] | undefined;
          return !needs?.includes(SystemPermissions.STUDY_HOURS_MANAGE);
        })
        .map(({ name }) => name);

      expect(open).toEqual(['mine']);
      expect(routes).toHaveLength(6);
      expect(
        Reflect.getMetadata(PERMISSIONS_KEY, StudyHoursController),
      ).toEqual([SystemPermissions.MEMBERS_VIEW]);
    });

    it('answers about the caller alone at `mine`', async () => {
      service.mine.mockResolvedValue({ sessions: [] });

      await controller.mine(CHAPTER, CALLER, 'America/New_York');

      expect(service.mine).toHaveBeenCalledWith(CHAPTER, CALLER, {
        now: NOW,
        timeZone: 'America/New_York',
      });
    });
  });

  describe('the caller’s time zone', () => {
    const dto = { user_ids: [MEMBER], minutes: 180, kind: 'weekly' } as const;

    it.each([
      ['the one sent', 'Asia/Tokyo', 'Asia/Tokyo'],
      ['none sent', undefined, FALLBACK_TIME_ZONE],
      ['one that isn’t real', 'Mars/Olympus', FALLBACK_TIME_ZONE],
      ['a bare offset', '-05:00', FALLBACK_TIME_ZONE],
    ])('on every read and write that has a week: %s', async (_, sent, used) => {
      const reader = { now: NOW, timeZone: used };

      await controller.mine(CHAPTER, CALLER, sent);
      await controller.week(CHAPTER, sent, { week: '2026-12-13' });
      await controller.semester(CHAPTER, sent, {});
      await controller.person(CHAPTER, MEMBER, sent, { semester: 'spring' });
      await controller.setRequirements(CHAPTER, CALLER, sent, {
        ...dto,
        user_ids: [...dto.user_ids],
      });
      await controller.endRequirement(CHAPTER, MEMBER, sent);

      expect(service.mine).toHaveBeenCalledWith(CHAPTER, CALLER, reader);
      expect(service.week).toHaveBeenCalledWith(CHAPTER, '2026-12-13', reader);
      expect(service.semester).toHaveBeenCalledWith(CHAPTER, undefined, reader);
      expect(service.person).toHaveBeenCalledWith(
        CHAPTER,
        MEMBER,
        'spring',
        reader,
      );
      expect(service.setRequirements).toHaveBeenCalledWith(
        CHAPTER,
        { ...dto, due_on: undefined },
        CALLER,
        reader,
      );
      expect(service.endRequirement).toHaveBeenCalledWith(
        CHAPTER,
        MEMBER,
        reader,
      );
    });
  });

  it('reads the semester running now when none is named', async () => {
    await controller.semester(CHAPTER, 'UTC', {});
    await controller.semester(CHAPTER, 'UTC', { semester: 'spring' });

    const reader = { now: NOW, timeZone: 'UTC' };
    expect(service.semester.mock.calls).toEqual([
      [CHAPTER, undefined, reader],
      [CHAPTER, 'spring', reader],
    ]);
  });

  it('refuses a member id that isn’t a uuid before the service sees it', () => {
    for (const method of ['person', 'endRequirement'] as const) {
      const args = Reflect.getMetadata(
        '__routeArguments__',
        StudyHoursController,
        method,
      ) as Record<string, { data?: unknown; pipes: unknown[] }>;
      const param = Object.values(args).find(({ data }) => data === 'userId');
      expect(param?.pipes).toEqual([ParseUUIDPipe]);
    }
  });

  it('answers nothing for a member taken off', async () => {
    service.endRequirement.mockResolvedValue(undefined);

    await expect(
      controller.endRequirement(CHAPTER, MEMBER, undefined),
    ).resolves.toBeUndefined();
    const { handler } = routes.find(({ name }) => name === 'endRequirement')!;
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(204);
  });
});
