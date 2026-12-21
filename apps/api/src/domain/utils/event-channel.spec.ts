import {
  channelAudienceKey,
  channelOfEvent,
  eventAudienceKey,
  nextMeetingByChannel,
} from './event-channel';

const R1 = '11111111-1111-4111-8111-111111111111';
const R2 = '22222222-2222-4222-8222-222222222222';
const R3 = '33333333-3333-4333-8333-333333333333';
const TIER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const GROUP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const U1 = 'c1111111-1111-4111-8111-111111111111';
const U2 = 'c2222222-2222-4222-8222-222222222222';

const roles = [
  { id: R1, tier_id: TIER },
  { id: R2, tier_id: TIER },
  { id: R3, tier_id: null },
];

const event = (over: Record<string, unknown> = {}) => ({
  required_role_ids: [] as string[],
  optional_role_ids: [] as string[],
  required_user_ids: [] as string[],
  optional_user_ids: [] as string[],
  excluded_user_ids: [] as string[],
  others_invited: false as boolean | null,
  shows_in_channel_id: null as string | null,
  start_time: '2026-12-12T23:30:00Z',
  end_time: '2026-12-13T00:30:00Z',
  ...over,
});

const channel = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  type: 'ROLE_GATED' as const,
  who_can_see: null as string[] | null,
  member_ids: null as string[] | null,
  ...over,
});

describe('the same people rule (#7689)', () => {
  it('reads an event by its invited roles, required and optional together', () => {
    expect(
      eventAudienceKey(
        event({ required_role_ids: [R2], optional_role_ids: [R1] }),
      ),
    ).toBe(`role:${R1},${R2}`);
  });

  it('gives no audience to an event open to everyone else', () => {
    expect(
      eventAudienceKey(
        event({ required_role_ids: [R1], others_invited: true }),
      ),
    ).toBeNull();
    // A row from before the column with no roles invites everyone.
    expect(eventAudienceKey(event({ others_invited: null }))).toBeNull();
  });

  it('gives no audience when roles and named people are mixed', () => {
    expect(
      eventAudienceKey(
        event({ required_role_ids: [R1], optional_user_ids: [U1] }),
      ),
    ).toBeNull();
    expect(
      eventAudienceKey(
        event({ required_role_ids: [R1], excluded_user_ids: [U1] }),
      ),
    ).toBeNull();
  });

  it('reads a channel list with a tier as every role in the tier', () => {
    expect(
      channelAudienceKey(
        channel('c', { who_can_see: [`tier:${TIER}`] }),
        roles,
      ),
    ).toBe(`role:${R1},${R2}`);
  });

  it('cannot compare an open channel, an empty list or a group entry', () => {
    expect(channelAudienceKey(channel('c'), roles)).toBeNull();
    expect(
      channelAudienceKey(channel('c', { who_can_see: [] }), roles),
    ).toBeNull();
    expect(
      channelAudienceKey(
        channel('c', { who_can_see: [`role:${R1}`, `group:${GROUP}`] }),
        roles,
      ),
    ).toBeNull();
    expect(
      channelAudienceKey(
        channel('c', { type: 'DM', member_ids: [U1, U2] }),
        roles,
      ),
    ).toBeNull();
  });

  it('matches the one channel whose readers are the invited roles', () => {
    const channels = [
      channel('open'),
      channel('committee', { who_can_see: [`role:${R3}`] }),
      channel('cabinet', { who_can_see: [`tier:${TIER}`] }),
    ];
    expect(
      channelOfEvent(event({ required_role_ids: [R3] }), channels, roles),
    ).toBe('committee');
    expect(
      channelOfEvent(event({ optional_role_ids: [R1, R2] }), channels, roles),
    ).toBe('cabinet');
    expect(
      channelOfEvent(event({ required_role_ids: [R1] }), channels, roles),
    ).toBeNull();
  });

  it('matches a private channel to an event that names its members', () => {
    const channels = [
      channel('private', { type: 'PRIVATE', member_ids: [U2, U1] }),
    ];
    expect(
      channelOfEvent(
        event({ required_user_ids: [U1], optional_user_ids: [U2] }),
        channels,
        roles,
      ),
    ).toBe('private');
    expect(
      channelOfEvent(event({ required_user_ids: [U1] }), channels, roles),
    ).toBeNull();
  });

  it('matches a people-only channel list and skips a mixed role+user list (#8451)', () => {
    expect(
      channelAudienceKey(
        channel('c', { who_can_see: [`user:${U2}`, `user:${U1}`] }),
        roles,
      ),
    ).toBe(`user:${U1},${U2}`);
    expect(
      channelAudienceKey(
        channel('c', { who_can_see: [`role:${R1}`, `user:${U1}`] }),
        roles,
      ),
    ).toBeNull();
    const channels = [
      channel('people', { who_can_see: [`user:${U2}`, `user:${U1}`] }),
    ];
    expect(
      channelOfEvent(
        event({ required_user_ids: [U1], optional_user_ids: [U2] }),
        channels,
        roles,
      ),
    ).toBe('people');
  });

  it('shows in neither when two channels have the same readers', () => {
    const channels = [
      channel('a', { who_can_see: [`role:${R3}`] }),
      channel('b', { who_can_see: [`role:${R3}`] }),
    ];
    expect(
      channelOfEvent(event({ required_role_ids: [R3] }), channels, roles),
    ).toBeNull();
    // Until an officer picks one.
    expect(
      channelOfEvent(
        event({ required_role_ids: [R3], shows_in_channel_id: 'b' }),
        channels,
        roles,
      ),
    ).toBe('b');
  });

  it('shows a named channel only when the viewer can read it', () => {
    expect(
      channelOfEvent(
        event({ others_invited: true, shows_in_channel_id: 'hidden' }),
        [channel('open')],
        roles,
      ),
    ).toBeNull();
    expect(
      channelOfEvent(
        event({ others_invited: true, shows_in_channel_id: 'open' }),
        [channel('open')],
        roles,
      ),
    ).toBe('open');
  });

  it("keeps each channel's earliest meeting that hasn't ended", () => {
    const channels = [channel('committee', { who_can_see: [`role:${R3}`] })];
    const over = event({
      required_role_ids: [R3],
      start_time: '2026-12-10T23:30:00Z',
      end_time: '2026-12-11T00:30:00Z',
    });
    const running = event({
      required_role_ids: [R3],
      start_time: '2026-12-11T04:00:00Z',
      end_time: '2026-12-11T06:00:00Z',
    });
    const later = event({ required_role_ids: [R3] });
    const next = nextMeetingByChannel(
      [later, over, running],
      channels,
      roles,
      new Date('2026-12-11T05:00:00Z'),
    );
    expect(next.get('committee')).toBe(running);
    expect(next.size).toBe(1);
  });
});
