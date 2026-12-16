import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';
import type { IMemberDeviceRepository } from '#domain/repositories/member-device.repository.interface';
import type { MemberDeviceRow } from '#domain/entities';
import { forgetSession } from '../../infrastructure/supabase/session-alive';
import {
  DEVICE_RECORD_EVERY_MS,
  MemberDeviceService,
} from './member-device.service';

const USER = 'user-1';
const HERE = '11111111-1111-4111-8111-111111111111';
const OLD_PHONE = '22222222-2222-4222-8222-222222222222';
const LAPTOP = '33333333-3333-4333-8333-333333333333';

function row(overrides: Partial<MemberDeviceRow>): MemberDeviceRow {
  return {
    session_id: HERE,
    app: 'mobile',
    platform: 'ios',
    label: 'iPhone 17',
    user_agent: null,
    signed_in_at: '2026-12-01T00:00:00Z',
    last_seen_at: '2026-12-16T00:00:00Z',
    ...overrides,
  };
}

jest.mock('../../infrastructure/supabase/session-alive', () => ({
  forgetSession: jest.fn(),
}));

describe('MemberDeviceService (#6564)', () => {
  let repo: jest.Mocked<IMemberDeviceRepository>;
  let service: MemberDeviceService;

  beforeEach(() => {
    jest.mocked(forgetSession).mockClear();
    repo = {
      record: jest.fn().mockResolvedValue(true),
      list: jest.fn().mockResolvedValue([]),
      signOut: jest.fn().mockResolvedValue(true),
      signOutOthers: jest.fn().mockResolvedValue(2),
    };
    service = new MemberDeviceService(repo);
  });

  describe('record', () => {
    const seen = {
      app: 'mobile' as const,
      platform: 'ios',
      label: 'iPhone 17',
    };

    it('writes once per session within the window, then again after it', () => {
      service.record(USER, HERE, seen, 1_000);
      service.record(USER, HERE, seen, 2_000);
      expect(repo.record).toHaveBeenCalledTimes(1);
      service.record(USER, HERE, seen, 1_000 + DEVICE_RECORD_EVERY_MS);
      expect(repo.record).toHaveBeenCalledTimes(2);
    });

    it('writes nothing without a session id, a uuid, or a device', () => {
      service.record(USER, undefined, seen);
      service.record(USER, 'not-a-uuid', seen);
      service.record(USER, HERE, null);
      expect(repo.record).not.toHaveBeenCalled();
    });

    it('forgets a failed write so the next request tries again', async () => {
      repo.record.mockRejectedValueOnce(new Error('down'));
      service.record(USER, HERE, seen, 1_000);
      await new Promise((resolve) => setImmediate(resolve));
      service.record(USER, HERE, seen, 2_000);
      expect(repo.record).toHaveBeenCalledTimes(2);
    });
  });

  describe('list', () => {
    it('puts the device asking first and names unknown sessions', async () => {
      repo.list.mockResolvedValue([
        row({ session_id: OLD_PHONE, label: 'iPhone 13' }),
        row({
          session_id: LAPTOP,
          app: null,
          platform: null,
          label: null,
          user_agent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        }),
        row({ session_id: HERE }),
        row({
          session_id: '44444444-4444-4444-8444-444444444444',
          app: null,
          label: null,
          user_agent: 'okhttp/4.12.0',
        }),
      ]);

      const devices = await service.list(USER, HERE);

      expect(devices.map((d) => [d.label, d.current])).toEqual([
        ['iPhone 17', true],
        ['iPhone 13', false],
        ['Chrome on Windows', false],
        ['Unknown device', false],
      ]);
    });
  });

  describe('signOut', () => {
    it('ends another of the member’s sessions', async () => {
      await service.signOut(USER, OLD_PHONE, HERE);
      expect(repo.signOut).toHaveBeenCalledWith(USER, OLD_PHONE);
      // So this instance refuses its locally verified reads at once.
      expect(forgetSession).toHaveBeenCalledWith(OLD_PHONE);
    });

    it('refuses to sign out the device asking', async () => {
      await expect(service.signOut(USER, HERE, HERE)).rejects.toBeInstanceOf(
        InvalidInputError,
      );
      expect(repo.signOut).not.toHaveBeenCalled();
    });

    it('is a 404 for a session that is not the member’s, or already ended', async () => {
      repo.signOut.mockResolvedValue(false);
      await expect(
        service.signOut(USER, OLD_PHONE, HERE),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('signOutOthers', () => {
    it('keeps the device asking', async () => {
      repo.list.mockResolvedValue([
        row({ session_id: HERE }),
        row({ session_id: OLD_PHONE }),
        row({ session_id: LAPTOP }),
      ]);
      await expect(service.signOutOthers(USER, HERE)).resolves.toBe(2);
      expect(repo.signOutOthers).toHaveBeenCalledWith(USER, HERE);
      expect(jest.mocked(forgetSession).mock.calls.map(([id]) => id)).toEqual(
        expect.arrayContaining([OLD_PHONE, LAPTOP]),
      );
      expect(forgetSession).not.toHaveBeenCalledWith(HERE);
    });

    it('refuses without the caller’s own session id', async () => {
      await expect(
        service.signOutOthers(USER, undefined),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(repo.signOutOthers).not.toHaveBeenCalled();
    });
  });
});
