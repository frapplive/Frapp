import { roleFixture } from '#test/helpers/entity-fixtures';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';
import type {
  ChapterGroup,
  ChapterGroupMembership,
} from '#domain/entities/chapter-group.entity';
import type { ISharedConversationRepository } from '#domain/repositories/shared-conversation.repository.interface';
import { createChapterGroupRepoMock } from '#test/helpers/chapter-group-repo.mock';
import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import type { Role } from '#domain/entities/role.entity';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import {
  readOnceShared,
  runWithSharedReads,
} from '../../infrastructure/supabase/request-reads';
import {
  ChatMentionService,
  canPingAnyRole,
  mentionRoleViews,
  standingMentionId,
  toMentionRoleEntry,
} from './chat-mention.service';
import { resolveMentions } from '@repo/validation';
import { RbacService } from './rbac.service';
import type { ChapterPresenceReader } from './chapter-presence-reader.service';
import {
  ChannelAccessService,
  type ChannelAccessFields,
} from './channel-access.service';
import { NotAllowedError } from '#domain/errors/domain-error';

/** The channel a message is sent in; who reads it is `readersStub`'s answer. */
const CHANNEL: ChannelAccessFields = {
  id: 'chan-1',
  type: 'PUBLIC',
  member_ids: null,
  who_can_see: null,
  who_can_post: null,
  archived_at: null,
  is_audit_log: false,
};

/**
 * Who can read {@link CHANNEL} (#6783): every member unless `readers` names
 * some, or a failed read when it is `'fails'`.
 */
function readersStub(readers: readonly string[] | 'fails' | null = null) {
  const readersOf = jest.fn(
    async (_chapterId: string, channels: readonly ChannelAccessFields[]) => {
      if (readers === 'fails') throw new Error('rbac down');
      const set = readers
        ? new Set(readers)
        : ({ has: () => true } as unknown as Set<string>);
      return new Map(channels.map((channel) => [channel.id, set]));
    },
  );
  const assertChannelAccess = jest.fn(async () => CHANNEL);
  return {
    readersOf,
    assertChannelAccess,
  } as unknown as ChannelAccessService & {
    readersOf: typeof readersOf;
    assertChannelAccess: typeof assertChannelAccess;
  };
}

/** A presence reader that answers `online` (or `null`, a failed read). */
function presenceOf(online: string[] | null = []) {
  const onlineUserIds = jest
    .fn()
    .mockResolvedValue(online === null ? null : new Set(online));
  return {
    reader: { onlineUserIds } as unknown as ChapterPresenceReader,
    onlineUserIds,
  };
}

function role(id: string, name: string, extra: Partial<Role> = {}): Role {
  return roleFixture({ id, name, display_order: 1, ...extra });
}

const members = [
  { user_id: 'u1', display_name: 'Ann', role_ids: ['member', 'officers'] },
  { user_id: 'u2', display_name: 'Ben', role_ids: ['member'] },
  { user_id: 'u3', display_name: 'Cal', role_ids: ['member', 'brothers'] },
  { user_id: 'u4', display_name: 'Dee', role_ids: ['brothers', 'alumni'] },
];

const roles = [
  role('member', 'Everyone', {
    system_key: 'EVERYONE',
    display_order: 5,
    mentionable: false,
  }),
  role('officers', 'Officers', { display_order: 1, color: 'blue' }),
  role('brothers', 'Brothers', { display_order: 3 }),
  role('empty', 'Rush Chair', { display_order: 2 }),
];

/** No tiers and no groups (#4076): the role-only tests read the chapter as before. */
function noSets(): [IRoleTierRepository, IChapterGroupRepository] {
  return [
    {
      findByChapter: jest.fn().mockResolvedValue([]),
    } as unknown as IRoleTierRepository,
    createChapterGroupRepoMock(),
  ];
}

/** For the tests in a chapter's own channel, which never read who else is in it. */
function noSharedChannels(): ISharedConversationRepository {
  return {} as ISharedConversationRepository;
}

function userRepoFrom(
  identities: readonly { user_id: string; display_name: string }[] = members,
): IUserRepository {
  return {
    findDisplayIdentitiesByIds: jest.fn(async (ids: string[]) =>
      identities
        .filter((m) => ids.includes(m.user_id))
        .map((m) => ({
          id: m.user_id,
          display_name: m.display_name,
          avatar_url: null,
        })),
    ),
  } as unknown as IUserRepository;
}

