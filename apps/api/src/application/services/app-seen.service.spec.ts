import { AppSeenService } from './app-seen.service';
import type { AppSeen } from '#domain/entities';
import type { IMemberAppSeenRepository } from '#domain/repositories/member-app-seen.repository.interface';

const WEB: AppSeen = { app: 'web', platform: null, version: null, build: null };
const PHONE: AppSeen = {
  app: 'mobile',
  platform: 'ios',
  version: '0.13',
  build: 19,
};
const DESKTOP: AppSeen = {
  app: 'desktop',
  platform: 'windows',
  version: '0.4.1',
  build: null,
};

describe('AppSeenService (#6611)', () => {
  let record: jest.Mock;
  let service: AppSeenService;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    jest.setSystemTime(new Date('2026-12-05T10:00:00Z'));
    record = jest.fn().mockResolvedValue(true);
    const repo: IMemberAppSeenRepository = { record };
    service = new AppSeenService(repo);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it.each([
    ['web', WEB],
    ['phone', PHONE],
    ['desktop', DESKTOP],
  ])(
    'records a %s request once, and a second the same day writes nothing',
    async (_label, seen) => {
      service.record('u-1', seen);
      jest.setSystemTime(new Date('2026-12-05T23:59:59Z'));
      service.record('u-1', seen);
      await flush();

      expect(record).toHaveBeenCalledTimes(1);
      expect(record).toHaveBeenCalledWith('u-1', seen);
    },
  );

  it('records each app a member uses on its own', async () => {
    service.record('u-1', WEB);
    service.record('u-1', PHONE);
    service.record('u-1', DESKTOP);
    await flush();

    expect(record).toHaveBeenCalledTimes(3);
  });

  it('records the same app again on the next UTC day', async () => {
    service.record('u-1', PHONE);
    jest.setSystemTime(new Date('2026-12-06T00:00:01Z'));
    service.record('u-1', PHONE);
    await flush();

    expect(record).toHaveBeenCalledTimes(2);
  });

  // Two devices on one app (an iPhone and an Android tablet) take turns
  // all day: keyed on the day alone, the first names the row and the rest
  // cost nothing until tomorrow.
  it('writes once a day per app even from two devices on different versions', async () => {
    const tablet: AppSeen = {
      app: 'mobile',
      platform: 'android',
      version: '0.14',
      build: 20,
    };
    service.record('u-1', PHONE);
    service.record('u-1', tablet);
    service.record('u-1', PHONE);
    service.record('u-1', tablet);
    await flush();

    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith('u-1', PHONE);

    jest.setSystemTime(new Date('2026-12-06T08:00:00Z'));
    service.record('u-1', tablet);
    await flush();

    expect(record).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenLastCalledWith('u-1', tablet);
  });

  it('keeps each member apart', async () => {
    service.record('u-1', WEB);
    service.record('u-2', WEB);
    await flush();

    expect(record).toHaveBeenCalledTimes(2);
  });

  it('records nothing for a request from no app it can place', async () => {
    service.record('u-1', null);
    await flush();

    expect(record).not.toHaveBeenCalled();
  });

  it('tries again on the next request after a failed write', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    record.mockRejectedValueOnce(new Error('db down'));

    service.record('u-1', DESKTOP);
    await flush();
    service.record('u-1', DESKTOP);
    await flush();

    expect(record).toHaveBeenCalledTimes(2);
  });

  it("doesn't make the request wait on the write", () => {
    record.mockReturnValue(new Promise(() => undefined));

    expect(service.record('u-1', WEB)).toBeUndefined();
  });
});
