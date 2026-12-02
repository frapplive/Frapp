import type { StagingAppBuild } from '#domain/entities';
import type { IStagingAppBuildRepository } from '#domain/repositories/staging-app-build.repository.interface';
import {
  STAGING_FLOOR_ROWS,
  STAGING_FLOOR_TTL_MS,
  StagingAppFloorService,
} from './staging-app-floor.service';

const row = (
  platform: StagingAppBuild['platform'],
  build: number,
  version: string,
  runtime: string,
): StagingAppBuild => ({
  platform,
  build,
  version,
  runtime,
  sha: 'a'.repeat(40),
  installable_at: '2026-12-02T00:00:00Z',
});

describe('StagingAppFloorService (#6487)', () => {
  let listInstallable: jest.Mock<
    ReturnType<IStagingAppBuildRepository['listInstallable']>,
    Parameters<IStagingAppBuildRepository['listInstallable']>
  >;
  let currentRuntime: jest.Mock<Promise<string | null>, []>;
  let service: StagingAppFloorService;

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-02T12:00:00Z') });
    listInstallable = jest.fn();
    currentRuntime = jest.fn().mockResolvedValue('0.15.0-0123456789ab');
    service = new StagingAppFloorService({ listInstallable, currentRuntime });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("reads the caller's platform and returns its floor", async () => {
    listInstallable.mockResolvedValue([
      row('ios', 27, '0.15.0', '0.15.0-0123456789ab'),
      row('ios', 23, '0.14.0', '0.14.0-113ba017a145'),
    ]);
    await expect(service.forHeader('ios/0.14.0+23')).resolves.toEqual({
      version: [0, 14, 0],
      build: 24,
    });
    expect(listInstallable).toHaveBeenCalledWith('ios', STAGING_FLOOR_ROWS);
  });

  it('reads nothing for a missing or malformed header', async () => {
    await expect(service.forHeader(undefined)).resolves.toBeNull();
    await expect(service.forHeader('web/1.0.0')).resolves.toBeNull();
    expect(listInstallable).not.toHaveBeenCalled();
  });

  it('reads each platform once per window, then again', async () => {
    listInstallable.mockResolvedValue([]);
    await service.forHeader('ios/0.14.0+23');
    await service.forHeader('ios/0.15.0+27');
    await service.forHeader('android/0.14.0+23');
    expect(listInstallable).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(STAGING_FLOOR_TTL_MS + 1);
    await service.forHeader('ios/0.14.0+23');
    expect(listInstallable).toHaveBeenCalledTimes(3);
  });

  it('treats a failed read as no floor, so every doubt stays "supported"', async () => {
    listInstallable.mockRejectedValue(new Error('relation does not exist'));
    await expect(service.forHeader('ios/0.14.0+23')).resolves.toBeNull();
    listInstallable.mockResolvedValue([]);
    currentRuntime.mockRejectedValue(new Error('relation does not exist'));
    jest.advanceTimersByTime(STAGING_FLOOR_TTL_MS + 1);
    await expect(service.forHeader('ios/0.14.0+23')).resolves.toBeNull();
  });
});
