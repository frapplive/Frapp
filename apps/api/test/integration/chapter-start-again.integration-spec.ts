// A founder can always try again (#8873), against a real database.
//
// `chapter-onboarding.service.spec.ts` proves what the service decides. It
// can't prove what the decisions rest on: that deleting a half-made chapter
// really takes its tiers, roles and channels with it past every trigger and
// foreign key, that the embeds the checks read with are ones PostgREST
// accepts, and that a chapter somebody used survives them. This founds
// chapters through the real services, breaks one partway, and tries again.
//
// Run: `npm run test:integration -w apps/api -- chapter-start-again` (needs a
// local Supabase stack; skips cleanly without one).

import { randomUUID } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { CHAPTER_ALREADY_ON_FRAPP_CODE } from '@repo/validation';
import {
  ChapterOnboardingService,
  type ChapterOnboardingInput,
} from '../../src/application/services/chapter-onboarding.service';
import { ActivationService } from '../../src/application/services/activation.service';
import { ChapterDirectoryService } from '../../src/application/services/chapter-directory.service';
import { ChapterService } from '../../src/application/services/chapter.service';
import { ChapterDirectoryModule } from '../../src/modules/chapter-directory/chapter-directory.module';
import { ChapterModule } from '../../src/modules/chapter/chapter.module';
import { SupabaseModule } from '../../src/modules/supabase/supabase.module';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import type { IChatChannelRepository } from '#domain/repositories/chat.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import {
  createServiceRoleClient,
  describeIntegration,
  seedRows,
} from './stack';

