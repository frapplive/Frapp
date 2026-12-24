import {
  COUNCIL_PASS_MS,
  councilCodeKind,
  councilLiveCode,
  councilPictureCode,
  mintCouncilPass,
  verifyCouncilPass,
} from './council-check-in-code';

const SECRET = 'test-secret';
const NOW = Date.parse('2027-02-03T00:00:10Z');

describe('council event codes', () => {
  it('a live code works now and just after it changes, then no more', () => {
    const { token, rotatesInMs } = councilLiveCode('event-1', SECRET, NOW);
    expect(rotatesInMs).toBe(20_000);
    const kind = (later: number, event = 'event-1') =>
      councilCodeKind(token, event, SECRET, NOW + later);
    expect(kind(0)).toBe('live');
    expect(kind(30_000)).toBe('live');
    expect(kind(60_000)).toBeNull();
    expect(kind(0, 'event-2')).toBeNull();
  });

  it("a picture's code doesn't change, and is its own event's", () => {
    const token = councilPictureCode('event-1', SECRET);
    expect(councilCodeKind(token, 'event-1', SECRET, NOW + 1e9)).toBe(
      'picture',
    );
    expect(councilCodeKind(token, 'event-2', SECRET, NOW)).toBeNull();
  });

  it('a pass lasts ten minutes, for one event, and its time is signed', () => {
    const pass = mintCouncilPass('event-1', SECRET, NOW);
    const good = (value: string, event: string, at: number) =>
      verifyCouncilPass(value, event, SECRET, at);
    expect(good(pass, 'event-1', NOW + COUNCIL_PASS_MS - 1)).toBe(true);
    expect(good(pass, 'event-1', NOW + COUNCIL_PASS_MS)).toBe(false);
    expect(good(pass, 'event-2', NOW)).toBe(false);
    const later = `${NOW + 1e9}.${pass.split('.')[1]}`;
    expect(good(later, 'event-1', NOW)).toBe(false);
    expect(good('nonsense', 'event-1', NOW)).toBe(false);
  });

  it('a pass is no code, and a code is no pass', () => {
    const pass = mintCouncilPass('event-1', SECRET, NOW);
    expect(councilCodeKind(pass, 'event-1', SECRET, NOW)).toBeNull();
    const { token } = councilLiveCode('event-1', SECRET, NOW);
    expect(verifyCouncilPass(token, 'event-1', SECRET, NOW)).toBe(false);
  });
});