describe('mentionRoleViews', () => {
  it('lists roles in role order with their holders', () => {
    const views = mentionRoleViews(roles, members);
    expect(views.map((view) => view.name)).toEqual([
      'Officers',
      'Rush Chair',
      'Brothers',
      'everyone',
      'here',
    ]);
    expect(views[0].member_ids).toEqual(['u1']);
  });

  it('names the Everyone role @everyone and reaches every member with it (#4191)', () => {
    const everyone = mentionRoleViews(roles, members).find(
      (view) => view.role_id === 'member',
    );
    // Dee holds Brothers and Alumni, not the Everyone role, and is still in.
    expect(everyone).toMatchObject({
      name: 'everyone',
      member_ids: ['u1', 'u2', 'u3', 'u4'],
      open_to_all: false,
    });
  });

  it('carries the switch of each role, on unless an officer turned it off', () => {
    const open = Object.fromEntries(
      mentionRoleViews(roles, members).map((view) => [
        view.name,
        view.open_to_all,
      ]),
    );
    expect(open).toEqual({
      Officers: true,
      'Rush Chair': true,
      Brothers: true,
      everyone: false,
      here: false,
    });
  });

  it("paints each row with its hue, names a role's tier and counts its holders (#6744)", () => {
    const tiered = roles.map((r) =>
      r.id === 'brothers' ? { ...r, tier_id: 't1' } : r,
    );
    const views = mentionRoleViews(tiered, members, {
      tiers: [
        {
          id: 't1',
          chapter_id: 'ch-1',
          name: 'Actives',
          position: 1,
          permissions: [],
          mentionable: true,
          created_at: '2026-11-06T00:00:00Z',
        } as never,
      ],
    });
    const entry = (name: string) =>
      toMentionRoleEntry(views.find((view) => view.name === name)!);
    // Officers stores no paintable colour ('blue'). Hues follow the Roles
    // list's order: Brothers' tier first, then the roles outside the tiers.
    expect(entry('Brothers')).toMatchObject({
      hue: '#F2994A',
      tier: 'Actives',
      member_count: 2,
    });
    expect(entry('Officers')).toMatchObject({
      hue: '#5CC8F0',
      tier: null,
      member_count: 1,
    });
    expect(entry('Rush Chair').hue).toBe('#B392F0');
    expect(entry('Actives').tier).toBeNull();
    expect(entry('Actives').hue).toMatch(/^#/);
    expect(entry('everyone')).toMatchObject({ hue: null, member_count: 4 });
  });

  it("keeps a role's hue whatever colours the chapter's groups store (#6744)", () => {
    const plain = mentionRoleViews(roles, members);
    const withGroup = mentionRoleViews(roles, members, {
      groups: [
        {
          id: 'g1',
          chapter_id: 'ch-1',
          name: 'Alpha',
          kind: 'pledge_class',
          color: '#F2994A',
          mentionable: true,
        } as never,
      ],
      memberships: [
        {
          chapter_id: 'ch-1',
          group_id: 'g1',
          user_id: 'u3',
          kind: 'pledge_class',
        } as never,
      ],
    });
    const hueOf = (views: typeof plain, name: string) =>
      views.find((view) => view.name === name)?.hue;
    for (const name of ['Officers', 'Rush Chair', 'Brothers']) {
      expect(hueOf(withGroup, name)).toBe(hueOf(plain, name));
    }
  });

  it('adds an empty @here on the Everyone switch', () => {
    expect(mentionRoleViews(roles, members).at(-1)).toMatchObject({
      name: 'here',
      member_ids: [],
      open_to_all: false,
    });
    const opened = roles.map((r) =>
      r.id === 'member' ? { ...r, mentionable: true } : r,
    );
    expect(mentionRoleViews(opened, members).at(-1)?.open_to_all).toBe(true);
  });

  it('leaves out a role named Here, which @here now means', () => {
    const named = [...roles, role('h', 'Here', { display_order: 4 })];
    const views = mentionRoleViews(named, members);
    expect(views.filter((view) => view.name.toLowerCase() === 'here')).toEqual([
      expect.objectContaining({ name: 'here', role_id: 'member' }),
    ]);
  });

  it('keeps @here for officers only in a chapter with no Everyone role', () => {
    const legacy = roles.filter((r) => r.id !== 'member');
    expect(mentionRoleViews(legacy, members).at(-1)).toMatchObject({
      name: 'here',
      open_to_all: false,
    });
  });

  it('has no @here when no roles were read', () => {
    expect(mentionRoleViews([], members)).toEqual([]);
  });

  describe('tiers and groups (#4076)', () => {
    const tier = (id: string, name: string, position: number) => ({
      id,
      chapter_id: 'ch-1',
      name,
      position,
      permissions: [],
      mentionable: true,
      created_at: '2026-11-06T00:00:00Z',
      updated_at: '2026-11-06T00:00:00Z',
    });
    const group = (
      id: string,
      name: string,
      kind: 'pledge_class' | 'class_year' | 'major' = 'pledge_class',
    ) => ({
      id,
      chapter_id: 'ch-1',
      kind,
      name,
      color: null,
      mentionable: true,
      pledge_class_id: kind === 'pledge_class' ? 'pc-1' : null,
      class_year: kind === 'class_year' ? 2027 : null,
      major_key: kind === 'major' ? name.toLowerCase() : null,
      created_at: '2026-11-06T00:00:00Z',
      updated_at: '2026-11-06T00:00:00Z',
    });
    const tiered = roles.map((r) =>
      r.id === 'officers' || r.id === 'empty'
        ? { ...r, tier_id: 't-exec' }
        : r.id === 'brothers'
          ? { ...r, tier_id: 't-members' }
          : r,
    );

    it('leaves out a major named like a role, tier, other group or member, and keeps the rest (#5778)', () => {
      const majors = [
        group('m-officers', 'officers', 'major'),
        group('m-exec', 'Exec', 'major'),
        group('m-floor', 'Third floor', 'major'),
        group('m-ann', 'Ann', 'major'),
        group('m-music', 'Music', 'major'),
      ];
      const views = mentionRoleViews(tiered, members, {
        tiers: [tier('t-exec', 'Exec', 1)],
        groups: [group('g-floor', 'Third floor'), ...majors],
        memberships: [...majors, group('g-floor', 'Third floor')].map((g) => ({
          chapter_id: 'ch-1',
          group_id: g.id,
          user_id: 'u2',
          kind: g.kind,
        })),
      });
      expect(
        views.filter((view) => view.kind === 'group').map((v) => v.role_id),
      ).toEqual(['g-floor', 'm-music']);
    });

    it('names each group row by its kind, a class standing included, and the route keeps it (#6317)', () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-11-20T12:00:00Z'));
      try {
        const groups = [
          group('p', 'Alpha'),
          { ...group('y27', 'Class of 2027', 'class_year'), class_year: 2027 },
          group('m', 'Music', 'major'),
        ];
        const views = mentionRoleViews(roles, members, {
          groups,
          memberships: groups.map((g) => ({
            chapter_id: 'ch-1',
            group_id: g.id,
            user_id: 'u3',
            kind: g.kind,
          })),
        });
        const rows = views
          .filter((view) => view.kind === 'group')
          .map(toMentionRoleEntry);
        expect(rows.map((row) => [row.name, row.group_kind])).toEqual([
          ['Alpha', 'pledge_class'],
          ['Seniors', 'class_year'],
          ['Class of 2027', 'class_year'],
          ['Music', 'major'],
        ]);
        // A role's row carries none.
        expect(
          toMentionRoleEntry(views.find((view) => view.kind === 'role')!),
        ).not.toHaveProperty('group_kind');
      } finally {
        jest.useRealTimers();
      }
    });

    describe('class standings (#5786)', () => {
      const year = (id: string, classYear: number) => ({
        ...group(id, `Class of ${classYear}`, 'class_year'),
        class_year: classYear,
      });
      const joined = (groups: ReturnType<typeof group>[], userId = 'u3') => ({
        groups,
        memberships: groups.map((g) => ({
          chapter_id: 'ch-1',
          group_id: g.id,
          user_id: userId,
          kind: g.kind,
        })),
      });

      beforeEach(() => {
        jest.useFakeTimers().setSystemTime(new Date('2026-11-20T12:00:00Z'));
      });
      afterEach(() => {
        jest.useRealTimers();
      });

      it('names each class year by its standing too, standing first, alumni years by year only', () => {
        const views = mentionRoleViews(
          roles,
          members,
          joined([
            year('y27', 2027),
            year('y29', 2029),
            year('y25', 2025),
            group('m-seniors', 'Seniors', 'major'),
          ]),
        );
        expect(
          views
            .filter((view) => view.kind === 'group')
            .map((view) => [view.name, view.role_id, view.member_ids]),
        ).toEqual([
          ['Class of 2025', 'y25', ['u3']],
          ['Seniors', standingMentionId('y27', 'Seniors'), ['u3']],
          ['Class of 2027', 'y27', ['u3']],
          ['Sophomores', standingMentionId('y29', 'Sophomores'), ['u3']],
          ['Class of 2029', 'y29', ['u3']],
        ]);
      });

      it('moves the standing up at the June 1 rollover', () => {
        jest.setSystemTime(new Date('2027-06-01T00:00:00Z'));
        const views = mentionRoleViews(
          roles,
          members,
          joined([year('y28', 2028), year('y27', 2027)]),
        );
        expect(
          views.filter((view) => view.kind === 'group').map((v) => v.name),
        ).toEqual(['Class of 2027', 'Seniors', 'Class of 2028']);
      });

      it("gives the standing's name way to a role the chapter made for the class", () => {
        const withRole = [
          ...roles,
          role('r-soph', 'Sophomores', { display_order: 5 }),
        ];
        const views = mentionRoleViews(
          withRole,
          members,
          joined([year('y29', 2029)]),
        );
        expect(
          views
            .filter((view) => view.name === 'Sophomores')
            .map((view) => view.kind),
        ).toEqual(['role']);
      });

      it('gives the standing its own UUID, the same on every read', () => {
        const id = standingMentionId(
          '11111111-1111-4111-8111-111111111111',
          'Seniors',
        );
        expect(id).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        );
        expect(
          standingMentionId('11111111-1111-4111-8111-111111111111', 'Seniors'),
        ).toBe(id);
        expect(
          standingMentionId('11111111-1111-4111-8111-111111111111', 'Juniors'),
        ).not.toBe(id);
      });

      it("follows its class year's ping switch", () => {
        const off = { ...year('y27', 2027), mentionable: false };
        const views = mentionRoleViews(roles, members, joined([off]));
        expect(
          views
            .filter((view) => view.kind === 'group')
            .map((view) => [view.name, view.open_to_all]),
        ).toEqual([
          ['Seniors', false],
          ['Class of 2027', false],
        ]);
        // A member who can't ping any role reaches nobody with it.
        const member = views.map((view) => ({
          ...view,
          mentionable: view.open_to_all,
        }));
        expect(resolveMentions('hey @Seniors', members, member)).toEqual([]);
      });

      it('offers no standing or major when the roles could not be read', () => {
        const views = mentionRoleViews(
          [],
          members,
          joined([year('y27', 2027), group('m-music', 'Music', 'major')]),
        );
        expect(views.map((view) => view.name)).toEqual(['Class of 2027']);
      });

      it('makes @Seniors reach the class graduating this academic year', () => {
        const views = mentionRoleViews(
          roles,
          members,
          joined([year('y27', 2027)]),
        ).map((view) => ({ ...view, mentionable: view.open_to_all }));
        expect(resolveMentions('hey @Seniors', members, views)).toEqual(['u3']);
      });
    });

    it('reaches every holder of any role in a tier, once each', () => {
      const views = mentionRoleViews(tiered, members, {
        tiers: [tier('t-members', 'Members', 3), tier('t-exec', 'Exec', 1)],
      });
      const tiers = views.filter((view) => view.kind === 'tier');
      expect(tiers.map((view) => [view.name, view.member_ids])).toEqual([
        ['Exec', ['u1']],
        ['Members', ['u3', 'u4']],
      ]);
    });

    it("carries a tier's own switch", () => {
      const views = mentionRoleViews(tiered, members, {
        tiers: [{ ...tier('t-exec', 'Exec', 1), mentionable: false }],
      });
      expect(views.find((view) => view.kind === 'tier')?.open_to_all).toBe(
        false,
      );
    });

    it("makes a tier holding the Everyone role follow @everyone's switch (#4191)", () => {
      const withEveryone = tiered.map((r) =>
        r.id === 'member' ? { ...r, tier_id: 't-members' } : r,
      );
      const members_ = (everyoneOn: boolean) =>
        mentionRoleViews(
          withEveryone.map((r) =>
            r.id === 'member' ? { ...r, mentionable: everyoneOn } : r,
          ),
          members,
          { tiers: [tier('t-members', 'Members', 3)] },
        ).find((view) => view.kind === 'tier');

      // Switched off: @Members is officers-only, as @everyone is.
      expect(members_(false)).toMatchObject({
        open_to_all: false,
        member_ids: ['u1', 'u2', 'u3', 'u4'],
      });
      // A chapter that opened @everyone opens it too.
      expect(members_(true)?.open_to_all).toBe(true);
    });

    it('makes a tier holding the Actives role follow its switch (#5802)', () => {
      const members_ = (activesOn: boolean) =>
        mentionRoleViews(
          tiered.map((r) =>
            r.id === 'brothers'
              ? { ...r, system_key: 'MEMBER', mentionable: activesOn }
              : r,
          ),
          members,
          { tiers: [tier('t-members', 'Members', 3)] },
        ).find((view) => view.kind === 'tier');

      // The old Everyone row: @Members is officers-only while it is off.
      expect(members_(false)?.open_to_all).toBe(false);
      expect(members_(true)?.open_to_all).toBe(true);
    });

    it('reaches the members of a group now, before @here', () => {
      const views = mentionRoleViews(roles, members, {
        groups: [group('g-floor', 'Third floor')],
        memberships: [
          {
            chapter_id: 'ch-1',
            group_id: 'g-floor',
            user_id: 'u2',
            kind: 'pledge_class',
          },
          {
            chapter_id: 'ch-1',
            group_id: 'g-floor',
            user_id: 'u4',
            kind: 'pledge_class',
          },
        ],
      });
      expect(views.find((view) => view.kind === 'group')).toMatchObject({
        role_id: 'g-floor',
        name: 'Third floor',
        member_ids: ['u2', 'u4'],
        open_to_all: true,
      });
      expect(views.at(-1)?.name).toBe('here');
    });

    it('leaves out a group nobody is in', () => {
      const views = mentionRoleViews(roles, members, {
        groups: [
          group('g-new', 'Class of 2030', 'class_year'),
          group('g-class', 'Alpha', 'pledge_class'),
        ],
        memberships: [
          {
            chapter_id: 'ch-1',
            group_id: 'g-class',
            user_id: 'u2',
            kind: 'pledge_class',
          },
        ],
      });
      expect(
        views.filter((view) => view.kind === 'group').map((v) => v.name),
      ).toEqual(['Alpha']);
    });

    it('leaves out a tier or group whose name reads as @everyone or @here', () => {
      const views = mentionRoleViews(tiered, members, {
        tiers: [tier('t-exec', 'Everyone', 1)],
        groups: [group('g-here', 'here')],
        memberships: [
          {
            chapter_id: 'ch-1',
            group_id: 'g-here',
            user_id: 'u1',
            kind: 'pledge_class',
          },
        ],
      });
      expect(views.filter((view) => view.kind !== 'role')).toEqual([]);
    });
  });

  it('reads a role with no stored switch as on', () => {
    const legacy = { ...roles[1], mentionable: undefined } as unknown as Role;
    expect(mentionRoleViews([legacy], members)[0].open_to_all).toBe(true);
  });
});

