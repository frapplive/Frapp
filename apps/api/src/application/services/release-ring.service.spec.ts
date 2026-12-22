import { ReleaseRingService } from './release-ring.service';
import type { ReleaseRingParts } from '#domain/entities/release-ring.entity';

// Who gets which default is `release_ring_of`'s SQL, proven in
// scripts/pglite/tiers/release-rings.mjs. This is what the API makes of it.
const setOwn = jest.fn(() => Promise.resolve());
const service = (parts: ReleaseRingParts | null) =>
  new ReleaseRingService({ partsOf: () => Promise.resolve(parts), setOwn });
const ringFrom = (parts: ReleaseRingParts | null) =>
  service(parts).ringOf('user-1');

describe('ReleaseRingService', () => {
  it.each([
    ['follows the default', { own_ring: null, default_ring: 'beta' }, 'beta'],
    [
      "puts a person's own beta over a stable default",
      { own_ring: 'beta', default_ring: 'stable' },
      'beta',
    ],
    [
      "puts a person's own stable over a beta default",
      { own_ring: 'stable', default_ring: 'beta' },
      'stable',
    ],
    [
      'reads an unknown ring as stable, not as the default',
      { own_ring: 'alpha', default_ring: 'beta' },
      'stable',
    ],
    [
      'reads an empty answer as stable',
      { own_ring: null, default_ring: null },
      'stable',
    ],
    ['reads no answer as stable', null, 'stable'],
  ])('%s', async (_name, parts, ring) => {
    await expect(ringFrom(parts)).resolves.toEqual({ ring });
  });

  it('leaves a failed read to fail, so the app falls back by itself', async () => {
    const failing = new ReleaseRingService({
      partsOf: () => Promise.reject(new Error('down')),
      setOwn,
    });
    await expect(failing.ringOf('user-1')).rejects.toThrow('down');
  });

  it.each([
    ['stores beta over a stable default', 'stable', 'beta', 'beta'],
    ['stores stable over a beta default', 'beta', 'stable', 'stable'],
    ['clears their own ring when it is their default', 'beta', 'beta', null],
    ['treats a missing default as stable', null, 'stable', null],
  ] as const)('%s', async (_name, default_ring, ring, stored) => {
    await service({ own_ring: 'beta', default_ring }).setRingOf(
      'user-1',
      ring,
      'officer-1',
    );
    expect(setOwn).toHaveBeenLastCalledWith('user-1', stored, 'officer-1');
  });
});
