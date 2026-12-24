// These are behavioural test doubles, not a module-resolution workaround: the
// `@repo/*` dists are CJS and import fine here (the `@repo/chapter-theme` mock
// below spreads the real module, `@repo/validation` loads unmocked, and
// custom-field-provisioning.spec.ts imports CUSTOM_FIELDS_SEED directly). An earlier version of this comment claimed they
// were ESM-only and untransformable — they are not; the symptom behind that was
// an unbuilt `dist`, fixed by building the packages.
//
// The two below are stubbed so this file exercises onboarding *orchestration*
// against a fixed archetype/palette rather than the real seed's contents.
jest.mock('@repo/org-archetypes', () => ({
  // @repo/validation builds its config schema from the real key list (#4394).
  ARCHETYPE_KEYS: jest.requireActual<typeof import('@repo/org-archetypes')>(
    '@repo/org-archetypes',
  ).ARCHETYPE_KEYS,
  buildChapterConfigFromArchetype: jest.fn((key: string) => ({
    archetype: key,
    modules: { chat: true, members: true, announcements: true },
    vocabulary: {
      recruitment: 'Rush',
      pledge: 'New member',
      class: 'Pledge class',
    },
    customFields: [],
    workflows: [],
  })),
  getArchetype: jest.fn((key: string) => ({ key, label: key })),
}));
jest.mock('@repo/chapter-theme', () => ({
  // Mirrors the real DeriveChapterPaletteResult shape. Returning a partial
  // object here hid a live defect once: the service read a result field
  // unguarded, threw, and the try/catch onboarding then had turned that into a
  // silently missing theme_palette. #1147 removed that try/catch, so a throw
  // now fails onboarding outright. `buildChapterPalette` and
  // `logChapterPaletteWarnings` (chapter-palette.ts, not mocked) read
  // `invalidSeed` and iterate `contrastChecks` and `fillChecks`. Keep this in
  // step with packages/chapter-theme.
  deriveChapterPalette: jest.fn(() => ({
    palette: { '--accent-primary': '#C49A3A' },
    resolvedSeed: '#F2B72E',
    invalidSeed: false,
    fillChecks: [],
    contrastChecks: [
      {
        role: '--accent-text',
        against: '#0E0D0B',
        ratio: 7.2,
        passes: true,
      },
    ],
  })),
  // The real constant, not a stand-in: a writer that dropped the stamp would
  // otherwise persist `undefined` here and still pass (#1165).
  CHAPTER_PALETTE_ENGINE_VERSION: jest.requireActual<{
    CHAPTER_PALETTE_ENGINE_VERSION: number;
  }>('@repo/chapter-theme').CHAPTER_PALETTE_ENGINE_VERSION,
  // The real bridge: `buildChapterPalette` stores the engine's map under both
  // key sets, so the double has to carry the function that adds the second.
  withLegacyPaletteKeys: jest.requireActual<
    typeof import('@repo/chapter-theme')
  >('@repo/chapter-theme').withLegacyPaletteKeys,
}));
// Only the policy version is stubbed; `@repo/validation` stays real, because
// the seeding path validates every candidate row with the actual
// `CreateCustomFieldSchema`.
jest.mock('#domain/constants/legal', () => ({
  LEGAL_POLICY_VERSION: 'test-version',
}));
jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<typeof import('@sentry/nestjs')>('@sentry/nestjs'),
  captureException: jest.fn(),
  captureMessage: jest.fn(),
}));

import * as Sentry from '@sentry/nestjs';

import { Test, TestingModule } from '@nestjs/testing';
import { buildChapterConfigFromArchetype } from '@repo/org-archetypes';
import {
  CHAPTER_ALREADY_ON_FRAPP_CODE,
  CHAPTER_STILL_OPENING_CODE,
} from '@repo/validation';
import {
  ChapterOnboardingService,
  welcomeGreeting,
} from './chapter-onboarding.service';
import { ChapterService, type TenantSeed } from './chapter.service';
import { ActivationService } from './activation.service';
import { LegalAcceptanceService } from './legal-acceptance.service';
import { SchoolService } from './affiliation/school.service';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
} from '#domain/repositories/chat.repository.interface';
import { CUSTOM_FIELD_REPOSITORY } from '#domain/repositories/custom-field.repository.interface';
import { CHAPTER_DIRECTORY_REPOSITORY } from '#domain/repositories/chapter-directory.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { PLAN_CREDIT_REPOSITORY } from '#domain/repositories/plan-credit.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { SupabaseQueryError } from '../../infrastructure/supabase/supabase-query-error';
import type { Chapter } from '#domain/entities/chapter.entity';
import type { ChapterOnboardingInput } from './chapter-onboarding.service';
import { AnalyticsService } from './analytics.service';
import { COUNCIL_CHAPTER_INVITE_REPOSITORY } from '#domain/repositories/council-chapter-invite.repository.interface';
import { chapterFixture } from '#test/helpers/entity-fixtures';
import { RateLimitedError } from '#domain/errors/domain-error';

// Read from the real package, not the mock above: compared against the mocked
// value, a mock that dropped the constant would make both sides `undefined`.
const { CHAPTER_PALETTE_ENGINE_VERSION } = jest.requireActual<{
  CHAPTER_PALETTE_ENGINE_VERSION: number;
}>('@repo/chapter-theme');

const SYSTEM_SENDER_ID = '00000000-0000-0000-0000-000000000000';

function makeChapter(): Chapter {
  return chapterFixture({
    name: 'Sigma Phi Epsilon',
    university: 'UCLA',
    created_at: '2026-05-24',
    updated_at: '2026-05-24',
  });
}

/** A chapter an earlier submit made: the founder's own unless said. */
function standing({
  minutesOld = 60,
  ...over
}: Partial<Chapter> & { minutesOld?: number } = {}): Chapter {
  return chapterFixture({
    id: 'standing',
    legal_accepted_by: 'user-1',
    created_at: new Date(Date.now() - minutesOld * 60_000).toISOString(),
    ...over,
  });
}

