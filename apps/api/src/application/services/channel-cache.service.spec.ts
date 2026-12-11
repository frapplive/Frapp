import {
  ChannelCacheService,
  type CachedChannelRow,
} from './channel-cache.service';

describe('ChannelCacheService', () => {
  let service: ChannelCacheService;

  const row: CachedChannelRow = {
    id: 'ch-1',
    chapter_id: 'chap-1',
    name: 'general',
    is_read_only: false,
    type: 'PUBLIC',
    member_ids: null,
    who_can_see: null,
    who_can_post: null,
    default_notification_level: null,
  };

  beforeEach(() => {
    service = new ChannelCacheService();
  });

  it('returns null for a channel that was never cached', () => {
    expect(service.get('ch-1')).toBeNull();
  });

  it('caches and returns a row set at the current epoch', () => {
    service.set('ch-1', row, service.getEpoch('ch-1'));
    expect(service.get('ch-1')).toEqual(row);
  });

  it('evicts a cached row on invalidate', () => {
    service.set('ch-1', row, service.getEpoch('ch-1'));
    service.invalidate('ch-1');
    expect(service.get('ch-1')).toBeNull();
  });

  // #988: `updateChannel` calls `invalidate` right after its write commits.
  // A push-worker read that began *before* that write can still resolve
  // after it — an in-flight SELECT racing an UPDATE — and a `set()` with no
  // fencing would silently re-cache the pre-write row, restoring the
  // staleness window `invalidate` exists to close.
  it('discards a set() whose epoch predates an intervening invalidate', () => {
    const staleEpoch = service.getEpoch('ch-1'); // captured before the "read" starts
    service.invalidate('ch-1'); // a write commits and evicts while the read is in flight
    service.set('ch-1', row, staleEpoch); // the stale read resolves and tries to cache

    expect(service.get('ch-1')).toBeNull();
  });

  it('accepts a set() at the current epoch even after a prior invalidate', () => {
    service.invalidate('ch-1');
    service.set('ch-1', row, service.getEpoch('ch-1'));
    expect(service.get('ch-1')).toEqual(row);
  });

  it('invalidating a never-cached channel does not throw and still bumps its epoch', () => {
    const before = service.getEpoch('ch-1');
    service.invalidate('ch-1');
    expect(service.getEpoch('ch-1')).toBe(before + 1);
  });

  describe('full ChatChannel caching (getChannel / setChannel)', () => {
    const fullRow = {
      ...row,
      description: 'General discussion',
      required_permissions: null,
      category_id: null,
      created_at: '2026-01-01T00:00:00.000Z',
      archived_at: null,
      is_default: true,
      is_audit_log: false,
      display_locked: false,
      created_by: null,
      member_ids: ['u-1'],
    };

    it('caches and returns a structuredClone copy of a full ChatChannel row', () => {
      const input = structuredClone(fullRow);
      service.setChannel('ch-1', input, service.getEpoch('ch-1'));

      // Mutating the input object after caching must not corrupt the cache.
      input.member_ids.push('mutated-input');

      const first = service.getChannel('ch-1');
      expect(first).toEqual(fullRow);
      expect(first).not.toBe(input);

      // Mutating a returned copy must not corrupt subsequent reads.
      first!.member_ids!.push('mutated-output');
      const second = service.getChannel('ch-1');
      expect(second).toEqual(fullRow);
      expect(second).not.toBe(first);
    });

    it('also satisfies get() push-routing lookups from the full channel cache', () => {
      service.setChannel('ch-1', fullRow, service.getEpoch('ch-1'));
      expect(service.get('ch-1')).toEqual(fullRow);
    });

    it('discards a setChannel() whose epoch predates an intervening invalidate', () => {
      const staleEpoch = service.getEpoch('ch-1');
      service.invalidate('ch-1');
      service.setChannel('ch-1', fullRow, staleEpoch);
      expect(service.getChannel('ch-1')).toBeNull();
    });

    it('evicts both routing and full channel entries on invalidate', () => {
      const epoch = service.getEpoch('ch-1');
      service.set('ch-1', row, epoch);
      service.setChannel('ch-1', fullRow, epoch);

      service.invalidate('ch-1');

      expect(service.get('ch-1')).toBeNull();
      expect(service.getChannel('ch-1')).toBeNull();
    });

    it('expires cached full channels after the 30-second TTL', () => {
      const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
      try {
        service.setChannel('ch-1', fullRow, service.getEpoch('ch-1'));
        now.mockReturnValue(1_000_000 + 29_999);
        expect(service.getChannel('ch-1')).toEqual(fullRow);
        now.mockReturnValue(1_000_000 + 30_000);
        expect(service.getChannel('ch-1')).toBeNull();
      } finally {
        now.mockRestore();
      }
    });
  });
});
