import { SuggestionController } from './suggestion.controller';

describe('SuggestionController', () => {
  const proto = SuggestionController.prototype;

  // Each one emails Frapp's team, and deleting a suggestion gives back its
  // place in the board's own ten a day (`ThrottleTeamMail`).
  it.each(['post', 'report'] as const)('holds %s to 20 a day', (route) => {
    expect(Reflect.getMetadata('THROTTLER:LIMIT' + 'write', proto[route])).toBe(
      20,
    );
    expect(Reflect.getMetadata('THROTTLER:TTL' + 'write', proto[route])).toBe(
      24 * 60 * 60_000,
    );
  });
});