function directoryRowTaken() {
  return new SupabaseQueryError({
    code: '23505',
    message:
      'duplicate key value violates unique constraint "chapters_directory_id_unique"',
  });
}

describe('ChapterOnboardingService', () => {
  let service: ChapterOnboardingService;
  let chapterService: { create: jest.Mock };
  let findChannelByName: jest.Mock;
  let mockActivation: jest.Mocked<Pick<ActivationService, 'record'>>;
  let mockLegalAcceptance: jest.Mocked<
    Pick<LegalAcceptanceService, 'requireOrAccept'>
  >;
  let messageInsert: jest.Mock;
  let requestInsert: jest.Mock;
  let fieldsUpsert: jest.Mock;
  let findStartedByUserSince: jest.Mock;
  const recordReferral = jest.fn();
  let linkFoundersSchool: jest.Mock;
  let acceptForFounder: jest.Mock;
  let trackForChapter: jest.Mock;
  let findByDirectoryId: jest.Mock;
  let wasUsed: jest.Mock;
  let deleteUnopened: jest.Mock;
  let updateChapter: jest.Mock;
  let findMembership: jest.Mock;
  let countMembers: jest.Mock;

  beforeEach(async () => {
    findByDirectoryId = jest.fn().mockResolvedValue(null);
    wasUsed = jest.fn().mockResolvedValue(false);
    deleteUnopened = jest.fn().mockResolvedValue(true);
    updateChapter = jest.fn((id: string, columns: Partial<Chapter>) =>
      Promise.resolve(standing({ id, ...columns })),
    );
    findMembership = jest.fn().mockResolvedValue(null);
    countMembers = jest.fn().mockResolvedValue(1);
    linkFoundersSchool = jest.fn().mockResolvedValue('school-rpi');
    acceptForFounder = jest.fn().mockResolvedValue([]);
    trackForChapter = jest.fn().mockResolvedValue(undefined);
    findStartedByUserSince = jest.fn().mockResolvedValue([]);
    chapterService = {
      create: jest.fn(async (_userId, _data, seed: TenantSeed) => {
        const chapter = makeChapter();
        await seed.beforeFounder?.(chapter);
        return chapter;
      }),
    };
    mockActivation = { record: jest.fn().mockResolvedValue(true) };
    mockLegalAcceptance = {
      requireOrAccept: jest.fn().mockResolvedValue(undefined),
    };

    recordReferral.mockReset().mockResolvedValue(true);
    findChannelByName = jest.fn().mockResolvedValue({ id: 'chan-general' });
    messageInsert = jest.fn().mockResolvedValue({ id: 'msg-welcome' });
    requestInsert = jest.fn().mockResolvedValue(undefined);
    fieldsUpsert = jest.fn().mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChapterOnboardingService,
        { provide: ChapterService, useValue: chapterService },
        {
          provide: CHAT_CHANNEL_REPOSITORY,
          useValue: { findByName: findChannelByName },
        },
        {
          provide: CHAT_MESSAGE_REPOSITORY,
          useValue: { create: messageInsert },
        },
        {
          provide: CUSTOM_FIELD_REPOSITORY,
          useValue: { seedDefaults: fieldsUpsert },
        },
        {
          provide: CHAPTER_DIRECTORY_REPOSITORY,
          useValue: { createRequest: requestInsert },
        },
        { provide: ActivationService, useValue: mockActivation },
        { provide: LegalAcceptanceService, useValue: mockLegalAcceptance },
        {
          provide: CHAPTER_REPOSITORY,
          useValue: {
            findStartedByUserSince,
            findByDirectoryId,
            wasUsed,
            deleteUnopened,
            update: updateChapter,
          },
        },
        {
          provide: MEMBER_REPOSITORY,
          useValue: {
            findByUserAndChapter: findMembership,
            countByChapter: countMembers,
          },
        },
        { provide: SchoolService, useValue: { linkFoundersSchool } },
        { provide: PLAN_CREDIT_REPOSITORY, useValue: { recordReferral } },
        {
          provide: COUNCIL_CHAPTER_INVITE_REPOSITORY,
          useValue: { acceptForFounder },
        },
        { provide: AnalyticsService, useValue: { trackForChapter } },
      ],
    }).compile();

    service = module.get(ChapterOnboardingService);
  });

  const directoryDto: ChapterOnboardingInput = {
    name: 'Sigma Phi Epsilon',
    university: 'UCLA',
    accept_terms_privacy: true,
    org_archetype: 'nphc',
    directory_id: '11111111-1111-1111-1111-111111111111',
    branding: {
      greek_letters: 'ΣΦΕ',
      designation: 'California Eta',
      school_short: 'UCLA',
      founded_at: 1948,
      colors: { accent: '#C9A56F' },
    },
  };

  describe("a council's invite to the founder (#9071)", () => {
    it('becomes a link that waits on them, once the school is linked', async () => {
      acceptForFounder.mockResolvedValue([{ council_id: 'ifc' }]);
      await service.onboard('user-1', directoryDto, 'founder@example.com');
      expect(acceptForFounder).toHaveBeenCalledWith(
        makeChapter().id,
        'founder@example.com',
      );
      expect(linkFoundersSchool.mock.invocationCallOrder[0]).toBeLessThan(
        acceptForFounder.mock.invocationCallOrder[0],
      );
      expect(trackForChapter).toHaveBeenCalledWith(
        'council_link_changed',
        'ifc',
        { side: 'council', status: 'proposed', asked_by: 'council' },
      );
    });

    it('is left alone without a verified address or a directory row', async () => {
      await service.onboard('user-1', directoryDto);
      await service.onboard(
        'user-1',
        { ...directoryDto, directory_id: undefined },
        'founder@example.com',
      );
      expect(acceptForFounder).not.toHaveBeenCalled();
    });

    it("doesn't undo the chapter when it can't be claimed", async () => {
      acceptForFounder.mockRejectedValue(new Error('down'));
      await expect(
        service.onboard('user-1', directoryDto, 'founder@example.com'),
      ).resolves.toMatchObject({ id: makeChapter().id });
    });
  });

  it('records who brought it in, and opens even when that fails', async () => {
    recordReferral.mockRejectedValueOnce(new Error('database down'));
    const opened = await service.onboard('user-1', {
      ...directoryDto,
      brought_by: 'alpha-at-state',
    });
    expect(recordReferral).toHaveBeenCalledWith(opened.id, 'alpha-at-state');

    await service.onboard('user-2', directoryDto);
    expect(recordReferral).toHaveBeenCalledTimes(1);
  });

  it('refuses a directory row a chapter on Frapp already links (#6562)', async () => {
    findByDirectoryId.mockResolvedValue(
      standing({ legal_accepted_by: 'someone-else' }),
    );
    wasUsed.mockResolvedValue(true);

    await expect(service.onboard('user-1', directoryDto)).rejects.toMatchObject(
      {
        status: 409,
        body: { code: CHAPTER_ALREADY_ON_FRAPP_CODE },
      },
    );
    expect(findByDirectoryId).toHaveBeenCalledWith(
      '11111111-1111-1111-1111-111111111111',
    );
    expect(chapterService.create).not.toHaveBeenCalled();
  });

  it('answers the same 409 when a race past the check trips the unique index (#7845)', async () => {
    // Both founders read the row as free; the other's chapter landed first.
    findByDirectoryId
      .mockResolvedValueOnce(null)
      .mockResolvedValue(
        standing({ legal_accepted_by: 'someone-else', minutesOld: 0 }),
      );
    wasUsed.mockResolvedValue(true);
    chapterService.create.mockRejectedValueOnce(directoryRowTaken());

    await expect(service.onboard('user-1', directoryDto)).rejects.toMatchObject(
      {
        status: 409,
        body: { code: CHAPTER_ALREADY_ON_FRAPP_CODE },
      },
    );
  });

  // The founder's own second try (#8873): their first one worked and the
  // answer never arrived, or it stopped partway.
  describe('a second try at the same chapter', () => {
    const byHandDto: ChapterOnboardingInput = {
      ...directoryDto,
      directory_id: undefined,
    };
    const ownByHand = (over: Parameters<typeof standing>[0] = {}) =>
      standing({
        directory_id: null,
        name: 'Sigma Phi Epsilon',
        university: 'UCLA',
        branding: { designation: 'California Eta' },
        ...over,
      });

    it.each([
      ['picked from the directory', directoryDto, standing()],
      ['described by hand', byHandDto, ownByHand()],
      [
        'described by hand, typed a little differently',
        { ...byHandDto, name: ' sigma phi epsilon ' },
        ownByHand(),
      ],
    ])(
      'answers the chapter the first try made, %s, and makes nothing',
      async (_how, dto, first) => {
        findByDirectoryId.mockResolvedValue(first);
        findStartedByUserSince.mockResolvedValue([first]);
        findMembership.mockResolvedValue({ id: 'm-1' });
        mockActivation.record.mockResolvedValue(false);

        await expect(service.onboard('user-1', dto)).resolves.toMatchObject({
          id: 'standing',
          already_started: true,
        });
        expect(findMembership).toHaveBeenCalledWith('user-1', 'standing');
        expect(chapterService.create).not.toHaveBeenCalled();
        expect(messageInsert).not.toHaveBeenCalled();
        expect(requestInsert).not.toHaveBeenCalled();
      },
    );

    it('greets a chapter the first try stopped before greeting', async () => {
      findByDirectoryId.mockResolvedValue(standing());
      findMembership.mockResolvedValue({ id: 'm-1' });
      await expect(
        service.onboard('user-1', directoryDto),
      ).resolves.toMatchObject({ id: 'standing', already_started: false });
      expect(messageInsert).toHaveBeenCalledTimes(1);
    });

    it('gives it what they chose last, while nobody else is in it', async () => {
      findByDirectoryId.mockResolvedValue(
        standing({ accent_color: '#C9A56F', org_archetype: 'ifc' }),
      );
      findMembership.mockResolvedValue({ id: 'm-1' });
      const changed: ChapterOnboardingInput = {
        ...directoryDto,
        branding: { ...directoryDto.branding, colors: { accent: '#1F5FAF' } },
      };
      await expect(service.onboard('user-1', changed)).resolves.toMatchObject({
        accent_color: '#1F5FAF',
        org_archetype: 'nphc',
      });
      const [id, columns] = updateChapter.mock.calls[0];
      expect(id).toBe('standing');
      // The look and the type only: never who accepted the terms, or when.
      expect(Object.keys(columns).sort()).toEqual([
        'accent_color',
        'branding',
        'enabled_modules',
        'org_archetype',
        'theme_palette',
        'theme_palette_engine_version',
        'vocabulary',
      ]);
    });

    it('changes nothing once somebody else is in it', async () => {
      findByDirectoryId.mockResolvedValue(standing({ name: 'Zeta Beta Zeta' }));
      findMembership.mockResolvedValue({ id: 'm-1' });
      countMembers.mockResolvedValue(2);
      await expect(
        service.onboard('user-1', directoryDto),
      ).resolves.toMatchObject({ name: 'Zeta Beta Zeta' });
      expect(updateChapter).not.toHaveBeenCalled();
    });

    it('never clears one that was opened, though nobody is in it now (#8895)', async () => {
      await expect(
        service.meetStanding('user-1', standing({ minutesOld: 25 * 60 }), true),
      ).resolves.toBe('taken');
      expect(deleteUnopened).not.toHaveBeenCalled();
    });

    it('is refused as anyone is once the day is over', async () => {
      findByDirectoryId.mockResolvedValue(standing({ minutesOld: 25 * 60 }));
      findMembership.mockResolvedValue({ id: 'm-1' });
      wasUsed.mockResolvedValue(true);
      await expect(
        service.onboard('user-1', directoryDto),
      ).rejects.toMatchObject({
        status: 409,
        body: { code: CHAPTER_ALREADY_ON_FRAPP_CODE },
      });
      expect(updateChapter).not.toHaveBeenCalled();
    });

    it('answers it past the daily ceiling too', async () => {
      findByDirectoryId.mockResolvedValue(standing());
      findStartedByUserSince.mockResolvedValue([
        standing({ minutesOld: 300 }),
        standing({ minutesOld: 200 }),
        standing({ minutesOld: 5 }),
      ]);
      findMembership.mockResolvedValue({ id: 'm-1' });
      await expect(
        service.onboard('user-1', directoryDto),
      ).resolves.toMatchObject({ id: 'standing' });
    });

    it.each([
      ['their own', 'user-1'],
      ["someone else's", 'someone-else'],
    ])(
      'asks for a moment while %s first try is setting it up',
      async (_whose, starter) => {
        findByDirectoryId.mockResolvedValue(
          standing({ minutesOld: 0, legal_accepted_by: starter }),
        );
        await expect(
          service.onboard('user-1', directoryDto),
        ).rejects.toMatchObject({
          status: 503,
          body: { code: CHAPTER_STILL_OPENING_CODE },
        });
        expect(deleteUnopened).not.toHaveBeenCalled();
        expect(chapterService.create).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['their own', directoryDto, standing()],
      [
        "someone else's",
        directoryDto,
        standing({ legal_accepted_by: 'someone-else' }),
      ],
      ['one described by hand', byHandDto, ownByHand()],
    ])(
      'clears a setup that stopped partway, %s, and starts again',
      async (_whose, dto, leftover) => {
        findByDirectoryId.mockResolvedValue(leftover);
        findStartedByUserSince.mockResolvedValue([leftover]);
        await expect(service.onboard('user-1', dto)).resolves.toMatchObject({
          already_started: false,
        });
        expect(deleteUnopened).toHaveBeenCalledWith('standing');
        expect(chapterService.create).toHaveBeenCalledTimes(1);
      },
    );

    it('answers its own chapter when the first try wins the race', async () => {
      findByDirectoryId
        .mockResolvedValueOnce(null)
        .mockResolvedValue(standing({ minutesOld: 0 }));
      findMembership.mockResolvedValue({ id: 'm-1' });
      mockActivation.record.mockResolvedValue(false);
      chapterService.create.mockRejectedValueOnce(directoryRowTaken());
      await expect(
        service.onboard('user-1', directoryDto),
      ).resolves.toMatchObject({ id: 'standing', already_started: true });
    });

    it.each([
      ['another name', ownByHand({ name: 'Zeta Beta Zeta' })],
      ['another school', ownByHand({ university: 'USC' })],
      ['another designation', ownByHand({ branding: { designation: 'Beta' } })],
      ['a chapter from the directory', ownByHand({ directory_id: 'dir-1' })],
      ['a council', ownByHand({ kind: 'council' })],
    ])('makes a new one by hand after %s', async (_what, other) => {
      findStartedByUserSince.mockResolvedValue([other]);
      findMembership.mockResolvedValue({ id: 'm-1' });
      await expect(service.onboard('user-1', byHandDto)).resolves.toMatchObject(
        { already_started: false },
      );
      expect(deleteUnopened).not.toHaveBeenCalled();
    });
  });

  it('passes through a unique violation of any other index', async () => {
    // The tenant seed after the insert has unique indexes of its own; one of
    // those failing says nothing about the directory row.
    const other = new SupabaseQueryError({
      code: '23505',
      message:
        'duplicate key value violates unique constraint "chat_channels_chapter_id_name_key"',
    });
    chapterService.create.mockRejectedValueOnce(other);

    await expect(service.onboard('user-1', directoryDto)).rejects.toBe(other);
  });

  it('asks nothing of the directory for a chapter described by hand', async () => {
    await service.onboard('user-1', {
      ...directoryDto,
      directory_id: undefined,
    });

    expect(findByDirectoryId).not.toHaveBeenCalled();
    expect(chapterService.create).toHaveBeenCalledTimes(1);
  });

  it('materializes config from the archetype seed and creates the chapter', async () => {
    await service.onboard('user-1', directoryDto);

    expect(chapterService.create).toHaveBeenCalledTimes(1);
    const [userId, payload] = chapterService.create.mock.calls[0];
    expect(userId).toBe('user-1');
    expect(payload.name).toBe('Sigma Phi Epsilon');
    expect(payload.university).toBe('UCLA');
    expect(payload.config.org_archetype).toBe('nphc');
    // enabled_modules comes from the archetype seed, not the client.
    expect(payload.config.enabled_modules).toMatchObject({ chat: true });
    expect(payload.config.directory_id).toBe(
      '11111111-1111-1111-1111-111111111111',
    );
    expect(payload.config.branding).toMatchObject({
      greek_letters: 'ΣΦΕ',
      designation: 'California Eta',
      founded_at: 1948,
      colors: { accent: '#C9A56F' },
    });
    // A derived theme palette is persisted when colors are supplied.
    expect(payload.config.theme_palette).toBeDefined();
  });

  describe('daily ceiling on starting chapters', () => {
    const HOUR = 60 * 60 * 1000;
    const startedAgo = (hours: number) => standing({ minutesOld: hours * 60 });

    it('lets someone start a chapter with two already started today', async () => {
      findStartedByUserSince.mockResolvedValue([startedAgo(3), startedAgo(1)]);
      await service.onboard('user-1', directoryDto);
      expect(chapterService.create).toHaveBeenCalledTimes(1);
      const [userId, since] = findStartedByUserSince.mock.calls[0] as [
        string,
        Date,
      ];
      expect(userId).toBe('user-1');
      expect(Date.now() - since.getTime()).toBeGreaterThanOrEqual(
        24 * HOUR - 1000,
      );
    });

    it('refuses a fourth in 24 hours before writing anything, and says when', async () => {
      findStartedByUserSince.mockResolvedValue([
        startedAgo(20),
        startedAgo(5),
        startedAgo(1),
      ]);
      const error = (await service
        .onboard('user-1', directoryDto)
        .catch((e: unknown) => e)) as RateLimitedError;
      expect(error).toBeInstanceOf(RateLimitedError);
      expect(error.getStatus()).toBe(429);
      expect(error.getResponse()).toEqual({
        code: 'chapter.start_daily_limit',
        message:
          "You've started 3 chapters in the last 24 hours, the most allowed. You can start another in about 4 hours.",
      });
      expect(chapterService.create).not.toHaveBeenCalled();
      expect(mockLegalAcceptance.requireOrAccept).not.toHaveBeenCalled();
    });

    it('answers 429 when submits sent together pass the count and the database refuses one', async () => {
      // Both submits read two started; the other one's chapter landed first,
      // and the database's trigger, counting under a lock, refused this one.
      findStartedByUserSince
        .mockResolvedValueOnce([startedAgo(20), startedAgo(5)])
        .mockResolvedValueOnce([startedAgo(20), startedAgo(5), startedAgo(0)]);
      chapterService.create.mockRejectedValueOnce(
        new SupabaseQueryError({
          code: 'FR429',
          message: 'chapters_daily_start_ceiling: 3 chapters started',
        }),
      );
      const error = (await service
        .onboard('user-1', directoryDto)
        .catch((e: unknown) => e)) as RateLimitedError;
      expect(error).toBeInstanceOf(RateLimitedError);
      expect(error.getStatus()).toBe(429);
      expect(error.getResponse()).toEqual({
        code: 'chapter.start_daily_limit',
        message:
          "You've started 3 chapters in the last 24 hours, the most allowed. You can start another in about 4 hours.",
      });
    });

    it('says a minute when the second count finds room after all', async () => {
      chapterService.create.mockRejectedValueOnce(
        new SupabaseQueryError({ code: 'FR429', message: 'refused' }),
      );
      const error = (await service
        .onboard('user-1', directoryDto)
        .catch((e: unknown) => e)) as RateLimitedError;
      expect(error.getStatus()).toBe(429);
      expect((error.getResponse() as { message: string }).message).toMatch(
        /You can start another in about a minute\.$/,
      );
    });

    it('passes any other failure of the insert through', async () => {
      const other = new SupabaseQueryError({ code: '23514', message: 'x' });
      chapterService.create.mockRejectedValueOnce(other);
      await expect(service.onboard('user-1', directoryDto)).rejects.toBe(other);
      expect(findStartedByUserSince).toHaveBeenCalledTimes(1);
    });
  });

  describe('accent map', () => {
    it('persists the accent map under both key sets, and nothing else', async () => {
      await service.onboard('user-1', directoryDto);

      const [, payload] = chapterService.create.mock.calls[0];
      // What the engine returned, and the same role again under the key
      // shipped phone builds read (`buildChapterPalette`).
      expect(payload.config.theme_palette).toMatchObject({
        '--accent-primary': '#C49A3A',
        '--signet-accent-primary': '#C49A3A',
      });
      // The #920 slice-9 cutover deleted `derivePalette`, so the column holds
      // the accent roles and no other token map. Asserted by prefix rather
      // than by naming the eight dead keys: a reintroduced writer would not
      // necessarily pick the same names.
      const written = Object.keys(
        payload.config.theme_palette as Record<string, string>,
      );
      expect(written.length).toBeGreaterThan(0);
      expect(
        written.every(
          (key) =>
            key.startsWith('--accent-') || key.startsWith('--signet-accent-'),
        ),
      ).toBe(true);
    });

    it('stamps the palette with the engine that wrote it (#1165)', async () => {
      await service.onboard('user-1', directoryDto);

      // A new chapter must read as current to the stale-palette sweep, not as
      // one of the pre-stamp rows it exists to recompute.
      const [, payload] = chapterService.create.mock.calls[0];
      expect(payload.config.theme_palette_engine_version).toBe(
        CHAPTER_PALETTE_ENGINE_VERSION,
      );
    });

    it('writes the accent map even when the chapter picked no colors', async () => {
      // `accent-engine.md` §3 defines the no-accent case as the house seed run
      // through the same pipeline, not as an absent palette — so the map is
      // written for every chapter, with no conditional half.
      const { colors: _dropped, ...brandingWithoutColors } =
        directoryDto.branding!;
      await service.onboard('user-1', {
        ...directoryDto,
        branding: brandingWithoutColors,
      });

      const [, payload] = chapterService.create.mock.calls[0];
      expect(payload.config.theme_palette).toMatchObject({
        '--accent-primary': '#C49A3A',
        '--signet-accent-primary': '#C49A3A',
      });
    });

    it('seeds the engine from the branding accent, not a third read path', async () => {
      const { deriveChapterPalette } = jest.requireMock<{
        deriveChapterPalette: jest.Mock;
      }>('@repo/chapter-theme');
      deriveChapterPalette.mockClear();

      await service.onboard('user-1', directoryDto);

      // #795: `chapters.accent_color` is a second source for this fact and can
      // disagree. Until that decision lands, no new read path.
      expect(deriveChapterPalette).toHaveBeenCalledWith('#C9A56F');
    });

    it('logs a failed fill floor like the other two writers (#2541)', async () => {
      // Onboarding used to log only a substituted seed, so a broken lift wrote
      // a sub-3:1 fill for every new chapter and nothing recorded it.
      const { deriveChapterPalette } = jest.requireMock<{
        deriveChapterPalette: jest.Mock;
      }>('@repo/chapter-theme');
      deriveChapterPalette.mockReturnValueOnce({
        palette: { '--accent-primary': '#8B0000' },
        resolvedSeed: '#8B0000',
        invalidSeed: false,
        fillChecks: [
          {
            role: '--accent-primary',
            against: '--popover',
            ratio: 1.5,
            passes: false,
          },
        ],
        contrastChecks: [],
      });
      const warn = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => undefined);

      await service.onboard('user-1', directoryDto);

      expect(warn).toHaveBeenCalledWith(
        'Chapter accent fill below 3:1 during onboarding: --accent-primary on --popover = 1.50:1',
      );
    });

    it('logs a substituted seed with the accent it was given (#840)', async () => {
      // Nothing else records it: the chapter is onboarded in plausible house
      // gold, so without this line the wrong brand colour goes unnoticed.
      const { deriveChapterPalette } = jest.requireMock<{
        deriveChapterPalette: jest.Mock;
      }>('@repo/chapter-theme');
      deriveChapterPalette.mockReturnValueOnce({
        palette: { '--accent-primary': '#DDB844' },
        resolvedSeed: '#DDB844',
        invalidSeed: true,
        fillChecks: [],
        contrastChecks: [],
      });
      const warn = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => undefined);

      await service.onboard('user-1', {
        ...directoryDto,
        branding: { ...directoryDto.branding, colors: { accent: 'crimson' } },
      });

      expect(warn).toHaveBeenCalledWith(
        'Invalid accent seed during onboarding: accent="crimson" — substituted house gold. Expected #RRGGBB.',
      );
    });
  });

  describe('accent_color mirror (#795)', () => {
    it("writes the wizard's accent to the column, not just to branding", async () => {
      await service.onboard('user-1', directoryDto);

      const [, payload] = chapterService.create.mock.calls[0];
      // Before this, the column kept its schema default `#2563EB`, so every
      // surface reading `accent_color` — the dashboard shell, mobile branding,
      // the membership summary — showed Royal Blue for a chapter that had
      // picked something else. Only `theme_palette` readers saw the real color,
      // which is why it stayed invisible on web.
      expect(payload.config.accent_color).toBe('#C9A56F');
    });

    it('leaves the column unset when the wizard collects no accent', async () => {
      await service.onboard('user-1', {
        ...directoryDto,
        branding: { greek_letters: 'ΣΦΕ' },
      });

      const [, payload] = chapterService.create.mock.calls[0];
      // Absent, not defaulted here: the column's own schema default applies,
      // and writing a value the officer never chose would be worse than leaving
      // it to the render fallback.
      expect(payload.config.accent_color).toBeUndefined();
    });
  });

  it('records the onboarding-submitted activation milestone (#267)', async () => {
    await service.onboard('user-1', directoryDto);

    expect(mockActivation.record).toHaveBeenCalledWith(
      'ch-1',
      'activation-onboarding-submitted',
      { archetype: 'nphc' },
    );
  });

  it('stamps Terms/Privacy acceptance from the session actor + server clock', async () => {
    const before = Date.now();
    await service.onboard('user-1', directoryDto);

    const [, payload] = chapterService.create.mock.calls[0];
    expect(payload.config.legal_accepted_by).toBe('user-1');
    expect(payload.config.legal_policy_version).toBe('test-version');
    expect(typeof payload.config.legal_accepted_at).toBe('string');
    // Stamped from the server clock, never supplied by the client.
    const acceptedAt = new Date(payload.config.legal_accepted_at).getTime();
    expect(acceptedAt).toBeGreaterThanOrEqual(before);
    expect(acceptedAt).toBeLessThanOrEqual(Date.now());
  });

  it("records the officer's own acceptance before the chapter or their membership exists (#2302)", async () => {
    await service.onboard('user-1', directoryDto);

    expect(mockLegalAcceptance.requireOrAccept).toHaveBeenCalledWith(
      'user-1',
      true,
    );
    expect(
      mockLegalAcceptance.requireOrAccept.mock.invocationCallOrder[0],
    ).toBeLessThan(chapterService.create.mock.invocationCallOrder[0]);
  });

  it('creates no chapter when the acceptance cannot be recorded (#2302)', async () => {
    mockLegalAcceptance.requireOrAccept.mockRejectedValueOnce(
      new Error('write failed'),
    );

    await expect(service.onboard('user-1', directoryDto)).rejects.toThrow(
      'write failed',
    );
    expect(chapterService.create).not.toHaveBeenCalled();
  });

  it('posts a welcome system_audit message into #general', async () => {
    await service.onboard('user-1', directoryDto);

    expect(findChannelByName).toHaveBeenCalledWith('ch-1', 'general');
    expect(messageInsert).toHaveBeenCalledTimes(1);
    expect(messageInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        channel_id: 'chan-general',
        sender_id: SYSTEM_SENDER_ID,
        kind: 'system_audit',
        content: 'Welcome to the California Eta chapter of Sigma Phi Epsilon.',
      }),
    );
  });

  describe('chapter mark (#2876)', () => {
    const fijiDto: ChapterOnboardingInput = {
      ...directoryDto,
      name: 'Phi Gamma Delta',
      branding: {
        greek_letters: 'ΦΓΔ',
        designation: 'Tau Nu',
        colors: { accent: '#C9A56F' },
      },
    };

    function welcomeContent(): string {
      return (messageInsert.mock.calls[0]![0] as { content: string }).content;
    }

    it('stores a short name and an opt-out from the wizard', async () => {
      await service.onboard('user-1', {
        ...fijiDto,
        branding: {
          ...fijiDto.branding,
          short_name: ' FIJI ',
          show_greek_letters: false,
        },
      });

      const [, payload] = chapterService.create.mock.calls[0];
      expect(payload.config.branding).toMatchObject({
        greek_letters: 'ΦΓΔ',
        short_name: 'FIJI',
        show_greek_letters: false,
      });
    });

    it('stores no opt-out key for a chapter that keeps its letters', async () => {
      await service.onboard('user-1', {
        ...fijiDto,
        branding: { ...fijiDto.branding, show_greek_letters: true },
      });

      const [, payload] = chapterService.create.mock.calls[0];
      expect(payload.config.branding).not.toHaveProperty('show_greek_letters');
      expect(payload.config.branding).not.toHaveProperty('short_name');
    });

    // Some organizations (Phi Gamma Delta among them) don't allow their
    // letters to be shown, so a system post names the chapter in words only,
    // whatever the letters setting (#3347).
    it.each([
      ['an opted-out chapter', false],
      ['a chapter that keeps its letters', true],
    ])(
      'welcomes %s by name, never by its Greek letters',
      async (_, showLetters) => {
        chapterService.create.mockResolvedValueOnce(
          chapterFixture({ name: 'Phi Gamma Delta' }),
        );
        await service.onboard('user-1', {
          ...fijiDto,
          branding: { ...fijiDto.branding, show_greek_letters: showLetters },
        });

        expect(welcomeContent()).toBe(
          'Welcome to the Tau Nu chapter of Phi Gamma Delta.',
        );
        expect(welcomeContent()).not.toContain('ΦΓΔ');
      },
    );

    it('welcomes a chapter by its short name ahead of its letters', async () => {
      await service.onboard('user-1', {
        ...fijiDto,
        branding: { ...fijiDto.branding, short_name: 'FIJI' },
      });

      expect(welcomeContent()).toBe('Welcome to the Tau Nu chapter of FIJI.');
    });
  });

  describe("the chapter's school (#5929)", () => {
    it("links the matched directory row's school, as the founder", async () => {
      await service.onboard('user-1', directoryDto);

      expect(linkFoundersSchool).toHaveBeenCalledWith(
        'ch-1',
        { directoryId: directoryDto.directory_id, schoolId: undefined },
        'user-1',
      );
    });

    it('links the school picked for a chapter added by hand', async () => {
      await service.onboard('user-1', {
        name: 'Made Up Chapter Name',
        university: 'Nowhere State',
        school_id: 'school-1',
        accept_terms_privacy: true,
      });

      expect(linkFoundersSchool).toHaveBeenCalledWith(
        'ch-1',
        { directoryId: undefined, schoolId: 'school-1' },
        'user-1',
      );
    });

    it('links nothing for a manual entry with no school picked', async () => {
      await service.onboard('user-1', {
        name: 'Made Up Chapter Name',
        university: 'Nowhere State',
        accept_terms_privacy: true,
      });

      expect(linkFoundersSchool).not.toHaveBeenCalled();
    });

    it('still onboards, and reports it, when linking the school fails', async () => {
      const warned = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => undefined);
      linkFoundersSchool.mockRejectedValueOnce(
        new SupabaseQueryError({ message: 'boom' }),
      );

      await expect(
        service.onboard('user-1', directoryDto),
      ).resolves.toMatchObject({ id: 'ch-1' });
      expect(warned).toHaveBeenCalled();
    });
  });

  it('records a directory request for manual entry (no directory_id)', async () => {
    const manualDto: ChapterOnboardingInput = {
      name: 'Made Up Chapter Name',
      university: 'Nowhere State',
      accept_terms_privacy: true,
      org_archetype: 'ifc',
      branding: { greek_letters: 'ΑΒΓ', designation: 'Test', founded_at: 2020 },
    };

    await service.onboard('user-1', manualDto);

    expect(requestInsert).toHaveBeenCalledTimes(1);
    expect(requestInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        chapter_id: 'ch-1',
        requested_by: 'user-1',
        org_name: 'Made Up Chapter Name',
        university: 'Nowhere State',
        archetype: 'ifc',
        founded_year: 2020,
      }),
    );
  });

  it('records the effective archetype (not null) when the DTO omits one', async () => {
    const manualDto: ChapterOnboardingInput = {
      name: 'No Archetype Chapter',
      university: 'Somewhere',
      accept_terms_privacy: true,
    };

    await service.onboard('user-1', manualDto);

    expect(requestInsert).toHaveBeenCalledWith(
      expect.objectContaining({ archetype: 'ifc' }),
    );
  });

  it('still onboards, and logs at error level, when the directory request insert fails', async () => {
    // The repository throws on a PostgREST error now, so `onboard`'s catch is
    // the only thing between a failed backfill row and a 500 for a chapter
    // that already exists.
    const logged = jest
      .spyOn(service['logger'], 'error')
      .mockImplementation(() => undefined);
    requestInsert.mockRejectedValueOnce(
      new SupabaseQueryError({ message: 'boom' }),
    );

    await expect(
      service.onboard('user-1', {
        name: 'Made Up Chapter Name',
        university: 'Nowhere State',
        accept_terms_privacy: true,
      }),
    ).resolves.toMatchObject({ id: 'ch-1' });

    expect(logged).toHaveBeenCalledWith(
      'Failed to record chapter directory request: boom',
      expect.stringMatching(/\n\s+at /),
    );
  });

  it('does not record a directory request when a directory match is provided', async () => {
    await service.onboard('user-1', directoryDto);
    expect(requestInsert).not.toHaveBeenCalled();
  });

  it('does not fail onboarding when the welcome message insert errors', async () => {
    messageInsert.mockRejectedValueOnce(
      new SupabaseQueryError({ message: 'boom' }),
    );
    await expect(
      service.onboard('user-1', directoryDto),
    ).resolves.toMatchObject({ id: 'ch-1' });
  });

  describe('archetype custom-field seeding (#572)', () => {
    // The module-level archetype mock returns `customFields: []`, which is the
    // right default for the other tests (they assert nothing about fields).
    // These override it so the provisioning path has something to write.
    function seedFields(customFields: unknown[]) {
      (buildChapterConfigFromArchetype as jest.Mock).mockReturnValueOnce({
        archetype: 'nphc',
        modules: { chat: true },
        vocabulary: { recruitment: 'Rush', pledge: 'NM', class: 'Class' },
        customFields,
        workflows: [],
      });
    }

    it('seeds the archetype default fields into chapter_custom_fields', async () => {
      seedFields([
        {
          id: 'cf_1',
          label: 'Major',
          type: 'text',
          required: true,
          visibleTo: 'chapter',
        },
        {
          id: 'cf_4',
          label: 'T-shirt size',
          type: 'select',
          required: false,
          visibleTo: 'chapter',
          options: ['XS', 'S'],
        },
      ]);

      await service.onboard('user-1', directoryDto);

      expect(fieldsUpsert).toHaveBeenCalledTimes(1);
      const [rows] = fieldsUpsert.mock.calls[0];
      expect(rows).toEqual([
        {
          chapter_id: 'ch-1',
          key: 'major',
          label: 'Major',
          type: 'text',
          required: true,
          visibility: 'chapter',
          sensitive: false,
          options: null,
          sort: 0,
        },
        {
          chapter_id: 'ch-1',
          key: 't_shirt_size',
          label: 'T-shirt size',
          type: 'select',
          required: false,
          visibility: 'chapter',
          sensitive: false,
          options: { choices: ['XS', 'S'] },
          sort: 1,
        },
      ]);
    });

    it('writes nothing when the archetype seeds no fields', async () => {
      // The module-level mock already returns `customFields: []`.
      await service.onboard('user-1', directoryDto);
      expect(fieldsUpsert).not.toHaveBeenCalled();
    });

    it('logs at error level, and still onboards, when the seed insert fails', async () => {
      // Asserting only that onboard() resolves would pass even if the outer
      // .catch() logged nothing — it guarantees resolution either way. The log
      // is the only observable effect, so it is what this pins. `error` not
      // `warn`: onboarding still returns 201, so a broken seed is invisible to
      // the officer and fails for every chapter.
      const logged = jest
        .spyOn(service['logger'], 'error')
        .mockImplementation(() => undefined);
      seedFields([
        {
          id: 'cf_1',
          label: 'Major',
          type: 'text',
          required: true,
          visibleTo: 'chapter',
        },
      ]);
      fieldsUpsert.mockRejectedValueOnce(
        new SupabaseQueryError({ message: 'boom' }),
      );

      await expect(
        service.onboard('user-1', directoryDto),
      ).resolves.toMatchObject({ id: 'ch-1' });

      expect(logged).toHaveBeenCalledWith(
        'Failed to provision archetype custom fields: boom',
        expect.stringMatching(/\n\s+at /),
      );
    });

    it('reports a failed seed to Sentry once, grouped by its site', async () => {
      const captureException = jest.mocked(Sentry.captureException);
      captureException.mockClear();
      jest
        .spyOn(service['logger'], 'error')
        .mockImplementation(() => undefined);
      seedFields([
        {
          id: 'cf_1',
          label: 'Major',
          type: 'text',
          required: true,
          visibleTo: 'chapter',
        },
      ]);
      fieldsUpsert.mockRejectedValueOnce(
        new SupabaseQueryError({ message: 'boom' }),
      );

      await expect(
        service.onboard('user-1', directoryDto),
      ).resolves.toMatchObject({ id: 'ch-1' });

      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException.mock.calls[0]?.[1]).toEqual(
        expect.objectContaining({
          level: 'error',
          fingerprint: expect.arrayContaining([
            'caught-failure',
            'onboarding-custom-field-seed',
          ]),
        }),
      );
    });

    it('warns about — and does not seed — a malformed seed entry', async () => {
      // The `skipped` channel exists only to be logged. Without this assertion
      // the whole branch can be deleted and the suite stays green, so a field
      // silently missing from every new chapter would have no trace at all.
      const warned = jest
        .spyOn(service['logger'], 'warn')
        .mockImplementation(() => undefined);
      seedFields([
        // A select with no choices: the CRUD contract rejects this shape, so
        // seeding it would create a row the Fields tab could never save again.
        {
          id: 'cf_4',
          label: 'Broken',
          type: 'select',
          required: false,
          visibleTo: 'chapter',
        },
        {
          id: 'cf_1',
          label: 'Major',
          type: 'text',
          required: true,
          visibleTo: 'chapter',
        },
      ]);

      await service.onboard('user-1', directoryDto);

      const [rows] = fieldsUpsert.mock.calls[0];
      expect(rows).toHaveLength(1);
      expect(rows[0].key).toBe('major');
      expect(warned).toHaveBeenCalledWith(expect.stringContaining('cf_4:'));
    });

    it('still creates the chapter when the field seed throws outright', async () => {
      seedFields([
        {
          id: 'cf_1',
          label: 'Major',
          type: 'text',
          required: true,
          visibleTo: 'chapter',
        },
      ]);
      const logged = jest
        .spyOn(service['logger'], 'error')
        .mockImplementation(() => undefined);
      fieldsUpsert.mockRejectedValueOnce(new Error('network down'));

      await expect(
        service.onboard('user-1', directoryDto),
      ).resolves.toMatchObject({ id: 'ch-1' });
      // The later best-effort writes must still run — a thrown seed must not
      // swallow the welcome message.
      expect(messageInsert).toHaveBeenCalled();
      // A rejection is the same every-chapter outage as a returned PostgREST
      // error, so it must log at the same level; asserting only that onboard()
      // resolves would pass at any level, or at none.
      expect(logged).toHaveBeenCalledWith(
        'Failed to provision archetype custom fields: network down',
        expect.stringMatching(/\n\s+at /),
      );
    });
  });
});

