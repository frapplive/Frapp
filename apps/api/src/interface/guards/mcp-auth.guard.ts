import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import {
  AiConnectionService,
  type LiveConnection,
} from '../../application/services/connected-app/ai-connection.service';
import type { FrappSupabaseClient } from '../../infrastructure/supabase/database.types';
import { sessionIsAlive } from '../../infrastructure/supabase/session-alive';
import { SUPABASE_CLIENT } from '../../infrastructure/supabase/supabase.provider';
import { MCP_SCOPE, mcpMetadataAddress } from '../mcp/mcp-address';
import {
  getHeaderValue,
  type RequestContext,
} from '../types/request-context.types';
import { INVALID_TOKEN_MESSAGE, authRejected } from './auth-rejected.exception';
import { lookupUnavailable } from './guard-lookup';
import {
  authIssuer,
  failedClaimCheck,
  tokenAlg,
  type TokenHolder,
} from './supabase-auth.guard';

/**
 * What `custom_access_token_hook` stamps on an app's token. Every other route
 * takes only `authenticated`, and this one takes only these, so neither kind
 * of token is ever the other.
 */
const CONNECTED_APP: TokenHolder = { aud: 'frapp-mcp', role: 'ai_connection' };

const COULD_NOT_CHECK = 'Could not check this connection right now';

export interface McpRequest extends RequestContext {
  aiConnection?: LiveConnection;
}

/**
 * Who may call `/mcp` (#8039): an app holding a token for a connection that is
 * still there. The signature is the global throttler's to check, on every
 * request, against the project's own keys: a token it didn't verify has no
 * claims here and is refused. Everything is asked again on each request and
 * fails closed, so a disconnected app stops at its next question.
 *
 * Each 401 says where to sign in (RFC 9728), which is how an app starts
 * connecting.
 */
@Injectable()
export class McpAuthGuard implements CanActivate {
  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
    private readonly connections: AiConnectionService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<McpRequest>();
    const header = getHeaderValue(request.headers, 'authorization');
    const refuse = (reason: 'no_bearer' | 'claims_rejected', code?: string) => {
      http
        .getResponse<Response>()
        .setHeader(
          'WWW-Authenticate',
          `Bearer resource_metadata="${mcpMetadataAddress(this.config)}", scope="${MCP_SCOPE}"`,
        );
      return authRejected(INVALID_TOKEN_MESSAGE, reason, {
        ...(code ? { authErrorCode: code } : {}),
      });
    };
    if (!header?.startsWith('Bearer ')) throw refuse('no_bearer');

    const claims = request.throttlerVerifiedClaims as
      Record<string, unknown> | undefined;
    if (request.throttlerCouldNotVerify) {
      throw lookupUnavailable(
        COULD_NOT_CHECK,
        new Error('the signing keys could not be read'),
      );
    }
    if (!claims) throw refuse('claims_rejected', 'bad_jwt');
    const failed = failedClaimCheck(
      { alg: tokenAlg(header.slice('Bearer '.length)) },
      claims,
      authIssuer(this.config) ?? '',
      Math.floor(Date.now() / 1000),
      CONNECTED_APP,
    );
    if (failed) throw refuse('claims_rejected', failed);

    let live: LiveConnection | null;
    try {
      const [alive, connection] = await Promise.all([
        typeof claims.session_id === 'string'
          ? sessionIsAlive(this.supabase, claims.session_id)
          : false,
        this.connections.live(claims.sub as string),
      ]);
      live = alive ? connection : null;
    } catch (error) {
      throw lookupUnavailable(COULD_NOT_CHECK, error as Error);
    }
    if (!live) throw refuse('claims_rejected', 'connection_ended');
    request.aiConnection = live;
    return true;
  }
}
