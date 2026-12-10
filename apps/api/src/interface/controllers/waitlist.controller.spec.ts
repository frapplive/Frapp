import { GUARDS_METADATA } from '@nestjs/common/constants';
import { WaitlistController } from './waitlist.controller';

describe('WaitlistController', () => {
  const proto = WaitlistController.prototype;

  // Each new address is mailed, so joining is held to 10 an hour per IP
  // (`ThrottlePublicSignUp`), not the default 30 a minute.
  it('holds joining to 10 an hour', () => {
    expect(Reflect.getMetadata('THROTTLER:LIMIT' + 'write', proto.join)).toBe(
      10,
    );
    expect(Reflect.getMetadata('THROTTLER:TTL' + 'write', proto.join)).toBe(
      60 * 60_000,
    );
  });

  it('holds saving details to 5 a minute', () => {
    expect(
      Reflect.getMetadata('THROTTLER:LIMIT' + 'write', proto.saveDetails),
    ).toBe(5);
  });

  it('needs no account: no guard on the class or its routes', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, WaitlistController)).toBe(
      undefined,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, proto.join)).toBe(undefined);
  });
});
