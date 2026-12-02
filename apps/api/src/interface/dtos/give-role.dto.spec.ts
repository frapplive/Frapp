import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GIVE_ROLE_MEMBERS_MAX } from '@repo/validation';
import { GiveRoleDto } from './member.dto';

// `POST /v1/members/give-role` (#6449): one role, a bounded list of members.
const ROLE = '11111111-1111-4111-8111-111111111111';
const uuid = (n: number) =>
  `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;

const errorsOf = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(GiveRoleDto, body))).map((e) => e.property);

describe('GiveRoleDto', () => {
  it('accepts a role and its members', async () => {
    expect(
      await errorsOf({ role_id: ROLE, member_ids: [uuid(1), uuid(2)] }),
    ).toEqual([]);
  });

  it('accepts as many members as the limit, and no more', async () => {
    const members = (count: number) =>
      Array.from({ length: count }, (_, i) => uuid(i));
    expect(
      await errorsOf({
        role_id: ROLE,
        member_ids: members(GIVE_ROLE_MEMBERS_MAX),
      }),
    ).toEqual([]);
    expect(
      await errorsOf({
        role_id: ROLE,
        member_ids: members(GIVE_ROLE_MEMBERS_MAX + 1),
      }),
    ).toEqual(['member_ids']);
  });

  it.each([
    ['no members', { role_id: ROLE, member_ids: [] }, ['member_ids']],
    ['members left out', { role_id: ROLE }, ['member_ids']],
    [
      'a member id that is not a uuid',
      { role_id: ROLE, member_ids: ['member-1'] },
      ['member_ids'],
    ],
    [
      'members not in a list',
      { role_id: ROLE, member_ids: uuid(1) },
      ['member_ids'],
    ],
    [
      'a role name, not its id',
      { role_id: 'Actives', member_ids: [uuid(1)] },
      ['role_id'],
    ],
    ['no role', { member_ids: [uuid(1)] }, ['role_id']],
  ])('refuses %s', async (_label, body, expected) => {
    expect(await errorsOf(body)).toEqual(expected);
  });
});
