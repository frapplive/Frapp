import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MarkAttendanceHereDto, SetAttendanceMarkDto } from './attendance.dto';

const ID = '0a000000-0000-4000-8000-000000000001';

async function problems<T extends object>(
  dto: new () => T,
  body: unknown,
): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, body));
  return errors.map((error) => error.property);
}

describe('SetAttendanceMarkDto', () => {
  it.each(['PRESENT', 'LATE', 'EXCUSED', null])(
    'accepts %s',
    async (status) => {
      await expect(problems(SetAttendanceMarkDto, { status })).resolves.toEqual(
        [],
      );
    },
  );

  // A body that forgot the field must never be read as "clear": a clear
  // deletes the row and takes the member's points back.
  it('refuses a body with no status', async () => {
    await expect(problems(SetAttendanceMarkDto, {})).resolves.toEqual([
      'status',
    ]);
  });

  it.each(['ABSENT', 'here', '', 0, false])(
    'refuses %p: the organizer sets three marks, and absent is not one',
    async (status) => {
      await expect(problems(SetAttendanceMarkDto, { status })).resolves.toEqual(
        ['status'],
      );
    },
  );
});

describe('MarkAttendanceHereDto', () => {
  it('accepts one to 500 member ids', async () => {
    await expect(
      problems(MarkAttendanceHereDto, { user_ids: [ID] }),
    ).resolves.toEqual([]);
    await expect(
      problems(MarkAttendanceHereDto, { user_ids: Array(500).fill(ID) }),
    ).resolves.toEqual([]);
  });

  it.each([
    ['an empty list', []],
    [
      'more than 500, one transaction writing a row and a ledger entry each',
      Array(501).fill(ID),
    ],
    ['an id that is not a uuid', [ID, 'ben']],
    ['no list', undefined],
    ['a bare id', ID],
  ])('refuses %s', async (_what, user_ids) => {
    await expect(
      problems(MarkAttendanceHereDto, { user_ids }),
    ).resolves.toEqual(['user_ids']);
  });
});
