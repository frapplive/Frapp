import { Test } from '@nestjs/testing';
import { MemberDeviceService } from '../../application/services/member-device.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import type { RequestContext } from '../types/request-context.types';
import { MemberDeviceController } from './member-device.controller';

const USER = 'user-1';
const HERE = '11111111-1111-4111-8111-111111111111';
const OLD_PHONE = '22222222-2222-4222-8222-222222222222';

/** A request as the guard leaves it: the token's claims, with its session. */
const request = (claims: Record<string, unknown> | undefined) =>
  ({ jwtClaims: claims, headers: {} }) as unknown as RequestContext;

describe('MemberDeviceController (#6564)', () => {
  let controller: MemberDeviceController;
  let devices: jest.Mocked<
    Pick<MemberDeviceService, 'list' | 'signOut' | 'signOutOthers'>
  >;

  beforeEach(async () => {
    devices = {
      list: jest.fn().mockResolvedValue([]),
      signOut: jest.fn().mockResolvedValue(undefined),
      signOutOthers: jest.fn().mockResolvedValue(2),
    };
    const module = await Test.createTestingModule({
      controllers: [MemberDeviceController],
      providers: [{ provide: MemberDeviceService, useValue: devices }],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideInterceptor(AuthSyncInterceptor)
      .useValue({
        intercept: (_c: unknown, next: { handle: () => unknown }) =>
          next.handle(),
      })
      .compile();
    controller = module.get(MemberDeviceController);
  });

  it('lists with the session of the token asking as the current one', async () => {
    await expect(
      controller.list(USER, request({ session_id: HERE })),
    ).resolves.toEqual({ devices: [] });
    expect(devices.list).toHaveBeenCalledWith(USER, HERE);
  });

  it('signs out with the asking session, so the service can refuse its own', async () => {
    await controller.signOut(USER, OLD_PHONE, request({ session_id: HERE }));
    expect(devices.signOut).toHaveBeenCalledWith(USER, OLD_PHONE, HERE);
  });

  it('signs out the others keeping the asking session', async () => {
    await expect(
      controller.signOutOthers(USER, request({ session_id: HERE })),
    ).resolves.toEqual({ signed_out: 2 });
    expect(devices.signOutOthers).toHaveBeenCalledWith(USER, HERE);
  });

  it('passes no session when the token carries none', async () => {
    await controller.signOutOthers(USER, request(undefined));
    expect(devices.signOutOthers).toHaveBeenCalledWith(USER, undefined);
  });
});
