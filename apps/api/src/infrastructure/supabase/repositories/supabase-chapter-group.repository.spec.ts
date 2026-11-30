import { SupabaseChapterGroupRepository } from './supabase-chapter-group.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `chapter_groups` and `chapter_group_memberships` (#4076).
 * Both chapters have an "Alpha" pledge class group with the same member, so
 * only a chapter filter tells them apart.
 */

const GROUP_A = '0a000000-0000-4000-8000-000000000090';
const GROUP_B = '0b000000-0000-4000-8000-000000000090';
const USER = '0c000000-0000-4000-8000-000000000091';

const group = (id: string) => ({
  id,
  kind: 'pledge_class',
  name: 'Alpha',
  color: null,
  mentionable: true,
  pledge_class_id: null,
  class_year: null,
  major_key: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

const seed = () => ({
  chapter_groups: [inA(group(GROUP_A)), inB(group(GROUP_B))],
  // The view's twins share every column but the chapter, so only the
  // chapter filter keeps the other chapter's row out.
  chapter_group_memberships: [
    // `id` is the harness's row key; the view has none.
    inA({
      id: 'membership-a',
      group_id: GROUP_B,
      user_id: USER,
      kind: 'pledge_class',
    }),
    inB({
      id: 'membership-b',
      group_id: GROUP_B,
      user_id: USER,
      kind: 'pledge_class',
    }),
  ],
  // Twin lists naming the group: one channel's who-can-see, one category's
  // who-can-post.
  chat_channels: [
    inA({
      id: 'chan-a',
      who_can_see: [`group:${GROUP_B}`],
      who_can_post: null,
    }),
    inB({
      id: 'chan-b',
      who_can_see: [`group:${GROUP_B}`],
      who_can_post: null,
    }),
  ],
  chat_channel_categories: [
    inA({ id: 'cat-a', who_can_see: null, who_can_post: [`group:${GROUP_B}`] }),
    inB({ id: 'cat-b', who_can_see: null, who_can_post: [`group:${GROUP_B}`] }),
  ],
});

describe('SupabaseChapterGroupRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseChapterGroupRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseChapterGroupRepository(harness.client);
  });

  it("findByChapter returns only the caller chapter's groups", async () => {
    const groups = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapter(CHAPTER_B),
    );

    expect(groups.map((g) => g.id)).toEqual([GROUP_B]);
  });

  it("findById misses another chapter's group", async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findById(GROUP_A, CHAPTER_B),
    );

    expect(found).toBeNull();
  });

  it("update misses another chapter's group and changes the caller's (#6317)", async () => {
    const missed = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.update(GROUP_A, CHAPTER_B, { mentionable: false }),
    );
    expect(missed).toBeNull();

    const saved = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.update(GROUP_B, CHAPTER_B, { mentionable: false }),
    );
    expect(saved).toMatchObject({ id: GROUP_B, mentionable: false });
  });

  it("findMemberships returns only the caller chapter's rows", async () => {
    const rows = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findMemberships(CHAPTER_B),
    );

    expect(rows.map((r) => r.chapter_id)).toEqual([CHAPTER_B]);
  });

  it("findMemberIds returns only the caller chapter's rows", async () => {
    const ids = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findMemberIds(CHAPTER_B, GROUP_B),
    );

    expect(ids).toEqual([USER]);
  });

  it("isNamedOnChannelList reads only the caller chapter's lists", async () => {
    const named = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.isNamedOnChannelList(CHAPTER_B, GROUP_B),
    );
    const other = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.isNamedOnChannelList(CHAPTER_B, GROUP_A),
    );

    expect([named, other]).toEqual([true, false]);
  });

  it('findGroupIdsForUser leaves out a class year, a major (#5778) and a manual group (#6290), which open no channel', async () => {
    harness = createTenantHarness({
      tables: {
        ...seed(),
        chapter_group_memberships: [
          ...seed().chapter_group_memberships,
          ...(['class_year', 'major', 'manual'] as const).flatMap((kind) =>
            [inA, inB].map((inChapter, i) =>
              inChapter({
                id: `membership-${kind}-${i}`,
                group_id: `group-${kind}`,
                user_id: USER,
                kind,
              }),
            ),
          ),
        ],
      },
    });
    repo = new SupabaseChapterGroupRepository(harness.client);

    const ids = await repo.findGroupIdsForUser(CHAPTER_B, USER);
    expect(ids).toEqual([GROUP_B]);
  });

  it("findGroupIdsForUser returns only the caller chapter's groups", async () => {
    const ids = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findGroupIdsForUser(CHAPTER_B, USER),
    );

    expect(ids).toEqual([GROUP_B]);
  });

  // Manual groups are gone (#6290): one an older API made after the
  // migration ran is never served, resolved or counted.
  it('leaves a manual group out of every read', async () => {
    const MANUAL = '0b000000-0000-4000-8000-000000000099';
    const manual = { kind: 'manual', name: 'Third floor' } as const;
    harness = createTenantHarness({
      tables: {
        ...seed(),
        chapter_groups: [
          ...seed().chapter_groups,
          inA({ ...group('0a000000-0000-4000-8000-000000000099'), ...manual }),
          inB({ ...group(MANUAL), ...manual }),
        ],
        chapter_group_memberships: [
          ...seed().chapter_group_memberships,
          ...[inA, inB].map((inChapter, i) =>
            inChapter({
              id: `membership-manual-${i}`,
              group_id: MANUAL,
              user_id: USER,
              kind: 'manual',
            }),
          ),
        ],
      },
    });
    repo = new SupabaseChapterGroupRepository(harness.client);

    expect((await repo.findByChapter(CHAPTER_B)).map((g) => g.id)).toEqual([
      GROUP_B,
    ]);
    expect(await repo.findById(MANUAL, CHAPTER_B)).toBeNull();
    expect(
      await repo.update(MANUAL, CHAPTER_B, { mentionable: false }),
    ).toBeNull();
    expect(
      (await repo.findMemberships(CHAPTER_B)).map((r) => r.group_id),
    ).toEqual([GROUP_B]);
    expect(await repo.findMemberIds(CHAPTER_B, MANUAL)).toEqual([]);
    expect(await repo.findGroupIdsForUser(CHAPTER_B, USER)).toEqual([GROUP_B]);
  });
});