describeIntegration('Starting a chapter again (#8873)', () => {
  let supabase: FrappSupabaseClient;
  let moduleRef: TestingModule;
  let onboarding: ChapterOnboardingService;

  /** One school a test, so each chapter's address starts out free. */
  let school: string;
  const schools: string[] = [];
  const users: string[] = [];
  const directoryIds: string[] = [];

  async function founder(): Promise<string> {
    const id = randomUUID();
    users.push(id);
    await seedRows(supabase, 'users', [
      {
        id,
        supabase_auth_id: randomUUID(),
        email: `founder-${id}@example.test`,
        display_name: 'Casey',
      },
    ]);
    return id;
  }

  /** A chapter in the directory nobody has started yet. */
  async function listed(): Promise<ChapterOnboardingInput> {
    const directoryId = randomUUID();
    directoryIds.push(directoryId);
    await seedRows(supabase, 'chapter_directory', [
      {
        id: directoryId,
        org_letters: 'KTG',
        org_name: 'Kappa Tau Gamma',
        chapter_designation: 'Epsilon',
        university: school,
        university_short: `CR${directoryId.slice(0, 6)}`,
      },
    ]);
    return { ...byHand(), directory_id: directoryId };
  }

  function byHand(): ChapterOnboardingInput {
    return {
      name: 'Kappa Tau Gamma',
      university: school,
      org_archetype: 'ifc',
      accept_terms_privacy: true,
      branding: { designation: 'Epsilon' },
    };
  }

  async function chaptersOf(userId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from('chapters')
      .select('id')
      .eq('legal_accepted_by', userId);
    if (error) throw error;
    return data.map((row) => row.id);
  }

  async function backdate(chapterId: string): Promise<void> {
    const { error } = await supabase
      .from('chapters')
      .update({ created_at: new Date(Date.now() - 3_600_000).toISOString() })
      .eq('id', chapterId);
    if (error) throw error;
  }

  /** Whether Find your chapter tells this person it is on Frapp. */
  async function markedOnFrapp(
    dto: ChapterOnboardingInput,
    userId: string = randomUUID(),
  ): Promise<boolean> {
    const rows = await moduleRef
      .get(ChapterDirectoryService)
      .search(userId, school);
    const row = rows.find((found) => found.id === dto.directory_id);
    if (!row) throw new Error('the directory row was not found');
    return row.on_frapp;
  }

  const refusal = {
    status: 409,
    body: { code: CHAPTER_ALREADY_ON_FRAPP_CODE },
  };

  /** The repositories the chapter service writes with, to break one. */
  function repos() {
    const service: unknown = moduleRef.get(ChapterService);
    return service as {
      channelRepo: IChatChannelRepository;
      memberRepo: IMemberRepository;
      chapterRepo: IChapterRepository;
    };
  }

  /**
   * What a server that stopped before the founder moved in leaves behind: no
   * membership, and nothing that ran after to clean up.
   */
  async function stoppedPartway(
    userId: string,
    dto: ChapterOnboardingInput,
  ): Promise<string> {
    const stopped = new Error('the server stopped');
    const { memberRepo, chapterRepo } = repos();
    jest.spyOn(memberRepo, 'create').mockRejectedValueOnce(stopped);
    jest.spyOn(chapterRepo, 'deleteUnopened').mockRejectedValueOnce(stopped);
    await expect(onboarding.onboard(userId, dto)).rejects.toThrow();
    jest.restoreAllMocks();
    const [id] = await chaptersOf(userId);
    await backdate(id);
    return id;
  }

  async function everyoneLeaves(chapterId: string): Promise<void> {
    const { error } = await supabase
      .from('members')
      .delete()
      .eq('chapter_id', chapterId);
    if (error) throw error;
  }

  async function deleteMessages(chapterId: string): Promise<void> {
    const { data } = await supabase
      .from('chat_channels')
      .select('id')
      .eq('chapter_id', chapterId);
    const { error } = await supabase
      .from('chat_messages')
      .delete()
      .in(
        'channel_id',
        (data ?? []).map((channel) => channel.id),
      );
    if (error) throw error;
  }

  async function countOf(
    table: 'chapter_custom_fields' | 'chapter_activation_milestones',
    chapterId: string,
  ): Promise<number> {
    const { count, error } = await supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('chapter_id', chapterId);
    if (error) throw error;
    return count ?? 0;
  }

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        SupabaseModule,
        ChapterModule,
        ChapterDirectoryModule,
      ],
    }).compile();
    onboarding = moduleRef.get(ChapterOnboardingService);
  });

  beforeEach(() => {
    school = `${randomUUID().slice(0, 8)} Cyprus-Rhodes`;
    schools.push(school);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await moduleRef?.close();
    if (!supabase) return;
    const { data } = await supabase
      .from('chapters')
      .select('id')
      .in('university', schools);
    const ids = (data ?? []).map((row) => row.id);
    await supabase.from('tenant_slugs').delete().in('chapter_id', ids);
    await supabase.from('chapters').delete().in('id', ids);
    await supabase
      .from('chapter_directory_requests')
      .delete()
      .in('requested_by', users);
    await supabase.from('chapter_directory').delete().in('id', directoryIds);
    await supabase.from('users').delete().in('id', users);
  });

  it.each([
    ['a chapter from the directory', listed],
    ['one described by hand', () => Promise.resolve(byHand())],
  ])('leaves nothing of %s when setup fails partway', async (_what, input) => {
    const userId = await founder();
    const dto = await input();
    const { channelRepo } = repos();
    jest
      .spyOn(channelRepo, 'createMany')
      .mockRejectedValue(new Error('pool down'));

    await expect(onboarding.onboard(userId, dto)).rejects.toThrow();
    expect(await chaptersOf(userId)).toEqual([]);

    jest.restoreAllMocks();
    const made = await onboarding.onboard(userId, dto);
    expect(made.already_started).toBe(false);
    expect(await chaptersOf(userId)).toEqual([made.id]);
    // The failed try gave its address back, so this one isn't numbered "-2".
    const { data } = await supabase
      .from('tenant_slugs')
      .select('slug')
      .eq('chapter_id', made.id);
    expect(data).toHaveLength(1);
    expect(data?.[0].slug).not.toMatch(/-\d+$/);
  });

  it.each([
    ['picked from the directory', listed],
    ['described by hand', () => Promise.resolve(byHand())],
  ])(
    'answers the same chapter when the first answer never arrived, %s',
    async (_how, input) => {
      const userId = await founder();
      const dto = await input();
      const first = await onboarding.onboard(userId, dto);
      const second = await onboarding.onboard(userId, dto);

      expect(first.already_started).toBe(false);
      expect(second).toMatchObject({ id: first.id, already_started: true });
      expect(await chaptersOf(userId)).toEqual([first.id]);
    },
  );

  it('takes what the founder changed between the two tries', async () => {
    const userId = await founder();
    const dto = await listed();
    const { id } = await onboarding.onboard(userId, {
      ...dto,
      branding: { ...dto.branding, colors: { accent: '#C9A56F' } },
    });
    const again = await onboarding.onboard(userId, {
      ...dto,
      org_archetype: 'npc',
      branding: { ...dto.branding, colors: { accent: '#1F5FAF' } },
    });
    expect(again).toMatchObject({
      id,
      already_started: true,
      org_archetype: 'npc',
      accent_color: '#1F5FAF',
    });
    // The member view: what billing and the legal stamp hold stays out (#930).
    expect(again).not.toHaveProperty('stripe_customer_id');
    expect(again).not.toHaveProperty('legal_accepted_by');
  });

  it('answers the chapter when only the answer to the last write was lost', async () => {
    const userId = await founder();
    const dto = await listed();
    const { memberRepo } = repos();
    const create = memberRepo.create.bind(memberRepo);
    jest.spyOn(memberRepo, 'create').mockImplementationOnce(async (data) => {
      await create(data);
      throw new Error('fetch failed');
    });
    const made = await onboarding.onboard(userId, dto);
    expect(made.already_started).toBe(false);
    expect(await chaptersOf(userId)).toEqual([made.id]);
  });

  it('has its fields before anyone is in it, and is greeted by the next try', async () => {
    const userId = await founder();
    const dto = await listed();
    const { id } = await onboarding.onboard(userId, dto);
    const fields = await countOf('chapter_custom_fields', id);
    expect(fields).toBeGreaterThan(0);

    // As if the server had stopped just after the founder moved in.
    await deleteMessages(id);
    await supabase
      .from('chapter_activation_milestones')
      .delete()
      .eq('chapter_id', id);
    // The next try lands on a server that never recorded it.
    const activation = moduleRef.get(ActivationService, { strict: false });
    (activation as unknown as { recorded: Set<string> }).recorded.clear();
    const again = await onboarding.onboard(userId, dto);
    expect(again).toMatchObject({ id, already_started: false });
    expect(await countOf('chapter_custom_fields', id)).toBe(fields);
    expect(await countOf('chapter_activation_milestones', id)).toBe(1);
  });

  it('leaves their own chapter open to a founder who is alone in it', async () => {
    const userId = await founder();
    const dto = await listed();
    const { id } = await onboarding.onboard(userId, dto);
    expect(await markedOnFrapp(dto, userId)).toBe(false);
    expect(await markedOnFrapp(dto)).toBe(true);

    const joined = await founder();
    await seedRows(supabase, 'members', [
      { user_id: joined, chapter_id: id, role_ids: [] },
    ]);
    expect(await markedOnFrapp(dto, userId)).toBe(true);
  });

  // Each sign that somebody was in it, on its own (`chapterWasUsed`).
  it("refuses someone else's, with people in it and however little is left of it", async () => {
    const dto = await listed();
    const { id } = await onboarding.onboard(await founder(), dto);
    const refused = async () => {
      expect(await markedOnFrapp(dto)).toBe(true);
      await expect(
        onboarding.onboard(await founder(), dto),
      ).rejects.toMatchObject(refusal);
      const { data } = await supabase
        .from('chapters')
        .select('id')
        .eq('id', id);
      expect(data).toEqual([{ id }]);
    };
    await refused();
    await backdate(id);
    await refused();

    // Members only.
    await deleteMessages(id);
    await supabase
      .from('chapter_activation_milestones')
      .delete()
      .eq('chapter_id', id);
    await refused();

    // Nobody, and no message: only the mark that its founder got in.
    await seedRows(supabase, 'chapter_activation_milestones', [
      { chapter_id: id, milestone: 'activation-onboarding-submitted' },
    ]);
    await everyoneLeaves(id);
    await refused();
  });

  it('clears a setup that stopped partway, and does not call it on Frapp', async () => {
    const dto = await listed();
    const first = await founder();
    const stopped = await stoppedPartway(first, dto);
    expect(await markedOnFrapp(dto)).toBe(false);

    const second = await founder();
    const made = await onboarding.onboard(second, dto);
    expect(made.id).not.toBe(stopped);
    expect(await chaptersOf(first)).toEqual([]);
    expect(await chaptersOf(second)).toEqual([made.id]);
    const { data } = await supabase
      .from('roles')
      .select('id')
      .eq('chapter_id', stopped);
    expect(data).toEqual([]);
    expect(await markedOnFrapp(dto)).toBe(true);
  });
});
