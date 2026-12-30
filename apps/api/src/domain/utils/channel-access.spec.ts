import {
  accessHolderFromRoles,
  canAccessChannel,
  channelAllowsThreads,
  channelShows,
  chapterRunsChannel,
  MEMBER_ACCESS_HOLDER,
  EMPTY_ACCESS_HOLDER,
  listsNameGroups,
  messageBegan,
  sharedChannelRefusal,
  type ChannelAccessHolder,
  type ChannelAccessRecord,
  type ChannelOperation,
} from './channel-access';
import type { ChannelSeat } from '../entities/chat.entity';

const EXEC_TIER = '00000000-0000-4000-8000-0000000000e1';
const MEMBERS_TIER = '00000000-0000-4000-8000-0000000000e3';
const PRESIDENT = '00000000-0000-4000-8000-000000000001';
const TREASURER = '00000000-0000-4000-8000-000000000002';
const BROTHER = '00000000-0000-4000-8000-000000000005';
const ALUMNI = '00000000-0000-4000-8000-000000000007';
const PLEDGE_CLASS = '00000000-0000-4000-8000-000000000009';

const roles = {
  president: {
    id: PRESIDENT,
    tier_id: EXEC_TIER,
    permissions: ['*'],
    system_key: 'PRESIDENT',
  },
  treasurer: {
    id: TREASURER,
    tier_id: EXEC_TIER,
    permissions: ['members:view'],
    system_key: 'TREASURER',
  },
  brother: {
    id: BROTHER,
    tier_id: MEMBERS_TIER,
    permissions: ['members:view'],
    system_key: 'MEMBER',
  },
  alumni: {
    id: ALUMNI,
    tier_id: null,
    permissions: ['members:view', 'alumni:post'],
    system_key: 'ALUMNI',
  },
  pledgeClass: {
    id: PLEDGE_CLASS,
    tier_id: null,
    permissions: ['members:view'],
    system_key: null,
  },
};

const holding = (...held: (typeof roles)[keyof typeof roles][]) =>
  accessHolderFromRoles(held);

const channel = (
  overrides: Partial<ChannelAccessRecord> = {},
): ChannelAccessRecord => ({
  type: 'PUBLIC',
  member_ids: null,
  who_can_see: null,
  who_can_post: null,
  ...overrides,
});

const check = (
  record: ChannelAccessRecord,
  holder: ChannelAccessHolder,
  operation?: ChannelOperation,
  extra: { userId?: string; isChapterMember?: boolean } = {},
) =>
  canAccessChannel({
    channel: record,
    userId: extra.userId ?? 'user-1',
    isChapterMember: extra.isChapterMember ?? true,
    holder,
    operation,
  });

const execOnly = channel({
  type: 'ROLE_GATED',
  who_can_see: [`tier:${EXEC_TIER}`],
});
const announcements = channel({ who_can_post: [`tier:${EXEC_TIER}`] });

describe('accessHolderFromRoles', () => {
  it('holds each role and the tier it sits in', () => {
    const holder = holding(roles.treasurer, roles.pledgeClass);
    expect([...holder.entries].sort()).toEqual(
      [`role:${TREASURER}`, `tier:${EXEC_TIER}`, `role:${PLEDGE_CLASS}`].sort(),
    );
    expect(holder.wildcard).toBe(false);
  });

  it('marks the wildcard', () => {
    expect(holding(roles.president).wildcard).toBe(true);
  });
});

