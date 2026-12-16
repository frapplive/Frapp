import { AuthService } from '../../src/application/services/auth.service';
import { AppSeenService } from '../../src/application/services/app-seen.service';
import { MemberDeviceService } from '../../src/application/services/member-device.service';
import { TimeZoneSyncService } from '../../src/application/services/time-zone-sync.service';

/**
 * What a test module needs to build the real `AuthSyncInterceptor`: the
 * caller's row sync, answering `userId`, and the three fire-and-forget
 * recorders (the time zone, which app, which signed-in device, #6564). One
 * list, so a new constructor argument is added here once, not in every spec
 * that builds the interceptor.
 */
export function authSyncProviders(userId = 'user-1') {
  return [
    {
      provide: AuthService,
      useValue: { syncUser: jest.fn().mockResolvedValue({ id: userId }) },
    },
    { provide: TimeZoneSyncService, useValue: { record: jest.fn() } },
    { provide: AppSeenService, useValue: { record: jest.fn() } },
    { provide: MemberDeviceService, useValue: { record: jest.fn() } },
  ];
}
