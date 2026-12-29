import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { FRAPP_TEAM_ONLY_CODE } from '@repo/validation';
import { NotAllowedError } from '#domain/errors/domain-error';
import { verifiedEmailOf } from '../../application/services/invite.service';
import { isFrappTeam } from '../../config/frapp-team-config';
import type { RequestContext } from '../types/request-context.types';

/**
 * Only Frapp's team (`FRAPP_TEAM_EMAILS`), told by the address Auth verified.
 * Runs after `SupabaseAuthGuard`, and never with `@VerifySessionLocally()`:
 * that sign-in has no Auth user to read, so everyone would be refused.
 */
@Injectable()
export class FrappTeamGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { supabaseUser } = context
      .switchToHttp()
      .getRequest<RequestContext>();
    if (isFrappTeam(verifiedEmailOf(supabaseUser))) return true;
    throw new NotAllowedError({
      code: FRAPP_TEAM_ONLY_CODE,
      message: "Only Frapp's team can open this.",
    });
  }
}