describe('welcomeGreeting', () => {
  it.each([
    ['FIJI', 'Tau Nu', 'Welcome to the Tau Nu chapter of FIJI.'],
    ['FIJI', ' Tau Nu Chapter ', 'Welcome to the Tau Nu chapter of FIJI.'],
    ['ΦΓΔ', undefined, 'Welcome to your chapter.'],
    ['ΦΓΔ', 'Tau Nu', 'Welcome to the Tau Nu chapter.'],
    ['Phi Gamma Delta (ΦΓΔ)', 'Tau Nu', 'Welcome to the Tau Nu chapter.'],
    ['FIJI Tau Nu', 'Tau Nu', 'Welcome to the Tau Nu chapter of FIJI.'],
    ['Tau Nu FIJI', 'Tau Nu', 'Welcome to the Tau Nu chapter of FIJI.'],
    ['Tau Nu', 'tau nu', 'Welcome to the tau nu chapter.'],
    ['FIJI', 'Tau Nu Chapter.', 'Welcome to the Tau Nu chapter of FIJI.'],
    ['FIJI', 'ΤΝ', 'Welcome to FIJI.'],
    [undefined, 'Tau Nu', 'Welcome to the Tau Nu chapter.'],
    [undefined, 'Chapter', 'Welcome to your chapter.'],
    [' ', '  ', 'Welcome to your chapter.'],
  ])('mark %p, designation %p reads %p', (mark, designation, expected) => {
    expect(welcomeGreeting(mark, designation)).toBe(expected);
  });
});
