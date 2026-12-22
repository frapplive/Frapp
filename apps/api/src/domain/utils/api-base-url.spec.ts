import { apiBaseUrl } from './api-base-url';

describe('apiBaseUrl', () => {
  it.each([
    ['https://api.example.test', 'https://api.example.test'],
    ['https://api.example.test/v1', 'https://api.example.test'],
    ['https://api.example.test/v1//', 'https://api.example.test'],
    // A genuine mount prefix survives, as it does in the SDK's rule.
    ['https://host.example.test/api/v1', 'https://host.example.test/api'],
    // Only a whole trailing segment: `/v10` is not `/v1`.
    ['https://api.example.test/v10', 'https://api.example.test/v10'],
  ])('%s → %s', (input, expected) => {
    expect(apiBaseUrl(input)).toBe(expected);
  });

  it.each([undefined, '', '   ', '/v1'])('%p → null', (input) => {
    expect(apiBaseUrl(input)).toBeNull();
  });
});