describe('canAccessChannel — members:view (#5643)', () => {
  // A chapter that took `members:view` away from a role took chat away: the
  // routes and `can_read_chat_channel` refuse that member, so the predicate
  // (and so the push audience and the AI catch-up) does too.
  const noMembersView = {
    id: '00000000-0000-4000-8000-00000000000a',
    tier_id: MEMBERS_TIER,
    permissions: ['events:view'],
    system_key: null,
  };

  it('marks who holds members:view, the wildcard included', () => {
    expect(holding(roles.brother).holdsMembersView).toBe(true);
    expect(holding(roles.president).holdsMembersView).toBe(true);
    expect(accessHolderFromRoles([noMembersView]).holdsMembersView).toBe(false);
    expect(accessHolderFromRoles([]).holdsMembersView).toBe(false);
    expect(EMPTY_ACCESS_HOLDER.holdsMembersView).toBe(false);
    expect(MEMBER_ACCESS_HOLDER.holdsMembersView).toBe(true);
  });

  it.each<[string, ChannelAccessRecord]>([
    ['PUBLIC', channel()],
    [
      'ROLE_GATED',
      channel({
        type: 'ROLE_GATED',
        who_can_see: [`role:${noMembersView.id}`],
      }),
    ],
    ['PRIVATE', channel({ type: 'PRIVATE', member_ids: ['user-1'] })],
    ['DM', channel({ type: 'DM', member_ids: ['user-1', 'user-2'] })],
    [
      'GROUP_DM',
      channel({ type: 'GROUP_DM', member_ids: ['user-1', 'user-2'] }),
    ],
  ])(
    'refuses a %s channel to a member without it, for every operation',
    (_type, record) => {
      const holder = accessHolderFromRoles([noMembersView]);
      for (const operation of [
        'read',
        'post',
        'vote',
        'thread',
        'close',
        'answer',
        'modify',
      ] as const) {
        expect(check(record, holder, operation)).toBe(false);
      }
      // The same member with it back reads the channel.
      expect(
        check(record, accessHolderFromRoles([noMembersView, roles.brother])),
      ).toBe(true);
    },
  );

  it('a group that opens a channel does not stand in for it', () => {
    const FLOOR = '00000000-0000-4000-8000-0000000000f1';
    const listed = channel({
      type: 'ROLE_GATED',
      who_can_see: [`group:${FLOOR}`],
    });
    expect(check(listed, accessHolderFromRoles([], [FLOOR]))).toBe(false);
  });
});

describe('canAccessChannel — groups (#4076)', () => {
  const FLOOR = '00000000-0000-4000-8000-0000000000f1';
  it("admits a listed group's member to read and post, and nobody else", () => {
    const listed = channel({
      type: 'ROLE_GATED',
      who_can_see: [`group:${FLOOR}`],
    });
    const inGroup = accessHolderFromRoles([roles.brother], [FLOOR]);
    expect(check(listed, inGroup)).toBe(true);
    expect(check(listed, inGroup, 'post')).toBe(true);
    expect(check(listed, holding(roles.brother))).toBe(false);
  });
});

describe('canAccessChannel — named people (#8451)', () => {
  const ALICE = '00000000-0000-4000-8000-0000000000a1';
  const BOB = '00000000-0000-4000-8000-0000000000b2';

  it('admits a named person to read and post, refuses another, and still lets the wildcard in', () => {
    const listed = channel({
      type: 'ROLE_GATED',
      who_can_see: [`user:${ALICE}`],
    });
    const alice = accessHolderFromRoles([roles.brother], [], ALICE);
    const bob = accessHolderFromRoles([roles.brother], [], BOB);
    const president = accessHolderFromRoles([roles.president], [], BOB);
    expect(check(listed, alice, 'read', { userId: ALICE })).toBe(true);
    expect(check(listed, alice, 'post', { userId: ALICE })).toBe(true);
    expect(check(listed, bob, 'read', { userId: BOB })).toBe(false);
    expect(check(listed, president, 'read', { userId: BOB })).toBe(true);
  });

  it('admits a named person alongside a role or tier in a mixed list', () => {
    const mixed = channel({
      type: 'ROLE_GATED',
      who_can_see: [`tier:${EXEC_TIER}`, `user:${ALICE}`],
    });
    const alice = accessHolderFromRoles([roles.brother], [], ALICE);
    const bob = accessHolderFromRoles([roles.brother], [], BOB);
    const treasurer = accessHolderFromRoles([roles.treasurer], [], BOB);
    expect(check(mixed, alice, 'read', { userId: ALICE })).toBe(true);
    expect(check(mixed, treasurer, 'read', { userId: BOB })).toBe(true);
    expect(check(mixed, bob, 'read', { userId: BOB })).toBe(false);
  });

  it('lets a named person in who_can_post post while other readers only read', () => {
    const postListed = channel({
      who_can_post: [`user:${ALICE}`],
    });
    const alice = accessHolderFromRoles([roles.brother], [], ALICE);
    const bob = accessHolderFromRoles([roles.brother], [], BOB);
    const president = accessHolderFromRoles([roles.president], [], BOB);
    expect(check(postListed, alice, 'post', { userId: ALICE })).toBe(true);
    expect(check(postListed, bob, 'read', { userId: BOB })).toBe(true);
    expect(check(postListed, bob, 'post', { userId: BOB })).toBe(false);
    expect(check(postListed, president, 'post', { userId: BOB })).toBe(true);
  });
});

