import type { ExecutionContext } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import type { CouncilChapterInviteService } from '../../application/services/affiliation/council-chapter-invite.service';
import { CouncilInviteController } from './affiliation.controller';

/**
 * The invites a council sent someone (#9071) are found by their address alone,
 * so it has to be the one Auth verified.
 */
describe('CouncilInviteController.listMine', () => {
  /** The route's own params, resolved against a request the way Nest does. */
  const resolveParams = (request: unknown) => {
    const ctx = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    const args = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      CouncilInviteController,
      'listMine',
    ) as Record<
      string,
      {
        index: number;
        data?: unknown;
        factory?: (data: unknown, ctx: ExecutionContext) => unknown;
      }
    >;
    return Object.values(args)
      .sort((a, b) => a.index - b.index)
      .map((arg) => arg.factory!(arg.data, ctx));
  };

  it('reads by the address it is given', async () => {
    const waitingFor = jest.fn().mockResolvedValue([]);
    const controller = new CouncilInviteController({
      waitingFor,
    } as unknown as CouncilChapterInviteService);
    await controller.listMine('morgan@example.com');
    expect(waitingFor).toHaveBeenCalledWith('morgan@example.com');
  });

  it("takes the address Auth verified, never the request's own", () => {
    const request = {
      supabaseUser: {
        email: 'morgan@example.com',
        email_confirmed_at: '2026-12-01T00:00:00Z',
      },
      body: { email: 'casey@example.com' },
      query: { email: 'casey@example.com' },
    };
    expect(resolveParams(request)).toEqual(['morgan@example.com']);
  });

  it('takes none while the account is unconfirmed', () => {
    const request = {
      supabaseUser: { email: 'morgan@example.com', email_confirmed_at: null },
    };
    expect(resolveParams(request)).toEqual([null]);
  });
});
