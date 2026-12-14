import {
  GUARDS_METADATA,
  INTERCEPTORS_METADATA,
} from '@nestjs/common/constants';
import { BidController } from './bid.controller';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import type { BidService } from '../../application/services/bid.service';

/**
 * A prospect's own bid (#6561). The link's token is the credential for the
 * preview and a no, so those two answer with no account; a yes and the
 * caller's own bids need a signed-in account (whose verified address the
 * service checks) and never a chapter, since the prospect belongs to none.
 */
describe('BidController guards', () => {
  const guardsOf = (handler: keyof BidController) =>
    (Reflect.getMetadata(GUARDS_METADATA, BidController.prototype[handler]) ??
      []) as unknown[];
  const interceptorsOf = (handler: keyof BidController) =>
    (Reflect.getMetadata(
      INTERCEPTORS_METADATA,
      BidController.prototype[handler],
    ) ?? []) as unknown[];

  it('guards nothing at the class level, so each route says its own', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, BidController)).toBeUndefined();
  });

  it.each(['preview', 'decline'] as const)(
    '%s answers with the link alone',
    (handler) => {
      expect(guardsOf(handler)).toEqual([]);
    },
  );

  it.each(['accept', 'mine', 'declineMine'] as const)(
    '%s needs a signed-in account and syncs it, but no chapter',
    (handler) => {
      expect(guardsOf(handler)).toEqual([SupabaseAuthGuard]);
      expect(interceptorsOf(handler)).toEqual([AuthSyncInterceptor]);
    },
  );

  it('passes the verified address through, never one the client names', async () => {
    const service = {
      accept: jest.fn().mockResolvedValue({ status: 'joined' }),
      decline: jest.fn().mockResolvedValue({ status: 'declined' }),
    };
    const controller = new BidController(service as unknown as BidService);
    await controller.accept('user-1', 'leo@state.edu', {
      token: 't'.repeat(43),
      accept_terms: true,
    });
    expect(service.accept).toHaveBeenCalledWith(
      { token: 't'.repeat(43), bidId: null },
      'user-1',
      'leo@state.edu',
      true,
    );
    await controller.decline({ token: 't'.repeat(43), note: 'No thanks' });
    expect(service.decline).toHaveBeenCalledWith(
      { token: 't'.repeat(43) },
      'No thanks',
      null,
    );
  });
});
