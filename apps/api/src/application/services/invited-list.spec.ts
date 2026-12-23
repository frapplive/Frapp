import {
  INVITED_RECENT_DAYS,
  buildInvitedList,
  invitedListUserIds,
  nameInvitedList,
  type ListedInvite,
} from './invited-list';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (days: number) => new Date(NOW.getTime() + days * DAY).toISOString();

const COLE = 'user-cole';
const ME = 'user-me';
const GRANT = 'user-grant';
const DYLAN = 'user-dylan';

const invite = (overrides: Partial<ListedInvite> = {}): ListedInvite => ({
  id: 'inv-1',
  token: 'token-1',
  chapter_id: 'ch-1',
  role: 'New Member',
  role_id: null,
  extra_role_ids: [],
  extra_roles: [],
  expires_at: at(6),
  created_by: ME,
  used_at: null,
  created_at: at(-1),
  email: 'owen.reid@example.edu',
  revoked_at: null,
  email_failed_at: null,
  reusable: false,
  rush_candidate_id: null,
  ...overrides,
});

const member = (userId: string, inviteId: string | null, joined: string) => ({
  user_id: userId,
  joined_via_invite_id: inviteId,
  created_at: joined,
});

const names = new Map([
  [COLE, 'Cole Hartman'],
  [ME, 'Elias Brandt'],
  [GRANT, 'Grant Pruitt'],
  [DYLAN, 'Dylan Frost'],
]);

const build = (
  invites: ListedInvite[],
  members: ReturnType<typeof member>[] = [],
) => nameInvitedList(buildInvitedList({ invites, members, now: NOW }), names);