describe('canPingAnyRole', () => {
  it('admits channels:manage, roles:manage and the wildcard only', () => {
    expect(canPingAnyRole(['channels:manage'])).toBe(true);
    expect(canPingAnyRole(['roles:manage'])).toBe(true);
    expect(canPingAnyRole(['*'])).toBe(true);
    expect(canPingAnyRole(['members:view', 'polls:view_all'])).toBe(false);
  });
});

describe('ChatMentionService.listMentionRoles', () => {
  function service(permissions: string[], channelAccess = readersStub()) {
    const memberRepo = {
      findChapterMemberIdentities: jest.fn().mockResolvedValue(members),
    } as unknown as IMemberRepository;
    const rbac = {
      findByChapter: jest.fn().mockResolvedValue(roles),
      getEffectivePermissions: jest.fn().mockResolvedValue(permissions),
    } as unknown as RbacService;
    return new ChatMentionService(
      memberRepo,
      userRepoFrom(members),
      rbac,
      presenceOf().reader,
      ...noSets(),
      channelAccess,
      noSharedChannels(),
    );
  }

  /** Each row's name and how many it would notify, as the picker counts. */
  async function counts(
    list: Promise<ReturnType<typeof toMentionRoleEntry>[]>,
  ) {
    return (await list).map(({ name, member_count }) => [name, member_count]);
  }

  describe('in a channel (#6765)', () => {
    it('counts only the holders who can read it', async () => {
      // A private channel Ann (u1, the only officer) isn't in.
      const access = readersStub(['u2', 'u3']);
      const list = service(['members:view'], access)
        .listMentionRoles('ch-1', 'u2', 'chan-1')
        .then((views) => views.map(toMentionRoleEntry));
      expect(await counts(list)).toEqual([
        // Officers reach nobody here, so the row is left out.
        ['Brothers', 1],
        // Ben (the caller) and Cal.
        ['everyone', 2],
      ]);
      expect(access.assertChannelAccess).toHaveBeenCalledWith(
        'chan-1',
        'ch-1',
        'u2',
        'read',
      );
    });

    it('counts as chapter-wide in a channel everyone reads, the caller included', async () => {
      const list = service(['members:view'])
        .listMentionRoles('ch-1', 'u3', 'chan-1')
        .then((views) => views.map(toMentionRoleEntry));
      const chapterWide = service(['members:view'])
        .listMentionRoles('ch-1', 'u3')
        .then((views) => views.map(toMentionRoleEntry));
      expect(await counts(list)).toEqual([
        ['Officers', 1],
        ['Brothers', 2],
        ['everyone', 4],
      ]);
      expect(await counts(list)).toEqual(await counts(chapterWide));
    });

    it('keeps @everyone, which @here follows, in a channel only the caller reads', async () => {
      const list = service(['members:view'], readersStub(['u2']))
        .listMentionRoles('ch-1', 'u2', 'chan-1')
        .then((views) => views.map(toMentionRoleEntry));
      expect(await counts(list)).toEqual([['everyone', 1]]);
    });

    it("refuses a channel the caller can't read", async () => {
      const access = readersStub();
      access.assertChannelAccess.mockRejectedValue(new Error('Forbidden'));
      await expect(
        service(['members:view'], access).listMentionRoles('ch-1', 'u2', 'x'),
      ).rejects.toThrow('Forbidden');
      expect(access.readersOf).not.toHaveBeenCalled();
    });

    it('is chapter-wide without one', async () => {
      const access = readersStub(['u2']);
      const list = service(['members:view'], access)
        .listMentionRoles('ch-1', 'u2')
        .then((views) => views.map(toMentionRoleEntry));
      expect(await counts(list)).toEqual([
        ['Officers', 1],
        ['Brothers', 2],
        ['everyone', 4],
      ]);
      expect(access.readersOf).not.toHaveBeenCalled();
    });
  });

  it('leaves out a role nobody holds, and gates one switched off', async () => {
    const list = await service(['members:view']).listMentionRoles('ch-1', 'u2');
    expect(list.map(({ name, mentionable }) => [name, mentionable])).toEqual([
      ['Officers', true],
      ['Brothers', true],
      ['everyone', false],
    ]);
  });

  it('lets an officer ping every role', async () => {
    const list = await service(['channels:manage']).listMentionRoles(
      'ch-1',
      'u1',
    );
    expect(list.every((view) => view.mentionable)).toBe(true);
  });

  it('keeps the single joined query by default and reuses the shared roster only when useSharedRoster is set', async () => {
    const rawFindByChapter = jest.fn().mockResolvedValue(
      members.map((m, i) => ({
        id: `m-${i + 1}`,
        chapter_id: 'ch-1',
        user_id: m.user_id,
        role_ids: m.role_ids,
      })),
    );
    const memberRepo = {
      findByChapter: jest.fn((chapterId: string) =>
        readOnceShared(`members:chapter:${chapterId}`, () =>
          rawFindByChapter(chapterId),
        ),
      ),
      findChapterMemberIdentities: jest.fn().mockResolvedValue(members),
    } as unknown as IMemberRepository;
    const rawFindDisplay = jest.fn(async (ids: string[]) =>
      members
        .filter((m) => ids.includes(m.user_id))
        .map((m) => ({
          id: m.user_id,
          display_name: m.display_name,
          avatar_url: null,
        })),
    );
    const userRepo = {
      findDisplayIdentitiesByIds: jest.fn((ids: string[]) =>
        readOnceShared(
          `users:display:${[...new Set(ids)].sort().join(',')}`,
          () => rawFindDisplay(ids),
        ),
      ),
    } as unknown as IUserRepository;
    const rbac = {
      findByChapter: jest.fn().mockResolvedValue(roles),
      getEffectivePermissions: jest.fn().mockResolvedValue(['members:view']),
    } as unknown as RbacService;
    const channelAccess = {
      assertChannelAccess: jest.fn().mockResolvedValue(CHANNEL),
      readersOf: jest.fn(async (chapterId: string) => {
        // Mirrors ChannelAccessService.readersOf -> RbacService.getChapterMemberAccess
        await memberRepo.findByChapter(chapterId);
        return new Map([[CHANNEL.id, new Set(['u1', 'u2', 'u3', 'u4'])]]);
      }),
    } as unknown as ChannelAccessService;
    const mentions = new ChatMentionService(
      memberRepo,
      userRepo,
      rbac,
      presenceOf().reader,
      ...noSets(),
      channelAccess,
      noSharedChannels(),
    );

    // 1. Standalone without channel_id: single joined query (1 trip), no roster/users split.
    await mentions.listMentionRoles('ch-1', 'u2');
    expect(memberRepo.findChapterMemberIdentities).toHaveBeenCalledTimes(1);
    expect(rawFindByChapter).not.toHaveBeenCalled();
    expect(rawFindDisplay).not.toHaveBeenCalled();

    jest.clearAllMocks();

    // 2. Standalone with channel_id: keeps findChapterMemberIdentities in parallel
    // with readersOf so there is no extra sequential members -> users wait.
    await mentions.listMentionRoles('ch-1', 'u2', CHANNEL.id);
    expect(memberRepo.findChapterMemberIdentities).toHaveBeenCalledTimes(1);
    expect(rawFindByChapter).toHaveBeenCalledTimes(1); // from readersOf only
    expect(rawFindDisplay).not.toHaveBeenCalled();

    jest.clearAllMocks();

    // 3. Inside runWithSharedReads WITHOUT useSharedRoster (e.g. partial bootstrap
    // without member_roster): still takes the single joined query.
    await runWithSharedReads(() => mentions.listMentionRoles('ch-1', 'u2'));
    expect(memberRepo.findChapterMemberIdentities).toHaveBeenCalledTimes(1);
    expect(rawFindByChapter).not.toHaveBeenCalled();
    expect(rawFindDisplay).not.toHaveBeenCalled();

    jest.clearAllMocks();

    // 4. Inside runWithSharedReads WITH useSharedRoster: true (e.g. ChatChannelOpenService):
    // reuses the shared roster and display-identity reads, skipping findChapterMemberIdentities.
    await runWithSharedReads(async () => {
      const roster = await memberRepo.findByChapter('ch-1');
      await userRepo.findDisplayIdentitiesByIds(roster.map((m) => m.user_id));
      await mentions.listMentionRoles('ch-1', 'u2', CHANNEL.id, {
        useSharedRoster: true,
      });
    });
    expect(rawFindByChapter).toHaveBeenCalledTimes(1);
    expect(rawFindDisplay).toHaveBeenCalledTimes(1);
    expect(memberRepo.findChapterMemberIdentities).not.toHaveBeenCalled();

    jest.clearAllMocks();

    // 5. Inside runWithSharedReads WITH useSharedRoster: true when a sibling fan-out
    // branch awaits before starting its own roster read (no promise-scheduling dependency):
    // still shares the single roster and display-identity reads.
    await runWithSharedReads(async () => {
      await Promise.all([
        mentions.listMentionRoles('ch-1', 'u2', undefined, {
          useSharedRoster: true,
        }),
        (async () => {
          await Promise.resolve();
          await Promise.resolve();
          const roster = await memberRepo.findByChapter('ch-1');
          await userRepo.findDisplayIdentitiesByIds(
            roster.map((m) => m.user_id),
          );
        })(),
      ]);
    });
    expect(rawFindByChapter).toHaveBeenCalledTimes(1);
    expect(rawFindDisplay).toHaveBeenCalledTimes(1);
    expect(memberRepo.findChapterMemberIdentities).not.toHaveBeenCalled();
  });

  it('preserves namesAutomaticGroupsGiveWayTo collisions on member display_name and drops orphaned members on the shared-roster path', async () => {
    const rawRoster = [
      {
        id: 'm-1',
        chapter_id: 'ch-1',
        user_id: 'u1',
        role_ids: ['member', 'officers', 42],
      },
      // Orphaned member: no matching row in users.
      {
        id: 'm-2',
        chapter_id: 'ch-1',
        user_id: 'u-orphan',
        role_ids: ['member', 'officers'],
      },
      // Member whose display_name is null / non-string.
      {
        id: 'm-3',
        chapter_id: 'ch-1',
        user_id: 'u-noname',
        role_ids: ['member'],
      },
    ];
    const memberRepo = {
      findByChapter: jest.fn((chapterId: string) =>
        readOnceShared(`members:chapter:${chapterId}`, async () => rawRoster),
      ),
      findChapterMemberIdentities: jest.fn(),
    } as unknown as IMemberRepository;
    const userRepo = {
      findDisplayIdentitiesByIds: jest.fn().mockResolvedValue([
        { id: 'u1', display_name: 'Art Vandelay', avatar_url: null },
        { id: 'u-noname', display_name: null, avatar_url: null },
      ]),
    } as unknown as IUserRepository;
    const rbac = {
      findByChapter: jest.fn().mockResolvedValue(roles),
      getEffectivePermissions: jest.fn().mockResolvedValue(['members:view']),
    } as unknown as RbacService;
    const tierRepo = {
      findByChapter: jest.fn().mockResolvedValue([]),
    } as unknown as IRoleTierRepository;
    const groupRepo = createChapterGroupRepoMock();
    groupRepo.findByChapter.mockResolvedValue([
      {
        id: 'g-art',
        chapter_id: 'ch-1',
        kind: 'major',
        name: 'Art',
        color: null,
        mentionable: true,
        pledge_class_id: null,
        class_year: null,
        major_key: 'art',
        created_at: '2026-11-06T00:00:00Z',
        updated_at: '2026-11-06T00:00:00Z',
      },
      {
        id: 'g-cs',
        chapter_id: 'ch-1',
        kind: 'major',
        name: 'Computer Science',
        color: null,
        mentionable: true,
        pledge_class_id: null,
        class_year: null,
        major_key: 'computer_science',
        created_at: '2026-11-06T00:00:00Z',
        updated_at: '2026-11-06T00:00:00Z',
      },
    ]);
    groupRepo.findMemberships.mockResolvedValue([
      { group_id: 'g-art', user_id: 'u1', kind: 'major' },
      { group_id: 'g-cs', user_id: 'u1', kind: 'major' },
    ]);
    const mentions = new ChatMentionService(
      memberRepo,
      userRepo,
      rbac,
      presenceOf().reader,
      tierRepo,
      groupRepo,
      readersStub(),
      noSharedChannels(),
    );

    const list = await runWithSharedReads(async () =>
      (
        await mentions.listMentionRoles('ch-1', 'u1', undefined, {
          useSharedRoster: true,
        })
      ).map(toMentionRoleEntry),
    );
    expect(memberRepo.findChapterMemberIdentities).not.toHaveBeenCalled();
    // "Art" major gives way to member "Art Vandelay"; "Computer Science" stays.
    // Orphaned member and non-string display_name member are omitted from counts.
    expect(list.map(({ name, member_count }) => [name, member_count])).toEqual([
      ['Officers', 1],
      ['everyone', 1],
      ['Computer Science', 1],
    ]);
  });
});