describe('canAccessChannel', () => {
  it('denies anyone who is not a member of the owning chapter', () => {
    expect(
      check(channel(), holding(roles.president), 'read', {
        isChapterMember: false,
      }),
    ).toBe(false);
  });

  describe('who can see', () => {
    it('null lets every member read', () => {
      expect(check(channel(), MEMBER_ACCESS_HOLDER)).toBe(true);
    });

    it('a list lets in a holder of a named tier', () => {
      expect(check(execOnly, holding(roles.treasurer))).toBe(true);
      expect(check(execOnly, holding(roles.brother))).toBe(false);
    });

    it('a list lets in a holder of a named role, outside any tier', () => {
      const pledges = channel({
        type: 'ROLE_GATED',
        who_can_see: [`role:${PLEDGE_CLASS}`, `tier:${EXEC_TIER}`],
      });
      expect(check(pledges, holding(roles.brother, roles.pledgeClass))).toBe(
        true,
      );
      expect(check(pledges, holding(roles.brother))).toBe(false);
    });

    it('the wildcard passes any list, an empty one included', () => {
      expect(check(execOnly, holding(roles.president))).toBe(true);
      expect(
        check(
          channel({ type: 'ROLE_GATED', who_can_see: [] }),
          holding(roles.president),
        ),
      ).toBe(true);
      expect(
        check(
          channel({ type: 'ROLE_GATED', who_can_see: [] }),
          holding(roles.treasurer),
        ),
      ).toBe(false);
    });
  });

  describe.each(['PRIVATE', 'DM', 'GROUP_DM'] as const)(
    '%s channel',
    (type) => {
      it('allows a listed participant and no one else', () => {
        expect(
          check(
            channel({ type, member_ids: ['user-1', 'user-2'] }),
            MEMBER_ACCESS_HOLDER,
          ),
        ).toBe(true);
        expect(
          check(
            channel({ type, member_ids: ['user-2'] }),
            MEMBER_ACCESS_HOLDER,
          ),
        ).toBe(false);
      });

      it('gives the wildcard no way in', () => {
        expect(
          check(channel({ type, member_ids: null }), holding(roles.president)),
        ).toBe(false);
      });
    },
  );

  it('denies an unknown channel type (guarded default, never falls open)', () => {
    expect(
      check(channel({ type: 'SOMETHING_NEW' }), holding(roles.president)),
    ).toBe(false);
  });

  describe('who can post', () => {
    it('null lets everyone who can see post', () => {
      expect(check(channel(), MEMBER_ACCESS_HOLDER, 'post')).toBe(true);
      expect(check(execOnly, holding(roles.treasurer), 'post')).toBe(true);
    });

    it('a list lets only its holders post, and reads are unaffected', () => {
      expect(check(announcements, holding(roles.brother))).toBe(true);
      expect(check(announcements, holding(roles.brother), 'post')).toBe(false);
      expect(check(announcements, holding(roles.treasurer), 'post')).toBe(true);
      expect(check(announcements, holding(roles.president), 'post')).toBe(true);
    });

    // Migration 20261111233000 gives a private channel made read-only before
    // #3722 the roles that could post there; its members still decide reads.
    it('a read-only private channel lets only its listed members post', () => {
      const locked = channel({
        type: 'PRIVATE',
        member_ids: ['user-1'],
        who_can_post: [`tier:${EXEC_TIER}`],
      });
      expect(check(locked, holding(roles.brother))).toBe(true);
      expect(check(locked, holding(roles.brother), 'post')).toBe(false);
      expect(check(locked, holding(roles.treasurer), 'post')).toBe(true);
      expect(check(locked, holding(roles.brother), 'thread')).toBe(true);
      expect(
        check(
          channel({ type: 'PRIVATE', member_ids: ['user-1'] }),
          MEMBER_ACCESS_HOLDER,
          'post',
        ),
      ).toBe(true);
    });

    it('a poster who cannot see the channel still cannot post', () => {
      const odd = channel({
        type: 'ROLE_GATED',
        who_can_see: [`tier:${EXEC_TIER}`],
        who_can_post: [`tier:${MEMBERS_TIER}`],
      });
      expect(check(odd, holding(roles.brother), 'post')).toBe(false);
    });

    it('decides a vote as it decides a post', () => {
      expect(check(announcements, holding(roles.brother), 'vote')).toBe(false);
      expect(check(announcements, holding(roles.treasurer), 'vote')).toBe(true);
    });

    it('lets any reader write in a message thread', () => {
      expect(check(announcements, holding(roles.brother), 'thread')).toBe(true);
    });

    // #4046: who may close is the poll's rule (its creator, or
    // channels:manage), so a creator dropped from the posters, or an officer
    // who was never on them, can still end a poll they can read.
    it('lets any reader through to close a poll, whoever can post', () => {
      expect(check(announcements, holding(roles.brother), 'close')).toBe(true);
      const locked = channel({
        type: 'PRIVATE',
        member_ids: ['user-1'],
        who_can_post: [`tier:${EXEC_TIER}`],
      });
      expect(check(locked, holding(roles.brother), 'close')).toBe(true);
    });

    // #3926: a form posted in an announcement channel is for every reader.
    it('lets any reader answer a form, whoever can post', () => {
      expect(check(announcements, holding(roles.brother), 'answer')).toBe(true);
    });

    // A delete, flag or pin adds no content: whoever can read may reach the
    // caller's own rule (the sender, or channels:manage), wherever they post.
    it('lets any reader through to modify a message, whoever can post', () => {
      expect(check(announcements, holding(roles.brother), 'modify')).toBe(true);
      expect(check(announcements, holding(roles.alumni), 'modify')).toBe(true);
    });

    it('still refuses a modify to someone who cannot see the channel', () => {
      const hidden = channel({
        type: 'ROLE_GATED',
        who_can_see: [`tier:${EXEC_TIER}`],
      });
      expect(check(hidden, holding(roles.brother), 'modify')).toBe(false);
      const dm = channel({ type: 'DM', member_ids: ['user-2', 'user-3'] });
      expect(check(dm, holding(roles.president), 'modify')).toBe(false);
    });

    it('still refuses a close to someone who cannot see the channel', () => {
      const hidden = channel({
        type: 'ROLE_GATED',
        who_can_see: [`tier:${EXEC_TIER}`],
      });
      expect(check(hidden, holding(roles.brother), 'close')).toBe(false);
    });

    it('defaults the operation to read', () => {
      expect(check(announcements, holding(roles.brother))).toBe(true);
    });
  });

  describe('the audit log channel', () => {
    const audit = channel({ is_audit_log: true, who_can_post: [] });

    it('every member can read it', () => {
      expect(check(audit, MEMBER_ACCESS_HOLDER)).toBe(true);
    });

    it.each(['post', 'vote', 'thread', 'close', 'answer'] as const)(
      'refuses a %s even from the wildcard and with no post list',
      (operation) => {
        expect(
          check(
            { ...audit, who_can_post: null },
            holding(roles.president),
            operation,
          ),
        ).toBe(false);
      },
    );

    // Which change to which line decides a modify there, and the predicate
    // never sees the line: `ChannelAccessService` applies the audit log's
    // own rule (`auditLogAllowsChange`).
    it('lets a reader through to modify, for the line rule to decide', () => {
      expect(check(audit, MEMBER_ACCESS_HOLDER, 'modify')).toBe(true);
    });
  });

  describe('archived channel (#348)', () => {
    const archived = channel({
      type: 'GROUP_DM',
      member_ids: ['user-1'],
      archived_at: '2026-01-01T00:00:00Z',
    });

    it('still lets a remaining member read it', () => {
      expect(check(archived, MEMBER_ACCESS_HOLDER)).toBe(true);
    });

    it.each(['post', 'vote', 'thread', 'close', 'answer'] as const)(
      'refuses a %s from anyone',
      (operation) => {
        expect(check(archived, holding(roles.president), operation)).toBe(
          false,
        );
      },
    );

    it('still lets a remaining member delete, flag or pin there', () => {
      expect(check(archived, MEMBER_ACCESS_HOLDER, 'modify')).toBe(true);
    });
  });

  // Until 2026-11-30 a hidden rule let alumni post only in DMs and channels
  // naming them, so a grad read every open channel and posted in none, and no
  // setting said so. Paul picked "the channel's settings decide": holding the
  // Alumni role changes nothing here.
  describe('alumni (no rule of their own)', () => {
    it('lets alumni post and thread wherever they can see and the lists allow', () => {
      expect(check(channel(), holding(roles.alumni))).toBe(true);
      expect(check(channel(), holding(roles.alumni), 'post')).toBe(true);
      expect(check(channel(), holding(roles.alumni), 'thread')).toBe(true);
      expect(
        check(channel(), holding(roles.alumni, roles.brother), 'post'),
      ).toBe(true);
    });

    it('refuses alumni only where the channel says so', () => {
      const membersOnlyPosting = channel({
        who_can_post: [`tier:${MEMBERS_TIER}`],
      });
      expect(check(membersOnlyPosting, holding(roles.alumni))).toBe(true);
      expect(check(membersOnlyPosting, holding(roles.alumni), 'post')).toBe(
        false,
      );
      const membersOnly = channel({
        type: 'ROLE_GATED',
        who_can_see: [`tier:${MEMBERS_TIER}`],
      });
      expect(check(membersOnly, holding(roles.alumni))).toBe(false);
    });

    it('lets alumni post in a private channel they are in', () => {
      expect(
        check(
          channel({ type: 'PRIVATE', member_ids: ['user-1'] }),
          holding(roles.alumni),
          'post',
        ),
      ).toBe(true);
    });
  });
});

