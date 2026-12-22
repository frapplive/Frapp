import { ReleaseRingService } from './release-ring.service';
import type { ReleaseRingParts } from '#domain/entities/release-ring.entity';

// Who gets which default is `release_ring_of`'s SQL, proven in
// scripts/pglite/tiers/release-rings.mjs. This is what the API makes of it.
const ringFrom = (parts: ReleaseRingParts | null) =>
  new ReleaseRingService({ partsOf: () => Promise.resolve(parts) }).ringOf(
    'user-1',
  );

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
    });
    await expect(failing.ringOf('user-1')).rejects.toThrow('down');
  });
});