describe('ChatMentionService.resolveForSend', () => {
  function service(
    chapterMembers: typeof members,
    chapterRoles: Role[],
    permissions: string[] = [],
    online: string[] | null = [],
    nicknames: Map<string, string> = new Map(),
  ) {
    const memberRepo = {
      findChapterMemberIdentities: jest.fn().mockResolvedValue(chapterMembers),
      findShownNicknames: jest.fn().mockResolvedValue(nicknames),
    } as unknown as IMemberRepository;
    const getEffectivePermissions = jest.fn().mockResolvedValue(permissions);
    const rbac = {
      findByChapter: jest.fn().mockResolvedValue(chapterRoles),
      getEffectivePermissions,
    } as unknown as RbacService;
    const presence = presenceOf(online);
    return {
      mentions: new ChatMentionService(
        memberRepo,
        userRepoFrom(chapterMembers),
        rbac,
        presence.reader,
        ...noSets(),
        readersStub(),
        noSharedChannels(),
      ),
      getEffectivePermissions,
      onlineUserIds: presence.onlineUserIds,
    };
  }

  describe('nicknames (#8231)', () => {
    it('reaches a member by their nickname, and still by their name', async () => {
      const { mentions } = service(
        members,
        roles,
        [],
        [],
        new Map([['u2', 'Benny']]),
      );
      const byNickname = await mentions.resolveForSend(
        'ch-1',
        'u1',
        'ride with @Benny',
        CHANNEL,
      );
      expect(byNickname.mentions).toEqual(['u2']);
      const byName = await mentions.resolveForSend(
        'ch-1',
        'u1',
        'hi @Ben',
        CHANNEL,
      );
      expect(byName.mentions).toEqual(['u2']);
    });

    it('reads a prefix both names share as that one member', async () => {
      const { mentions } = service(
        members,
        roles,
        [],
        [],
        new Map([['u2', 'Benjamin']]),
      );
      const result = await mentions.resolveForSend(
        'ch-1',
        'u1',
        '@Be',
        CHANNEL,
      );
      expect(result.mentions).toEqual(['u2']);
    });

    it('resolves by name alone when the nickname read fails', async () => {
      const { mentions } = service(members, roles);
      const repo = (
        mentions as unknown as { memberRepo: { findShownNicknames: jest.Mock } }
      ).memberRepo;
      repo.findShownNicknames.mockRejectedValue(new Error('db down'));
      const result = await mentions.resolveForSend(
        'ch-1',
        'u1',
        '@Ben',
        CHANNEL,
      );
      expect(result.mentions).toEqual(['u2']);
    });
  });

  describe('@tier and @group (#4076)', () => {
    function withSets(
      tiers: unknown[],
      groups: unknown[],
      memberships: unknown[],
      permissions: string[] = [],
    ) {
      const memberRepo = {
        findChapterMemberIdentities: jest.fn().mockResolvedValue(members),
      } as unknown as IMemberRepository;
      const rbac = {
        findByChapter: jest
          .fn()
          .mockResolvedValue(
            roles.map((r) =>
              r.id === 'brothers' ? { ...r, tier_id: 't-1' } : r,
            ),
          ),
        getEffectivePermissions: jest.fn().mockResolvedValue(permissions),
      } as unknown as RbacService;
      const tierRepo = {
        findByChapter: jest.fn().mockResolvedValue(tiers),
      } as unknown as IRoleTierRepository;
      const groupRepo = createChapterGroupRepoMock();
      groupRepo.findByChapter.mockResolvedValue(groups);
      groupRepo.findMemberships.mockResolvedValue(memberships);
      return new ChatMentionService(
        memberRepo,
        userRepoFrom(members),
        rbac,
        presenceOf().reader,
        tierRepo,
        groupRepo,
        readersStub(),
        noSharedChannels(),
      );
    }
    const tier = {
      id: 't-1',
      chapter_id: 'ch-1',
      name: 'Members',
      position: 3,
      permissions: [],
      mentionable: true,
      created_at: '2026-11-06T00:00:00Z',
      updated_at: '2026-11-06T00:00:00Z',
    };
    const floor = {
      id: 'g-1',
      chapter_id: 'ch-1',
      kind: 'pledge_class',
      name: 'Third floor',
      color: null,
      mentionable: true,
      pledge_class_id: null,
      class_year: null,
      major_key: null,
      created_at: '2026-11-06T00:00:00Z',
      updated_at: '2026-11-06T00:00:00Z',
    };

    it("saves a class standing's pick under its class year's group id (#7612)", async () => {
      jest.useFakeTimers({
        doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
      });
      jest.setSystemTime(new Date('2026-12-10T12:00:00Z'));
      try {
        const classOf = {
          ...floor,
          id: 'y27',
          kind: 'class_year',
          name: 'Class of 2027',
          class_year: 2027,
        };
        const rows = [
          {
            chapter_id: 'ch-1',
            group_id: 'y27',
            user_id: 'u3',
            kind: 'class_year',
          },
        ];
        await expect(
          withSets([], [classOf], rows).resolveForSend(
            'ch-1',
            'u2',
            '@Seniors and @Class of 2027',
            CHANNEL,
          ),
        ).resolves.toEqual({
          mentions: ['u3'],
          rolePicks: [
            { kind: 'group', id: 'y27', label: 'Seniors' },
            { kind: 'group', id: 'y27', label: 'Class of 2027' },
          ],
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('reaches every holder of a role in the tier', async () => {
      await expect(
        withSets([tier], [], []).resolveForSend(
          'ch-1',
          'u2',
          'hi @Members',
          CHANNEL,
        ),
      ).resolves.toHaveProperty('mentions', ['u3', 'u4']);
    });

    it("reaches a group's members now", async () => {
      await expect(
        withSets(
          [],
          [floor],
          [
            {
              chapter_id: 'ch-1',
              group_id: 'g-1',
              user_id: 'u1',
              kind: 'pledge_class',
            },
          ],
        ).resolveForSend('ch-1', 'u2', '@Third floor quiet hours', CHANNEL),
      ).resolves.toHaveProperty('mentions', ['u1']);
    });

    it('reaches nobody through a group switched off, unless an officer sends', async () => {
      const off = { ...floor, mentionable: false };
      const rows = [
        {
          chapter_id: 'ch-1',
          group_id: 'g-1',
          user_id: 'u1',
          kind: 'pledge_class',
        },
      ];
      await expect(
        withSets([], [off], rows).resolveForSend(
          'ch-1',
          'u2',
          '@Third floor',
          CHANNEL,
        ),
      ).resolves.toHaveProperty('mentions', []);
      await expect(
        withSets([], [off], rows, ['channels:manage']).resolveForSend(
          'ch-1',
          'u2',
          '@Third floor',
          CHANNEL,
        ),
      ).resolves.toHaveProperty('mentions', ['u1']);
    });
  });

  describe('names with spaces (#3825)', () => {
    const spaced = [
      ...members,
      { user_id: 'u5', display_name: 'Winston Hewitt', role_ids: ['vp'] },
      { user_id: 'u6', display_name: 'Winston Park', role_ids: ['member'] },
    ];

    it('resolves a two-word name to its member', async () => {
      const { mentions } = service(spaced, roles);
      await expect(
        mentions.resolveForSend(
          'ch-1',
          'u2',
          'ask @Winston Hewitt, please',
          CHANNEL,
        ),
      ).resolves.toHaveProperty('mentions', ['u5']);
      // The first name alone is two members, so it still reaches nobody.
      await expect(
        mentions.resolveForSend('ch-1', 'u2', 'ask @Winston', CHANNEL),
      ).resolves.toHaveProperty('mentions', []);
    });

    it('reads permissions for a held switched-off role an empty role would hide', async () => {
      // "Rush" is off and held; "Rush Chair" (in `roles`) is held by nobody.
      const rush = role('rush', 'Rush', { mentionable: false });
      const held = [
        ...members,
        { user_id: 'u7', display_name: 'Eli', role_ids: ['rush'] },
      ];
      const officer = service(held, [...roles, rush], ['roles:manage']);
      await expect(
        officer.mentions.resolveForSend(
          'ch-1',
          'u2',
          '@Rush chair needs help',
          CHANNEL,
        ),
      ).resolves.toHaveProperty('mentions', ['u7']);
      expect(officer.getEffectivePermissions).toHaveBeenCalledTimes(1);
    });

    it("reads the sender's permissions for a switched-off role named with its space", async () => {
      const vp = role('vp', 'Vice President', { mentionable: false });
      const member = service(spaced, [...roles, vp]);
      await expect(
        member.mentions.resolveForSend(
          'ch-1',
          'u2',
          '@Vice President',
          CHANNEL,
        ),
      ).resolves.toHaveProperty('mentions', []);
      expect(member.getEffectivePermissions).toHaveBeenCalledTimes(1);

      const officer = service(spaced, [...roles, vp], ['roles:manage']);
      await expect(
        officer.mentions.resolveForSend(
          'ch-1',
          'u2',
          '@Vice President',
          CHANNEL,
        ),
      ).resolves.toHaveProperty('mentions', ['u5']);
    });
  });

  describe('@everyone (#4191)', () => {
    it('reaches every member when an officer sends it', async () => {
      const officer = service(members, roles, ['channels:manage']);
      await expect(
        officer.mentions.resolveForSend(
          'ch-1',
          'u1',
          'meeting at 8 @everyone',
          CHANNEL,
        ),
      ).resolves.toHaveProperty(
        'mentions',
        expect.arrayContaining(['u2', 'u3', 'u4']),
      );
    });

    it('is not silenced by a member whose display name reads the same', async () => {
      const named = [
        ...members,
        { user_id: 'u9', display_name: 'Every One', role_ids: [] },
      ];
      const officer = service(named, roles, ['channels:manage']);
      await expect(
        officer.mentions.resolveForSend('ch-1', 'u1', '@everyone hi', CHANNEL),
      ).resolves.toHaveProperty(
        'mentions',
        expect.arrayContaining(['u2', 'u3', 'u4', 'u9']),
      );
    });

    it('reaches nobody from a member until the chapter opens it', async () => {
      const member = service(members, roles, ['members:view']);
      await expect(
        member.mentions.resolveForSend('ch-1', 'u2', '@everyone hi', CHANNEL),
      ).resolves.toHaveProperty('mentions', []);

      const opened = roles.map((r) =>
        r.id === 'member' ? { ...r, mentionable: true } : r,
      );
      const open = service(members, opened, ['members:view']);
      await expect(
        open.mentions.resolveForSend('ch-1', 'u2', '@everyone hi', CHANNEL),
      ).resolves.toHaveProperty(
        'mentions',
        expect.arrayContaining(['u1', 'u3', 'u4']),
      );
    });
  });

  describe('@here', () => {
    it('reaches the members online now when an officer sends it', async () => {
      const officer = service(
        members,
        roles,
        ['channels:manage'],
        ['u1', 'u3', 'not-in-this-chapter'],
      );
      await expect(
        officer.mentions.resolveForSend(
          'ch-1',
          'u1',
          'anyone free? @here',
          CHANNEL,
        ),
      ).resolves.toHaveProperty('mentions', ['u1', 'u3']);
      expect(officer.onlineUserIds).toHaveBeenCalledWith('ch-1');
    });

    it('reads who is online only when the body says @here', async () => {
      const officer = service(members, roles, ['channels:manage'], ['u3']);
      await officer.mentions.resolveForSend(
        'ch-1',
        'u1',
        '@Ann and @everyone',
        CHANNEL,
      );
      expect(officer.onlineUserIds).not.toHaveBeenCalled();
    });

    it('follows the Everyone switch: nobody from a member until it is on', async () => {
      const member = service(members, roles, ['members:view'], ['u1', 'u3']);
      await expect(
        member.mentions.resolveForSend('ch-1', 'u2', '@here', CHANNEL),
      ).resolves.toHaveProperty('mentions', []);
      expect(member.getEffectivePermissions).toHaveBeenCalledTimes(1);
      // Nobody it could reach, so nothing waits on reading who is online.
      expect(member.onlineUserIds).not.toHaveBeenCalled();

      const opened = roles.map((r) =>
        r.id === 'member' ? { ...r, mentionable: true } : r,
      );
      const open = service(members, opened, ['members:view'], ['u1', 'u3']);
      await expect(
        open.mentions.resolveForSend('ch-1', 'u2', '@here', CHANNEL),
      ).resolves.toHaveProperty('mentions', ['u1', 'u3', 'u2']);
    });

    it('reaches the sender even when the presence read misses them', async () => {
      // They are here, sending it (Paul, 2026-11-13). Only their own row
      // lights: the push and the badge skip a sender's own message.
      const officer = service(members, roles, ['channels:manage'], ['u3']);
      await expect(
        officer.mentions.resolveForSend('ch-1', 'u1', '@here', CHANNEL),
      ).resolves.toHaveProperty('mentions', ['u3', 'u1']);
    });

    it('never falls through to a member when nobody is online or the read fails', async () => {
      const named = [
        ...members,
        { user_id: 'u8', display_name: 'Herenton', role_ids: [] },
      ];
      for (const online of [[], null]) {
        const officer = service(named, roles, ['channels:manage'], online);
        await expect(
          officer.mentions.resolveForSend('ch-1', 'u1', '@here', CHANNEL),
        ).resolves.toHaveProperty('mentions', ['u1']);
      }
    });

    it('keeps who the earlier @here reached on an edit instead of reading again', async () => {
      const officer = service(members, roles, ['channels:manage'], ['u2']);
      await expect(
        officer.mentions.resolveForEdit(
          'ch-1',
          'u1',
          CHANNEL,
          '@here (edited)',
          ['u3', 'u4'],
          null,
          '@here',
        ),
      ).resolves.toHaveProperty('mentions', ['u3', 'u4']);
      expect(officer.onlineUserIds).not.toHaveBeenCalled();
    });

    it('reads the earlier body with its picks when working out who @here reached (#3835)', async () => {
      // Sent "@Ben Stone @here" with a pick for Ben Stone (u9), who has
      // left; @here reached Ben (u2). Read without the pick, the earlier
      // body's `@Ben Stone` is `@Ben`, which would count Ben as named and
      // take his @here mention away on the edit.
      const officer = service(members, roles, ['channels:manage']);
      const picks = [{ user_id: 'u9', label: 'Ben Stone' }];
      await expect(
        officer.mentions.resolveForEdit(
          'ch-1',
          'u1',
          CHANNEL,
          '@Ben Stone @here (edited)',
          ['u2'],
          null,
          '@Ben Stone @here',
          { previous: picks, next: picks },
        ),
      ).resolves.toHaveProperty('mentions', ['u2']);
    });

    it('drops a name the edit removes, though the message keeps @here', async () => {
      // Sent "@Dee @here" with Ann and Cal online: Dee by name, Ann and Cal
      // by @here. Editing Dee out for Ben takes her mention away.
      const officer = service(members, roles, ['channels:manage']);
      await expect(
        officer.mentions.resolveForEdit(
          'ch-1',
          'u1',
          CHANNEL,
          '@Ben @here',
          ['u4', 'u1', 'u3'],
          null,
          '@Dee @here',
        ),
      ).resolves.toHaveProperty('mentions', ['u2', 'u1', 'u3']);
    });

    it('reaches nobody new when an edit adds @here', async () => {
      const officer = service(members, roles, ['channels:manage'], ['u2']);
      await expect(
        officer.mentions.resolveForEdit(
          'ch-1',
          'u1',
          CHANNEL,
          '@Ann @here',
          ['u1'],
          null,
          '@Ann',
        ),
      ).resolves.toHaveProperty('mentions', ['u1']);
    });

    it('adds not even the sender when an edit adds @here', async () => {
      // The send stored no @here, so the edit keeps what it stored: the
      // sender's row does not start lighting on an edit.
      const officer = service(members, roles, ['channels:manage'], ['u1']);
      await expect(
        officer.mentions.resolveForEdit(
          'ch-1',
          'u1',
          CHANNEL,
          'lunch? @here',
          [],
          null,
          'lunch?',
        ),
      ).resolves.toHaveProperty('mentions', []);
    });

    it('keeps member mentions when the roles read fails', async () => {
      const memberRepo = {
        findChapterMemberIdentities: jest.fn().mockResolvedValue(members),
      } as unknown as IMemberRepository;
      const getEffectivePermissions = jest
        .fn()
        .mockRejectedValue(new Error('roles down'));
      const rbac = {
        findByChapter: jest.fn().mockRejectedValue(new Error('roles down')),
        getEffectivePermissions,
      } as unknown as RbacService;
      const presence = presenceOf(['u3']);
      const mentions = new ChatMentionService(
        memberRepo,
        userRepoFrom(members),
        rbac,
        presence.reader,
        ...noSets(),
        readersStub(),
        noSharedChannels(),
      );
      await expect(
        mentions.resolveForSend('ch-1', 'u1', '@Ben @here', CHANNEL),
      ).resolves.toHaveProperty('mentions', ['u2']);
      expect(getEffectivePermissions).not.toHaveBeenCalled();
      expect(presence.onlineUserIds).not.toHaveBeenCalled();
    });
  });

  it('still resolves member mentions when the roles read fails', async () => {
    const memberRepo = {
      findChapterMemberIdentities: jest.fn().mockResolvedValue(members),
    } as unknown as IMemberRepository;
    const rbac = {
      findByChapter: jest.fn().mockRejectedValue(new Error('roles down')),
      getEffectivePermissions: jest.fn(),
    } as unknown as RbacService;
    const mentions = new ChatMentionService(
      memberRepo,
      userRepoFrom(members),
      rbac,
      presenceOf().reader,
      ...noSets(),
      readersStub(),
      noSharedChannels(),
    );

    const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

    await expect(
      mentions.resolveForSend('ch-1', 'u2', '@Ann and @Officers', CHANNEL),
    ).resolves.toHaveProperty('mentions', ['u1']);
    expect(reported).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        level: 'warning',
        site: 'chat-mention-roles-read',
      }),
    );
    reported.mockRestore();
  });

  it('sends without mentions, and reports it at error level, when members cannot be read (#4096)', async () => {
    const memberRepo = {
      findChapterMemberIdentities: jest
        .fn()
        .mockRejectedValue(new Error('column members.role_ids does not exist')),
    } as unknown as IMemberRepository;
    const rbac = {
      findByChapter: jest.fn().mockResolvedValue([]),
      getEffectivePermissions: jest.fn(),
    } as unknown as RbacService;
    const mentions = new ChatMentionService(
      memberRepo,
      userRepoFrom(members),
      rbac,
      presenceOf().reader,
      ...noSets(),
      readersStub(),
      noSharedChannels(),
    );
    const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

    await expect(
      mentions.resolveForSend('ch-1', 'u2', '@Ann', CHANNEL),
    ).resolves.toHaveProperty('mentions', []);
    expect(reported).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        level: 'error',
        site: 'chat-mention-resolve',
        error: expect.any(Error),
      }),
    );
    reported.mockRestore();
  });
});

