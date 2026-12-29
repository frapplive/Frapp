import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  OAuthAuthorizationDetails,
  OAuthGrant,
  OAuthRedirect,
} from '@supabase/supabase-js';
import type {
  AppSignInRequest,
  IAppSignInProvider,
} from '#domain/adapters/app-sign-in.interface';
import { ServerError, UnavailableError } from '#domain/errors/domain-error';
import { toReportableError } from '../observability/reportable-error';

const TIMEOUT_MS = 8_000;
const AUTH_DOWN = "Frapp couldn't reach sign-in just now. Try again.";

/**
 * Supabase Auth's OAuth server, asked as the member (#8039). supabase-js has
 * these calls only on a client that holds the member's session, which this
 * server never does, so they are made here with the member's own token.
 */
@Injectable()
export class SupabaseAppSignInProvider implements IAppSignInProvider {
  private readonly base: string;
  private readonly key: string;

  constructor(config: ConfigService) {
    this.base = `${config.getOrThrow<string>('SUPABASE_URL').replace(/\/+$/, '')}/auth/v1`;
    this.key = config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');
  }

  async open(
    requestId: string,
    memberToken: string,
  ): Promise<AppSignInRequest | { redirectUrl: string } | null> {
    const answer = await this.ask<OAuthAuthorizationDetails | OAuthRedirect>(
      'GET',
      `/oauth/authorizations/${encodeURIComponent(requestId)}`,
      memberToken,
    );
    if (!answer) return null;
    if (!('client' in answer)) return { redirectUrl: answer.redirect_url };
    return {
      clientId: answer.client.id,
      callback: answer.redirect_uri,
      scopes: answer.scope.split(/\s+/).filter(Boolean),
    };
  }

  async answer(
    requestId: string,
    memberToken: string,
    approve: boolean,
  ): Promise<string | null> {
    const answer = await this.ask<OAuthRedirect>(
      'POST',
      `/oauth/authorizations/${encodeURIComponent(requestId)}/consent`,
      memberToken,
      { action: approve ? 'approve' : 'deny' },
    );
    return answer?.redirect_url ?? null;
  }

  async approvedClientIds(memberToken: string): Promise<string[]> {
    const grants = await this.ask<OAuthGrant[]>(
      'GET',
      '/user/oauth/grants',
      memberToken,
    );
    return (grants ?? []).map((grant) => grant.client.id);
  }

  async revoke(clientId: string, memberToken: string): Promise<void> {
    await this.ask(
      'DELETE',
      `/user/oauth/grants?client_id=${encodeURIComponent(clientId)}`,
      memberToken,
    );
  }

  /** Null when Auth says the thing asked about is gone (400, 404, 410). */
  private async ask<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    memberToken: string,
    body?: unknown,
  ): Promise<T | null> {
    let response: Response;
    let text: string;
    try {
      response = await fetch(`${this.base}${path}`, {
        method,
        headers: {
          apikey: this.key,
          Authorization: `Bearer ${memberToken}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      text = await response.text();
    } catch (cause) {
      throw new UnavailableError(AUTH_DOWN, {
        cause: toReportableError(cause),
      });
    }
    if (response.ok) return text ? (JSON.parse(text) as T) : null;
    if ([400, 404, 410].includes(response.status)) return null;
    const failed = new ServerError(
      `Supabase Auth answered ${response.status} to ${method} ${path.split(/[/?]/).slice(1, 3).join('/')}`,
    );
    if (response.status >= 500 || response.status === 429) {
      throw new UnavailableError(AUTH_DOWN, { cause: failed });
    }
    throw failed;
  }
}
