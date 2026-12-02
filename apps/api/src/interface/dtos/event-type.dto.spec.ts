import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import { EVENT_TYPE_COLOR_KEYS, EVENT_TYPE_HUES } from '@repo/validation';
import { CreateEventTypeDto, UpdateEventTypeDto } from './event-type.dto';

// The new look's colour (#6449): a key from a fixed eight, on both writes.
// A type always carries one, so unlike the legacy hue beside it (`color`)
// null is refused, not a way to clear it.
const colorKeyErrors = async (
  cls: ClassConstructor<object>,
  body: Record<string, unknown>,
) =>
  (await validate(plainToInstance(cls, { name: 'Formal', ...body }))).filter(
    (e) => e.property === 'color_key',
  );

describe.each([
  ['CreateEventTypeDto', CreateEventTypeDto],
  ['UpdateEventTypeDto', UpdateEventTypeDto],
] as const)('%s color_key', (_name, cls) => {
  it.each(EVENT_TYPE_COLOR_KEYS)('accepts %s', async (key) => {
    expect(await colorKeyErrors(cls, { color_key: key })).toHaveLength(0);
  });

  it('may be left out', async () => {
    expect(await colorKeyErrors(cls, {})).toHaveLength(0);
  });

  it.each([
    ['null', null],
    ['a key of another case', 'Amber'],
    ['a name off the list', 'periwinkle'],
    ['a legacy hue', EVENT_TYPE_HUES[0]],
    ['a token value', '#f2c063'],
    ['an empty string', ''],
    ['a number', 3],
  ])('refuses %s', async (_label, value) => {
    expect(await colorKeyErrors(cls, { color_key: value })).toHaveLength(1);
  });

  it('still takes the legacy hue beside it', async () => {
    const errors = await validate(
      plainToInstance(cls, {
        name: 'Formal',
        color: EVENT_TYPE_HUES[0],
        color_key: 'teal',
      }),
    );
    expect(errors).toHaveLength(0);
  });
});