describe('ChatMentionService role picks (#7612)', () => {
  function service(
    chapterRoles: Role[],
    permissions: string[] = [],
    readers: string[] | 'fails' | null = null,
  ) {
    const memberRepo = {
      findChapterMemberIdentities: jest.fn().mockResolvedValue(members),
    } as unknown as IMemberRepository;
    const rbac = {
      findByChapter: jest.fn().mockResolvedValue(chapterRoles),
      getEffectivePermissions: jest.fn().mockResolvedValue(permissions),
    } as unknown as RbacService;
    return new ChatMentionService(
      memberRepo,
      userRepoFrom(members),
      rbac,
      presenceOf(['u2']).reader,
      ...noSets(),
      readersStub(readers),
      noSharedChannels(),
    );
  }

  it('saves a typed role by id beside who it pings', async () => {
    await expect(
      service(roles).resolveForSend('ch-1', 'u2', 'hi @Officers', CHANNEL),
    ).resolves.toEqual({
      mentions: ['u1'],
      rolePicks: [{ kind: 'role', id: 'officers', label: 'Officers' }],
    });
  });

  it('keeps the pick when the channel narrows who the role reaches', async () => {
    const { mentions, rolePicks } = await service(
      roles,
      [],
      ['u2'],
    ).resolveForSend('ch-1', 'u2', 'hi @Brothers', CHANNEL);
    expect(mentions).toEqual([]);
    expect(rolePicks).toEqual([
      { kind: 'role', id: 'brothers', label: 'Brothers' },
    ]);
  });

  it('saves nothing for a switched-off role a member names, and the role once an officer does', async () => {
    const closed = roles.map((r) =>
      r.id === 'officers' ? { ...r, mentionable: false } : r,
    );
    await expect(
      service(closed).resolveForSend('ch-1', 'u2', '@Officers', CHANNEL),
    ).resolves.toEqual({ mentions: [], rolePicks: [] });
    await expect(
      service(closed, ['roles:manage']).resolveForSend(
        'ch-1',
        'u2',
        '@Officers',
        CHANNEL,
      ),
    ).resolves.toEqual({
      mentions: ['u1'],
      rolePicks: [{ kind: 'role', id: 'officers', label: 'Officers' }],
    });
  });

  it("saves @everyone under the Everyone role's id and nothing for @here", async () => {
    const officer = service(roles, ['channels:manage']);
    await expect(
      officer.resolveForSend('ch-1', 'u1', '@everyone', CHANNEL),
    ).resolves.toHaveProperty('rolePicks', [
      { kind: 'role', id: 'member', label: 'everyone' },
    ]);
    await expect(
      officer.resolveForSend('ch-1', 'u1', '@here', CHANNEL),
    ).resolves.toHaveProperty('rolePicks', []);
  });

  it("an edit saves the new body's roles, and none for a body that names none", async () => {
    const mentions = service(roles);
    await expect(
      mentions.resolveForEdit(
        'ch-1',
        'u2',
        CHANNEL,
        'now @Brothers',
        ['u1'],
        null,
        'was @Officers',
      ),
    ).resolves.toEqual({
      mentions: ['u3', 'u4'],
      rolePicks: [{ kind: 'role', id: 'brothers', label: 'Brothers' }],
    });
    await expect(
      mentions.resolveForEdit(
        'ch-1',
        'u2',
        CHANNEL,
        'no names',
        ['u1'],
        null,
        'was @Officers',
      ),
    ).resolves.toEqual({ mentions: [], rolePicks: [] });
  });

  it('saves no picks when the resolve fails', async () => {
    const memberRepo = {
      findChapterMemberIdentities: jest.fn().mockRejectedValue(new Error('x')),
    } as unknown as IMemberRepository;
    const rbac = {
      findByChapter: jest.fn().mockResolvedValue(roles),
      getEffectivePermissions: jest.fn(),
    } as unknown as RbacService;
    const reported = jest
      .spyOn(caughtFailure, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    await expect(
      new ChatMentionService(
        memberRepo,
        userRepoFrom(members),
        rbac,
        presenceOf().reader,
        ...noSets(),
        readersStub(),
        noSharedChannels(),
      ).resolveForSend('ch-1', 'u2', '@Officers', CHANNEL),
    ).resolves.toEqual({ mentions: [], rolePicks: [] });
    reported.mockRestore();
  });
});

describe('ChatMentionService shared chapter reads (#6795)', () => {
  const GROUP_ID = '00000000-0000-4000-8000-0000000000g1';
  const sharedRoles: Role[] = [
    role('member', 'Everyone', {
      system_key: 'EVERYONE',
      permissions: ['members:view'],
      display_order: 3,
      mentionable: true,
    }),
    role('officers', 'Officers', {
      permissions: ['members:view'],
      display_order: 1,
      mentionable: false,
    }),
    role('brothers', 'Brothers', {
      permissions: ['members:view'],
      display_order: 2,
      mentionable: true,
    }),
  ];
  const sharedGroups: ChapterGroup[] = [
    {
      id: GROUP_ID,
      chapter_id: 'ch-1',
      name: 'Fall 2025',
      kind: 'pledge_class',
      pledge_class_id: null,
      class_year: null,
      major_key: null,
      color: null,
      mentionable: true,
      created_at: '2026-11-06T00:00:00Z',
      updated_at: '2026-11-06T00:00:00Z',
    },
  ];
  const sharedMemberships: ChapterGroupMembership[] = [
    {
      chapter_id: 'ch-1',
      group_id: GROUP_ID,
      user_id: 'u1',
      kind: 'pledge_class',
    },
    {
      chapter_id: 'ch-1',
      group_id: GROUP_ID,
      user_id: 'u3',
      kind: 'pledge_class',
    },
  ];

  function createSharedHarness(options?: {
    channel?: ChannelAccessFields;
    assertAccess?: jest.Mock;
    rawRolesImpl?: () => Promise<Role[]>;
    permissions?: string[];
  }) {
    const channel: ChannelAccessFields = options?.channel ?? {
      ...CHANNEL,
      type: 'ROLE_GATED',
      who_can_see: [`group:${GROUP_ID}`],
    };
    const rawFindByChapter = jest.fn().mockResolvedValue(
      members.map((m, i) => ({
        id: `m-${i + 1}`,
        chapter_id: 'ch-1',
        user_id: m.user_id,
        role_ids: m.role_ids,
      })),
    );
    const rawIdentities = jest.fn().mockResolvedValue(members);
    const memberRepo = {
      findByChapter: jest.fn((chapterId: string) =>
        readOnceShared(`members:chapter:${chapterId}`, () =>
          rawFindByChapter(chapterId),
        ),
      ),
      findChapterMemberIdentities: rawIdentities,
      findShownNicknames: jest.fn().mockResolvedValue(new Map()),
    } as unknown as IMemberRepository;

    const rawFindDisplay = jest.fn(async (ids: string[]) =>
      members
        .filter((m) => ids.includes(m.user_id))
        .map((m) => ({
          id: m.user_id,
          display_name: m.display_name,
          avatar_url: null,
        })),
    );
    const userRepo = {
      findDisplayIdentitiesByIds: jest.fn((ids: string[]) =>
        readOnceShared(
          `users:display:${[...new Set(ids)].sort().join(',')}`,
          () => rawFindDisplay(ids),
        ),
      ),
    } as unknown as IUserRepository;

    const rawRoles = jest.fn(
      options?.rawRolesImpl ?? (async () => sharedRoles),
    );
    const roleRepo = {
      findByChapter: jest.fn((chapterId: string) =>
        readOnceShared(`roles:chapter:${chapterId}`, () => rawRoles()),
      ),
    };

    const rawMemberships = jest.fn().mockResolvedValue(sharedMemberships);
    const groupRepo: IChapterGroupRepository = {
      ...createChapterGroupRepoMock(),
      findByChapter: jest.fn().mockResolvedValue(sharedGroups),
      findMemberships: jest.fn((chapterId: string) =>
        readOnceShared(`chapter_group_memberships:chapter:${chapterId}`, () =>
          rawMemberships(chapterId),
        ),
      ),
    };

    const tierRepo = {
      findByChapter: jest.fn().mockResolvedValue([]),
    } as unknown as IRoleTierRepository;

    const rbac = new RbacService(
      roleRepo as never,
      memberRepo,
      {} as never,
      tierRepo,
      {} as never,
      groupRepo,
    );
    jest
      .spyOn(rbac, 'getEffectivePermissions')
      .mockResolvedValue(options?.permissions ?? ['members:view']);

    const channelAccess = new ChannelAccessService(
      {} as never,
      {} as never,
      memberRepo,
      rbac,
      { findApplying: jest.fn().mockResolvedValue(null) } as never,
      {} as never,
    );
    const assertChannelAccess =
      options?.assertAccess ?? jest.fn().mockResolvedValue(channel);
    jest
      .spyOn(channelAccess, 'assertChannelAccess')
      .mockImplementation(assertChannelAccess);
    const readersOfSpy = jest.spyOn(channelAccess, 'readersOf');

    const mentions = new ChatMentionService(
      memberRepo,
      userRepo,
      rbac,
      presenceOf().reader,
      tierRepo,
      groupRepo,
      channelAccess,
      noSharedChannels(),
    );

    return {
      mentions,
      channel,
      memberRepo,
      userRepo,
      rawFindByChapter,
      rawIdentities,
      rawFindDisplay,
      rawRoles,
      rawMemberships,
      readersOfSpy,
    };
  }

  it('listMentionRolesScoped with channel_id reads members, roles, and memberships once and returns identical rows', async () => {
    const scopedHarness = createSharedHarness();
    const scopedRows = await scopedHarness.mentions.listMentionRolesScoped(
      'ch-1',
      'u1',
      scopedHarness.channel.id,
    );

    expect(scopedHarness.rawIdentities).toHaveBeenCalledTimes(1);
    expect(scopedHarness.rawFindByChapter).not.toHaveBeenCalled();
    expect(scopedHarness.rawRoles).toHaveBeenCalledTimes(1);
    expect(scopedHarness.rawMemberships).toHaveBeenCalledTimes(1);

    const baselineHarness = createSharedHarness();
    const baselineRows = await baselineHarness.mentions.listMentionRoles(
      'ch-1',
      'u1',
      baselineHarness.channel.id,
    );
    expect(
      scopedRows.map(({ name, member_ids, mentionable }) => ({
        name,
        member_ids,
        mentionable,
      })),
    ).toEqual(
      baselineRows.map(({ name, member_ids, mentionable }) => ({
        name,
        member_ids,
        mentionable,
      })),
    );
    expect(scopedRows.find((r) => r.name === 'everyone')?.member_ids).toEqual([
      'u1',
      'u3',
    ]);
  });

  it('listMentionRolesScoped without channel_id skips readersOf and reads each collection once', async () => {
    const harness = createSharedHarness();
    const rows = await harness.mentions.listMentionRolesScoped('ch-1', 'u1');

    expect(harness.readersOfSpy).not.toHaveBeenCalled();
    expect(harness.rawIdentities).toHaveBeenCalledTimes(1);
    expect(harness.rawFindByChapter).not.toHaveBeenCalled();
    expect(harness.rawRoles).toHaveBeenCalledTimes(1);
    expect(harness.rawMemberships).toHaveBeenCalledTimes(1);
    expect(rows.find((r) => r.name === 'everyone')?.member_ids).toEqual([
      'u1',
      'u2',
      'u3',
      'u4',
    ]);
  });

  it('listMentionRoles called directly inside an outer runWithSharedReads with useSharedRoster: true still shares the outer roster', async () => {
    const harness = createSharedHarness();
    await runWithSharedReads(async () => {
      const roster = await harness.memberRepo.findByChapter('ch-1');
      await harness.userRepo.findDisplayIdentitiesByIds(
        roster.map((m) => m.user_id),
      );
      await harness.mentions.listMentionRoles(
        'ch-1',
        'u1',
        harness.channel.id,
        { useSharedRoster: true },
      );
    });

    expect(harness.rawFindByChapter).toHaveBeenCalledTimes(1);
    expect(harness.rawFindDisplay).toHaveBeenCalledTimes(1);
    expect(harness.rawIdentities).not.toHaveBeenCalled();
    expect(harness.rawRoles).toHaveBeenCalledTimes(1);
    expect(harness.rawMemberships).toHaveBeenCalledTimes(1);
  });

  it('refuses a caller who cannot read the channel before starting any chapter-wide read', async () => {
    const harness = createSharedHarness({
      assertAccess: jest
        .fn()
        .mockRejectedValue(
          new NotAllowedError('You do not have access to this channel'),
        ),
    });

    await expect(
      harness.mentions.listMentionRolesScoped('ch-1', 'u2', harness.channel.id),
    ).rejects.toThrow(NotAllowedError);

    expect(harness.rawIdentities).not.toHaveBeenCalled();
    expect(harness.rawFindByChapter).not.toHaveBeenCalled();
    expect(harness.rawRoles).not.toHaveBeenCalled();
    expect(harness.rawMemberships).not.toHaveBeenCalled();
    expect(harness.readersOfSpy).not.toHaveBeenCalled();
  });

  it('resolveForSend in a role-gated channel reads members and roles once and narrows mentions to readers', async () => {
    const roleGated: ChannelAccessFields = {
      ...CHANNEL,
      type: 'ROLE_GATED',
      who_can_see: ['role:officers'],
    };
    const harness = createSharedHarness({ channel: roleGated });

    const result = await harness.mentions.resolveForSend(
      'ch-1',
      'u1',
      'hey @Ann and @Ben',
      roleGated,
    );

    expect(result.mentions).toEqual(['u1']);
    expect(harness.rawIdentities).toHaveBeenCalledTimes(1);
    expect(harness.rawFindByChapter).not.toHaveBeenCalled();
    expect(harness.rawRoles).toHaveBeenCalledTimes(1);
  });

  it('resolveForSend of a reply with no @ tokens narrows the reply ping via readersOf with no roster passed', async () => {
    const roleGated: ChannelAccessFields = {
      ...CHANNEL,
      type: 'ROLE_GATED',
      who_can_see: ['role:officers'],
    };
    const harness = createSharedHarness({ channel: roleGated });

    const narrowedOut = await harness.mentions.resolveForSend(
      'ch-1',
      'u1',
      'thanks!',
      roleGated,
      { sender_id: 'u2', is_deleted: false },
    );
    expect(narrowedOut.mentions).toEqual([]);
    expect(harness.rawIdentities).not.toHaveBeenCalled();
    expect(harness.rawFindByChapter).toHaveBeenCalledTimes(1);
    expect(harness.readersOfSpy).toHaveBeenCalledWith('ch-1', [roleGated]);
  });

  it('resolveForSend when the roles read fails still lands member mentions and lets readersOf read roles afresh', async () => {
    const roleGated: ChannelAccessFields = {
      ...CHANNEL,
      type: 'ROLE_GATED',
      who_can_see: ['role:officers'],
    };
    let roleAttempts = 0;
    const harness = createSharedHarness({
      channel: roleGated,
      rawRolesImpl: async () => {
        roleAttempts += 1;
        if (roleAttempts === 1) throw new Error('roles blip');
        return sharedRoles;
      },
    });
    const reported = jest
      .spyOn(caughtFailure, 'reportCaughtFailure')
      .mockImplementation(() => undefined);

    const result = await harness.mentions.resolveForSend(
      'ch-1',
      'u2',
      'hey @Ann and @Ben',
      roleGated,
    );

    reported.mockRestore();
    expect(result.mentions).toEqual(['u1']);
    expect(harness.rawRoles).toHaveBeenCalledTimes(2);
    expect(harness.rawIdentities).toHaveBeenCalledTimes(1);
    expect(harness.rawFindByChapter).not.toHaveBeenCalled();
  });

  it('resolveForEdit reads members and roles once and keeps previous mentions when quotedAuthorId is undefined', async () => {
    const roleGated: ChannelAccessFields = {
      ...CHANNEL,
      type: 'ROLE_GATED',
      who_can_see: ['role:officers'],
    };
    const harness = createSharedHarness({ channel: roleGated });

    const result = await harness.mentions.resolveForEdit(
      'ch-1',
      'u1',
      roleGated,
      'updated @Ann and @Ben',
      ['u3'],
      undefined,
      'earlier',
    );

    expect(result.mentions).toEqual(['u1', 'u3']);
    expect(harness.rawIdentities).toHaveBeenCalledTimes(1);
    expect(harness.rawFindByChapter).not.toHaveBeenCalled();
    expect(harness.rawRoles).toHaveBeenCalledTimes(1);
  });
});
