import { freeMonthsRule, validateFreeMonthsEnv } from './free-months-config';

// Made-up numbers: the real ones are private.
describe('FREE_MONTHS_RULE', () => {
  it('reads three numbers, with spaces around the commas', () => {
    expect(freeMonthsRule({ FREE_MONTHS_RULE: ' 3, 4,6 ' })).toEqual({
      members: 3,
      weeks: 4,
      yearly: 6,
    });
  });

  it('is off when unset, and boots', () => {
    expect(freeMonthsRule({})).toBeNull();
    expect(validateFreeMonthsEnv({})).toEqual([]);
  });

  it('refuses anything else, without repeating it', () => {
    const env = { FREE_MONTHS_RULE: '3,many,987' };
    const [problem] = validateFreeMonthsEnv(env);
    expect(problem).toContain('FREE_MONTHS_RULE');
    expect(problem).not.toContain('987');
    expect(freeMonthsRule(env)).toBeNull();
  });
});
