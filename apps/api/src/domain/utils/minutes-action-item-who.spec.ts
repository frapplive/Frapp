import type { MeetingActionItem } from '@repo/validation';
import {
  actionItemNamedMembers,
  actionItemWho,
  keepActionItemWho,
  namedActionItems,
  normalizedActionItemWho,
} from './minutes-action-item-who';
import { actionItemKey } from './minutes-task-proposals';

const JAKE = '33333333-3333-4333-8333-333333333333';
const SAM = '44444444-4444-4444-8444-444444444444';

const item = (
  text: string,
  over: Partial<MeetingActionItem> = {},
): MeetingActionItem => ({
  text,
  owner_user_id: null,
  due_date: null,
  ...over,
});

describe('actionItemWho', () => {
  it('reads one member, several, everyone invited, or nobody', () => {
    expect(actionItemWho(item('a', { owner_user_id: JAKE }))).toEqual({
      kind: 'members',
      userIds: [JAKE],
    });
    expect(actionItemWho(item('a', { assignee_ids: [JAKE, SAM] }))).toEqual({
      kind: 'members',
      userIds: [JAKE, SAM],
    });
    expect(actionItemWho(item('a', { audience: 'invited' }))).toEqual({
      kind: 'invited',
    });
    expect(actionItemWho(item('a'))).toBeNull();
    expect(
      actionItemWho(item('a', { assignee_ids: null, audience: null })),
    ).toBeNull();
  });

  it('lists every member an item names, for the membership check', () => {
    expect(
      actionItemNamedMembers(item('a', { assignee_ids: [JAKE, SAM] })),
    ).toEqual([JAKE, SAM]);
    expect(actionItemNamedMembers(item('a', { owner_user_id: JAKE }))).toEqual([
      JAKE,
    ]);
    expect(actionItemNamedMembers(item('a', { audience: 'invited' }))).toEqual(
      [],
    );
  });
});

describe('normalizedActionItemWho', () => {
  it('stores a list of one as the owner, and the same member twice once', () => {
    expect(
      normalizedActionItemWho(item('a', { assignee_ids: [JAKE, JAKE] })),
    ).toEqual(item('a', { owner_user_id: JAKE }));
    expect(
      normalizedActionItemWho(item('a', { assignee_ids: [JAKE, SAM, JAKE] })),
    ).toEqual(item('a', { assignee_ids: [JAKE, SAM] }));
  });

  it('leaves an empty list or audience off, and keeps the rest of the item', () => {
    expect(
      normalizedActionItemWho(
        item('a', { assignee_ids: [], audience: null, details: 'Why.' }),
      ),
    ).toEqual(item('a', { details: 'Why.' }));
    expect(
      normalizedActionItemWho(
        item('a', { audience: 'invited', assignee_ids: null }),
      ),
    ).toEqual(item('a', { audience: 'invited' }));
  });

  it('lets an owner win over a wider who sent beside it, as an editor that spreads what it read sends a pick of one member', () => {
    expect(
      normalizedActionItemWho(
        item('a', { owner_user_id: JAKE, audience: 'invited' }),
      ),
    ).toEqual(item('a', { owner_user_id: JAKE }));
    expect(
      normalizedActionItemWho(
        item('a', { owner_user_id: JAKE, assignee_ids: [SAM, JAKE] }),
      ),
    ).toEqual(item('a', { owner_user_id: JAKE }));
  });

  it('refuses several members and everyone invited together', () => {
    expect(
      normalizedActionItemWho(
        item('a', { assignee_ids: [JAKE, SAM], audience: 'invited' }),
      ),
    ).toBeNull();
  });
});

describe('keepActionItemWho: a save from a build that sends the owner alone', () => {
  const stored = [
    item('Sweep the porch', { assignee_ids: [JAKE, SAM] }),
    item('Submit your housing form', { audience: 'invited' }),
    item('Order shirts'),
  ];

  it('keeps the stored who of an item sent with the same words and no owner', () => {
    expect(
      keepActionItemWho(
        [
          item('Submit your housing form.'),
          item('sweep the porch', { due_date: '2026-12-04' }),
          item('Order shirts'),
        ],
        stored,
      ),
    ).toEqual([
      item('Submit your housing form.', { audience: 'invited' }),
      item('sweep the porch', {
        due_date: '2026-12-04',
        assignee_ids: [JAKE, SAM],
      }),
      item('Order shirts'),
    ]);
  });

  it('lets an owner named there replace it', () => {
    expect(
      keepActionItemWho(
        [item('Sweep the porch', { owner_user_id: JAKE })],
        stored,
      ),
    ).toEqual([item('Sweep the porch', { owner_user_id: JAKE })]);
  });

  it('takes a null as the answer of a build that knows the fields', () => {
    const cleared = item('Submit your housing form', { audience: null });
    expect(keepActionItemWho([cleared], stored)).toEqual([cleared]);
    const none = item('Sweep the porch', { assignee_ids: null });
    expect(keepActionItemWho([none], stored)).toEqual([none]);
  });

  it('gives a reworded item nothing', () => {
    expect(keepActionItemWho([item('Sweep both porches')], stored)).toEqual([
      item('Sweep both porches'),
    ]);
  });
});

describe('namedActionItems', () => {
  it('returns the items that name someone, once each, in order', () => {
    const items = [
      item('Book the bus', { owner_user_id: JAKE }),
      item('Order shirts'),
      item('book the bus.', { owner_user_id: SAM }),
      item('...', { owner_user_id: SAM }),
      item('Submit your form', { audience: 'invited' }),
    ];
    expect(namedActionItems(items)).toEqual([
      {
        key: actionItemKey('Book the bus'),
        item: items[0],
        who: { kind: 'members', userIds: [JAKE] },
      },
      {
        key: actionItemKey('Submit your form'),
        item: items[4],
        who: { kind: 'invited' },
      },
    ]);
  });

  it('makes the task from the first of two same-worded items that names someone', () => {
    const items = [
      item('Book the bus'),
      item('Book the bus', { owner_user_id: JAKE }),
    ];
    expect(namedActionItems(items)).toEqual([
      {
        key: actionItemKey('Book the bus'),
        item: items[1],
        who: { kind: 'members', userIds: [JAKE] },
      },
    ]);
  });
});