describe('listsNameGroups (#4076)', () => {
  it.each([
    [['group:g1'], null, true],
    [null, ['role:r', 'group:g1'], true],
    [['role:r', 'tier:t'], ['role:r'], false],
    [null, null, false],
  ])('see %j, post %j: %s', (who_can_see, who_can_post, named) => {
    expect(listsNameGroups({ who_can_see, who_can_post })).toBe(named);
  });
});

describe('channelAllowsThreads', () => {
  it('allows channels and group DMs, read-only ones included', () => {
    expect(channelAllowsThreads({ type: 'PUBLIC' })).toBe(true);
    expect(channelAllowsThreads({ type: 'GROUP_DM' })).toBe(true);
  });

  it('refuses a 1:1 DM, one between chapters too, and the audit log', () => {
    expect(channelAllowsThreads({ type: 'DM' })).toBe(false);
    expect(channelAllowsThreads({ type: 'SHARED_DM' })).toBe(false);
    expect(channelAllowsThreads({ type: 'PUBLIC', is_audit_log: true })).toBe(
      false,
    );
  });
});

describe('a channel between chapters', () => {
  const seat = (council: boolean, since: string | null = null) => ({
    chapter_id: 'chapter-1',
    since,
    council,
    closed: false,
    texts_left: null,
  });
  const direct = (over: Partial<ChannelSeat> = {}) =>
    ({ type: 'SHARED_DM', seat: { ...seat(false), ...over } }) as const;
  const job = { type: 'COUNCIL_JOB', seat: seat(false) } as const;
  const news = { type: 'COUNCIL_ANNOUNCEMENTS', seat: seat(false) } as const;

  // No permission opens one, so the ordinary rule must never say yes.
  it.each(['COUNCIL_JOB', 'COUNCIL_ANNOUNCEMENTS', 'SHARED_DM'])(
    'no holder reads a %s by the ordinary rule, "*" included',
    (type) => {
      const wildcard = accessHolderFromRoles([roles.president]);
      expect(
        canAccessChannel({
          channel: channel({ type }),
          userId: 'user-1',
          isChapterMember: true,
          holder: wildcard,
        }),
      ).toBe(false);
    },
  );

  it.each(['read', 'post', 'thread', 'react', 'vote', 'delete'] as const)(
    "lets a chapter's officer %s in their job's channel",
    (operation) => {
      expect(sharedChannelRefusal(job, operation, false)).toBeNull();
    },
  );

  it.each([
    ['post', true],
    ['thread', true],
    ['react', false],
    ['vote', false],
    ['read', false],
  ] as const)(
    "announcements: a chapter's officer's %s is refused: %s",
    (operation, refused) => {
      expect(sharedChannelRefusal(news, operation, false) !== null).toBe(
        refused,
      );
      expect(
        sharedChannelRefusal({ ...news, seat: seat(true) }, operation, false),
      ).toBeNull();
    },
  );

  it.each([
    ['post', true],
    ['thread', true],
    ['react', true],
    ['vote', false],
    ['delete', false],
    ['read', false],
  ] as const)('while stopped, %s is refused: %s', (operation, refused) => {
    const refusal = sharedChannelRefusal(job, operation, true);
    expect(refusal !== null).toBe(refused);
    if (refusal) {
      expect(refusal.body).toMatchObject({ code: 'chat.shared_stopped' });
    }
  });

  it.each(['pin', 'flag'] as const)('has no %s', (operation) => {
    expect(sharedChannelRefusal(job, operation, false)?.kind).toBe('not_found');
    expect(sharedChannelRefusal(direct(), operation, false)?.kind).toBe(
      'not_found',
    );
  });

  it('lets two people do in theirs what a job channel lets them', () => {
    for (const operation of [
      'read',
      'post',
      'react',
      'vote',
      'delete',
    ] as const) {
      expect(sharedChannelRefusal(direct(), operation, false)).toBeNull();
    }
  });

  it.each([
    ['post', true],
    ['thread', true],
    ['react', true],
    ['vote', true],
    ['delete', false],
    ['read', false],
  ] as const)(
    'with nobody there to read it, %s is refused: %s',
    (operation, refused) => {
      const closed = direct({ closed: true });
      const refusal = sharedChannelRefusal(closed, operation, false);
      expect(refusal !== null).toBe(refused);
      if (refusal) {
        expect(refusal.body).toMatchObject({ code: 'chat.shared_closed' });
      }
    },
  );

  it('says a stop before it says nobody is there', () => {
    expect(
      sharedChannelRefusal(direct({ closed: true }), 'post', true)?.body,
    ).toMatchObject({ code: 'chat.shared_stopped' });
  });

  // An edit is a post too, and a third text sent again must reach the check
  // that finds it already stored.
  it("doesn't count texts, which the database does as it stores one", () => {
    expect(
      sharedChannelRefusal(direct({ texts_left: 0 }), 'post', false),
    ).toBeNull();
  });

  it('nobody runs one, whatever the seat says', () => {
    const channelOf = (over: object) =>
      ({ ...direct(), seat: { ...seat(false), ...over } }) as never;
    expect(chapterRunsChannel(channelOf({ council: false }))).toBe(false);
    expect(chapterRunsChannel(channelOf({ council: null }))).toBe(false);
  });

  it('shows what began at or after the seat did, a reply by its thread', () => {
    const since = '2026-12-10T00:00:00.000Z';
    const mine = { ...job, seat: seat(false, since) };
    const before = { created_at: '2026-12-09T00:00:00.000Z' };
    const after = { created_at: '2026-12-11T00:00:00.000Z' };

    // The two ways a Postgres and a JavaScript clock write one instant.
    expect(channelShows(mine, '2026-12-10T00:00:00+00:00')).toBe(true);
    expect(channelShows(mine, messageBegan(after, null))).toBe(true);
    expect(channelShows(mine, messageBegan(before, null))).toBe(false);
    expect(channelShows(mine, messageBegan(after, before))).toBe(false);
    expect(channelShows(job, messageBegan(before, null))).toBe(true);
  });
});
