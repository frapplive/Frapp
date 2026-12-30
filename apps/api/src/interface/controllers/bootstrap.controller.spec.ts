import type { BootstrapService } from '../../application/services/bootstrap.service';
import type { RequestContext } from '../types/request-context.types';
import { BootstrapController } from './bootstrap.controller';

describe('BootstrapController', () => {
  it('reads with the module switches and tenant kind the guard found', async () => {
    const load = jest.fn().mockResolvedValue({});
    const controller = new BootstrapController({
      load,
    } as unknown as BootstrapService);

    await controller.getBootstrap(
      'user-1',
      'chapter-1',
      { polls: false },
      'council',
      { include: ['needs_you'] },
      { locallyVerifiedAuthId: 'auth-1' } as RequestContext,
    );

    expect(load).toHaveBeenCalledWith('user-1', 'chapter-1', ['needs_you'], {
      locallyVerified: true,
      enabledModules: { polls: false },
      tenantKind: 'council',
    });
  });
});