describe('buildInvitedList', () => {
  describe('waiting', () => {
    it('lists what is still joinable, newest first, with who sent it', () => {
      const { waiting, recent } = build([
        invite({ id: 'older', created_at: at(-3), created_by: COLE }),
        invite({ id: 'newer', created_at: at(-1) }),
      ]);
      expect(
        waiting.map((row) => [row.id, row.status, row.invited_by_name]),
      ).toEqual([
        ['newer', 'pending', 'Elias Brandt'],
        ['older', 'pending', 'Cole Hartman'],
      ]);
      expect(recent).toEqual([]);
    });

    it('holds a live chapter link, with how many joined with it', () => {
      const link = invite({
        id: 'link',
        email: null,
        reusable: true,
        created_by: COLE,
      });
      const { waiting } = build(
        [link],
        [member(GRANT, 'link', at(-2)), member(DYLAN, 'link', at(-40))],
      );
      expect(waiting).toEqual([
        expect.objectContaining({
          id: 'link',
          reusable: true,
          email: null,
          status: 'pending',
          use_count: 2,
          joined_user_id: null,
        }),
      ]);
    });

    it('carries the token and role a join link and its row are built from', () => {
      const [row] = build([invite()]).waiting;
      expect(row).toMatchObject({
        token: 'token-1',
        role: 'New Member',
        email: 'owen.reid@example.edu',
        joined_at: null,
        joined_name: null,
        use_count: 0,
      });
    });

    it('names nobody when the sender can no longer be resolved', () => {
      const [row] = build([invite({ created_by: 'user-gone' })]).waiting;
      expect(row.invited_by_name).toBe('');
    });
  });

  describe('recent', () => {
    it('lists who joined, by when they joined, with who invited them', () => {
      const { recent, waiting } = build(
        [
          invite({ id: 'a', used_at: at(-4), created_by: COLE }),
          invite({ id: 'b', used_at: at(-5), created_by: COLE }),
        ],
        [member(GRANT, 'a', at(-4)), member(DYLAN, 'b', at(-5))],
      );
      expect(waiting).toEqual([]);
      expect(
        recent.map((row) => [
          row.status,
          row.joined_name,
          row.joined_at,
          row.invited_by_name,
        ]),
      ).toEqual([
        ['joined', 'Grant Pruitt', at(-4), 'Cole Hartman'],
        ['joined', 'Dylan Frost', at(-5), 'Cole Hartman'],
      ]);
    });

    it('gives each person who joined with a chapter link their own row, and still lists the link', () => {
      const link = invite({ id: 'link', email: null, reusable: true });
      const { waiting, recent } = build(
        [link],
        [member(GRANT, 'link', at(-1)), member(DYLAN, 'link', at(-2))],
      );
      expect(waiting.map((row) => row.id)).toEqual(['link']);
      expect(recent.map((row) => [row.id, row.joined_user_id])).toEqual([
        ['link', GRANT],
        ['link', DYLAN],
      ]);
    });

    it('lists an invite that ran out, by when it ran out', () => {
      const { recent, waiting } = build([
        invite({ id: 'ran-out', expires_at: at(-10) }),
      ]);
      expect(waiting).toEqual([]);
      expect(recent).toEqual([
        expect.objectContaining({
          id: 'ran-out',
          status: 'expired',
          expires_at: at(-10),
          joined_at: null,
        }),
      ]);
    });

    it('still lists a join nobody here is tied to, without a name', () => {
      // Before joins were tied to their invite, or the member was removed.
      const { recent } = build([invite({ used_at: at(-3) })]);
      expect(recent).toEqual([
        expect.objectContaining({
          status: 'joined',
          joined_user_id: null,
          joined_name: null,
          joined_at: at(-3),
          use_count: 0,
        }),
      ]);
    });

    it('drops what is older than two weeks, to the day', () => {
      const inside = -(INVITED_RECENT_DAYS - 1);
      const outside = -(INVITED_RECENT_DAYS + 1);
      const { recent } = build(
        [
          invite({ id: 'joined-in', used_at: at(inside) }),
          invite({ id: 'joined-out', used_at: at(outside) }),
          invite({ id: 'expired-in', expires_at: at(inside) }),
          invite({ id: 'expired-out', expires_at: at(outside) }),
          invite({ id: 'link', email: null, reusable: true }),
        ],
        [
          member(GRANT, 'joined-in', at(inside)),
          member(DYLAN, 'joined-out', at(outside)),
          member('user-old', 'link', at(outside)),
        ],
      );
      expect(recent.map((row) => row.id).sort()).toEqual([
        'expired-in',
        'joined-in',
      ]);
    });

    it('orders joins and run-outs together, the most recent first', () => {
      const { recent } = build(
        [
          invite({ id: 'expired', expires_at: at(-2) }),
          invite({ id: 'joined-early', used_at: at(-6) }),
          invite({ id: 'joined-late', used_at: at(-1) }),
        ],
        [
          member(GRANT, 'joined-early', at(-6)),
          member(DYLAN, 'joined-late', at(-1)),
        ],
      );
      expect(recent.map((row) => row.id)).toEqual([
        'joined-late',
        'expired',
        'joined-early',
      ]);
    });
  });

  describe('a revoked invite', () => {
    const revoked = { revoked_at: at(-1), used_at: at(-1) };

    it('is forgotten, whenever it was taken back, and is never read as a join', () => {
      expect(build([invite({ id: 'taken-back', ...revoked })])).toEqual({
        waiting: [],
        recent: [],
      });
    });

    it('keeps the people who joined with a chapter link since replaced or turned off', () => {
      // Replacing a link revokes the old one; the joins still happened.
      const { waiting, recent } = build(
        [
          invite({
            id: 'old-link',
            reusable: true,
            email: null,
            created_by: COLE,
            ...revoked,
          }),
        ],
        [member(GRANT, 'old-link', at(-3)), member(DYLAN, 'old-link', at(-2))],
      );
      expect(waiting).toEqual([]);
      expect(
        recent.map((row) => [row.status, row.joined_name, row.invited_by_name]),
      ).toEqual([
        ['joined', 'Dylan Frost', 'Cole Hartman'],
        ['joined', 'Grant Pruitt', 'Cole Hartman'],
      ]);
    });
  });

  it('still lists a join that landed while the list was being read', () => {
    // `now` is read before the rows are, and the database clock may lead.
    const justAfter = new Date(NOW.getTime() + 5_000).toISOString();
    const { recent, waiting } = build(
      [invite({ used_at: justAfter })],
      [member(GRANT, 'inv-1', justAfter)],
    );
    expect(waiting).toEqual([]);
    expect(recent.map((row) => row.joined_name)).toEqual(['Grant Pruitt']);
  });

  it("ignores members who joined with an invite that isn't listed", () => {
    expect(build([invite()], [member(GRANT, 'someone-elses', at(-1))])).toEqual(
      { waiting: [expect.objectContaining({ use_count: 0 })], recent: [] },
    );
  });
});

describe('extra roles (#8315)', () => {
  it("carries each row's other roles as the lists named them", () => {
    const { waiting } = build([
      invite({ extra_role_ids: ['r-1'], extra_roles: ['Photographer'] }),
    ]);
    expect(waiting[0]).toMatchObject({
      role: 'New Member',
      extra_roles: ['Photographer'],
    });
  });
});

describe('invitedListUserIds', () => {
  it('names the senders and joiners on the list, once, and nobody who fell off it', () => {
    const list = buildInvitedList({
      invites: [
        invite({ id: 'waiting', created_by: COLE }),
        invite({ id: 'link', reusable: true, email: null }),
      ],
      members: [
        member(GRANT, 'link', at(-1)),
        // Joined long ago: counted on the link, not listed, not looked up.
        member(DYLAN, 'link', at(-90)),
        member('user-unlisted', 'someone-elses', at(-1)),
      ],
      now: NOW,
    });
    expect(invitedListUserIds(list).sort()).toEqual([COLE, GRANT, ME].sort());
    expect(list.waiting.find((row) => row.id === 'link')?.use_count).toBe(2);
  });
});

describe('nameInvitedList', () => {
  it('leaves a name it was not given empty, and a row with no joiner unnamed', () => {
    const list = buildInvitedList({
      invites: [invite({ created_by: 'user-gone' })],
      members: [],
      now: NOW,
    });
    expect(nameInvitedList(list, new Map()).waiting[0]).toMatchObject({
      invited_by_name: '',
      joined_name: null,
    });
  });
});
