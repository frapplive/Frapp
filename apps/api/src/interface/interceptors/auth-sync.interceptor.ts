import {
  Injectable,
  Logger,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuthService } from '../../application/services/auth.service';
import { TimeZoneSyncService } from '../../application/services/time-zone-sync.service';
import { AppSeenService } from '../../application/services/app-seen.service';
import { MemberDeviceService } from '../../application/services/member-device.service';
import { requestAppSeen, requestDevice } from '../http/request-app';
import { rememberBounded } from '#domain/utils/bounded-memo';
import { TIME_ZONE_HEADER } from '#domain/constants/time-zone-header';
import { InFlightLookups } from '../../infrastructure/supabase/in-flight-lookups';
import { forgetEarlyReads } from '../../infrastructure/supabase/request-reads';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import type { RequestContext } from '../types/request-context.types';

/** How many sessions' last sync the process remembers. */
const REMEMBERED_SESSIONS = 5_000;

/**
 * How long the process trusts its memo before syncing the same session again.
 * Another instance, or a database edit, may have changed the row since, so
 * the memo only saves reads for a while.
 */
const REMEMBER_FOR_MS = 10 * 60 * 1000;

/**
 * Process-wide, not per interceptor instance: six modules provide this
 * interceptor, Nest builds one per module, and one app open hits several of
 * their routes. Keyed by auth user id; the value is the session signature
 * (`signatureOf`) last synced and when, and when a request last waited on a
 * sync, which may have changed the row.
 */
const synced = new Map<
  string,
  { signature: string; at: number; waitedAt?: number }
>();

/**
 * A sync the request waits on, shared by the requests of one burst that carry
 * the same session (`${authId}:${signature}`): they would all make the same
 * `users` read, and the same write if one is due.
 */
const waitedSyncs = new InFlightLookups<{ id: string }>();

/**
 * Resolves the caller's `users` row (`request.appUser`) and keeps its email
 * and display name in step with the Auth session (`AuthService.syncUser`).
 *
 * When a guard has already resolved the row this request (`ChapterGuard` sets
 * `request.appUser`; guards run before interceptors), nothing here decides
 * access, so the request does not wait on the sync: it runs in the
 * background, and only when the process has not synced this session's email
 * and metadata in the last `REMEMBER_FOR_MS`. Before this, every chapter
 * request re-read its `users` row after the guards, one more serial round
 * trip that took about 750 ms when an app open's burst filled PostgREST's
 * pool (2026-11-12).
 *
 * On a route with no such guard, a session the process has synced before
 * and that has not changed takes its id from the row lookup
 * `SupabaseAuthGuard` ran alongside the session check
 * (`request.appUserLookup`, #3583), and is then treated the same way.
 *
 * Two cases still wait:
 * - A route with no such guard, for a session this process has not synced
 *   yet or whose row lookup found nothing or failed, because the sync is what
 *   finds (or, on first sign-in, creates) the row.
 * - A session whose email or metadata changed since the process last synced
 *   it, such as the Apple name that reaches the Auth metadata after the row
 *   was created as "Member", so the handler reads the row as it now is.
 *
 * Both share one sync across a burst (`waitedSyncs`).
 */
@Injectable()
export class AuthSyncInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuthSyncInterceptor.name);

  constructor(
    private readonly authService: AuthService,
    private readonly timeZones: TimeZoneSyncService,
    private readonly appsSeen: AppSeenService,
    private readonly devices: MemberDeviceService,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<RequestContext>();
    const supabaseUser = request.supabaseUser;

    if (supabaseUser) {
      const authId = supabaseUser.id;
      const email = supabaseUser.email ?? '';
      const metadata = supabaseUser.user_metadata;
      const signature = signatureOf(email, metadata);
      const known = synced.get(authId);
      const changed = known !== undefined && known.signature !== signature;
      // Without a guard's row, a session this process has already synced and
      // that has not changed since takes its id from the lookup
      // `SupabaseAuthGuard` started alongside the session check (#3583),
      // rather than waiting on a sync that would read the same row after it.
      // A session never synced here still waits: its row may be missing, or
      // hold an email or name the handler should not read stale.
      const resolved =
        request.appUser?.id ??
        (known !== undefined && !changed && request.appUserLookup
          ? ((await request.appUserLookup()) ?? undefined)
          : undefined);

      let id: string;
      if (resolved && !changed) {
        id = resolved;
        // Another request of this burst may have just changed the row.
        if (known?.waitedAt) forgetEarlyReads(known.waitedAt);
        request.appUser ??= { id };
        this.syncInBackground(authId, email, metadata, signature);
      } else {
        // The sync may change the `users` row an early read already holds.
        forgetEarlyReads();
        ({ id } = await waitedSyncs.run(`${authId}:${signature}`, () =>
          this.authService.syncUser(authId, email, metadata),
        ));
        remember(authId, signature, Date.now());
        request.appUser ??= { id };
      }
      // Fire-and-forget: pushes name times in this zone, and the request
      // never waits on recording it.
      // Never on a DELETE: account deletion is one, and an upsert racing its
      // `anonymize_user` could recreate the settings row it just removed.
      if (request.method !== 'DELETE') {
        this.recordClient(id, request);
      }
    } else if (request.locallyVerifiedAuthId && request.appUser) {
      // A read whose token was verified locally (#5043) carries no Auth user
      // record, only claims that can be an hour stale, so it syncs nothing:
      // the next request checked with Auth does. `ChapterGuard`, which every
      // such route has, already resolved the row; the time zone is still
      // recorded (a read, so never a DELETE).
      this.recordClient(request.appUser.id, request);
    }

    return next.handle().pipe(tap());
  }

  /**
   * Fire-and-forget, and never on a DELETE (the callers check): the zone
   * the device reports, which app it is, on which version, today (#6611),
   * and which signed-in device this session is (#6564). The request waits
   * on none of them.
   */
  private recordClient(userId: string, request: RequestContext): void {
    this.timeZones.record(userId, request.headers?.[TIME_ZONE_HEADER]);
    this.appsSeen.record(userId, requestAppSeen(request));
    this.devices.record(
      userId,
      requestSessionId(request),
      requestDevice(request),
    );
  }

  private syncInBackground(
    authId: string,
    email: string,
    metadata: Record<string, unknown> | null | undefined,
    signature: string,
  ): void {
    const known = synced.get(authId);
    if (
      known?.signature === signature &&
      Date.now() - known.at < REMEMBER_FOR_MS
    ) {
      return;
    }

    remember(authId, signature);
    this.authService
      .syncUser(authId, email, metadata)
      .catch((error: unknown) => {
        // Forget it, so the session's next request tries again.
        if (synced.get(authId)?.signature === signature) {
          synced.delete(authId);
        }
        logThrowable(
          this.logger,
          'warn',
          `Failed to sync the users row for auth user ${authId}`,
          error,
        );
      });
  }
}

/**
 * Whether this process has synced a session for `authId` and still remembers
 * it. `SupabaseAuthGuard` starts its `users` row prefetch (#3583) only for
 * such a session, the only kind that can skip its waited sync here.
 */
export function hasSyncedSession(authId: string): boolean {
  return synced.has(authId);
}

function remember(
  authId: string,
  signature: string,
  waitedAt = synced.get(authId)?.waitedAt,
): void {
  rememberBounded(
    synced,
    authId,
    { signature, at: Date.now(), waitedAt },
    REMEMBERED_SESSIONS,
  );
}

/** What `syncUser` reads from the session: a change in either syncs again. */
function signatureOf(
  email: string,
  metadata: Record<string, unknown> | null | undefined,
): string {
  return JSON.stringify([email, metadata ?? null]);
}

/**
 * The Auth session this request's token belongs to (its `session_id` claim),
 * from the claims the guard read, or the throttler's verified claims when the
 * guard's own read failed. Undefined for a token that carries none.
 */
export function requestSessionId(
  request: Pick<RequestContext, 'jwtClaims' | 'throttlerVerifiedClaims'>,
): string | undefined {
  const claims = request.jwtClaims ?? request.throttlerVerifiedClaims;
  const id = (claims as Record<string, unknown> | undefined)?.session_id;
  return typeof id === 'string' ? id : undefined;
}
