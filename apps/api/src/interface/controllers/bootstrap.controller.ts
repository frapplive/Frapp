import type { TenantKind } from '@repo/validation';
import { TenantKinds } from '../decorators/tenant-kinds.decorator';
import {
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  BOOTSTRAP_SECTION_NAMES,
  BOOTSTRAP_SECTION_PARTS,
  BootstrapService,
  LOCAL_SAFE_BOOTSTRAP_SECTION_SET,
  type BootstrapSections,
} from '../../application/services/bootstrap.service';
import type { EarlyRead } from '../../infrastructure/supabase/early-reads';
import { readFirstScreenEarly } from '../../infrastructure/supabase/first-screen-early-read';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentTenantKind,
  CurrentUser,
} from '../decorators/current-user.decorator';
import { RequirePermissions } from '../decorators/permissions.decorator';
import { ReadsEarly } from '../decorators/reads-early.decorator';
import { VerifySessionLocallyWhen } from '../decorators/session-check.decorator';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import {
  BootstrapDto,
  BootstrapQueryDto,
  parseBootstrapInclude,
} from '../dtos/bootstrap.dto';
import type { RequestContext } from '../types/request-context.types';

/**
 * Predicate for `@VerifySessionLocallyWhen` on `GET /v1/bootstrap`: allows
 * local JWT verification only when `include` is present, has no non-string
 * parts, parses to at least one known section, and every section is in
 * {@link LOCAL_SAFE_BOOTSTRAP_SECTION_SET}. Any other input fails closed to
 * `auth.getUser`.
 */
export function isLocalSafeBootstrapRequest(request: RequestContext): boolean {
  const rawInclude = (request.query as Record<string, unknown> | undefined)
    ?.include;
  if (rawInclude === undefined) return false;
  const { sections, hasNonStringPart } = parseBootstrapInclude(rawInclude);
  if (hasNonStringPart || sections.length === 0) return false;
  return sections.every((section) =>
    LOCAL_SAFE_BOOTSTRAP_SECTION_SET.has(section),
  );
}

/** The rows the sections in `include` read, or every section's without one. */
const readSectionsEarly: EarlyRead = (supabase, request) => {
  const { include } = request.query;
  const sections =
    include === undefined
      ? BOOTSTRAP_SECTION_NAMES
      : parseBootstrapInclude(include).sections;
  return readFirstScreenEarly(
    supabase,
    request,
    sections.flatMap((section) => BOOTSTRAP_SECTION_PARTS[section]),
  );
};

/**
 * One request for a client's first screen (#4709). See `BootstrapService` for
 * why it exists and what each section is.
 *
 * Guard chain: `members:view` in the caller's chapter, the floor of every
 * route a section stands in for (chat, the chapter's member view, the inbox),
 * so the response holds nothing the caller couldn't read route by route. The
 * user-only routes it covers (`/users/me` and its siblings, `/chapters`,
 * `/settings`) need less, and a caller with no chapter never asks: the client
 * middleware sends no batch without a chapter, so those reads go to their own
 * routes until one is active. The guards still
 * run per request (#3752); this route only makes an open one request, or up
 * to three when the client splits it into the shell's sections, the page's and
 * those around the page (#5049, #9459).
 *
 * `AuthSyncInterceptor` because `/users/me` and `/chapters` carry it: an open
 * may be the first request after a profile change at the identity provider.
 * When `include` names only sections in `LOCAL_SAFE_BOOTSTRAP_SECTIONS`,
 * `SupabaseAuthGuard` verifies the token locally and `AuthSyncInterceptor`
 * records client telemetry without syncing the profile.
 */
@ApiTags('Bootstrap')
@ApiBearerAuth()
@UseGuards(SupabaseAuthGuard, ChapterGuard, PermissionsGuard)
@RequirePermissions(SystemPermissions.MEMBERS_VIEW)
@UseInterceptors(AuthSyncInterceptor)
// Councils too (#5933): the council space reuses the chapter shell.
@TenantKinds('chapter', 'council')
@Controller('bootstrap')
export class BootstrapController {
  constructor(private readonly bootstrap: BootstrapService) {}

  @Get()
  @VerifySessionLocallyWhen(isLocalSafeBootstrapRequest)
  @ReadsEarly(readSectionsEarly)
  @ApiOperation({
    summary: "What a client's first screen reads, in one request",
    description:
      "The reads a client's first screen makes (the user, chapters, current chapter, permissions, settings, legal acceptance, What's new, channels and their unread counts, categories, notification levels, mention roles, sidebar, blocks, default background, GIF availability, roles, events, geofences, documents, whether any document exists, roster and the first inbox page, plus event types, channel meetings, council events, events on now, what needs the caller, their open tasks, threads, conversations with other chapters, scheduled messages, chat moderation and Frapp Intelligence consent), in one request (#4709). Each section is exactly the body of the route it names, `null` when that read failed, and absent when `include` left it out or its route would refuse the caller; read such a section from its own route.",
  })
  @ApiOkResponse({ type: BootstrapDto })
  async getBootstrap(
    @CurrentUser('id') userId: string,
    @CurrentChapterId() chapterId: string,
    @CurrentEnabledModules() enabledModules: Record<string, boolean> | null,
    @CurrentTenantKind() tenantKind: TenantKind,
    @Query() query: BootstrapQueryDto,
    @Req() request: RequestContext,
  ): Promise<BootstrapSections> {
    const locallyVerified = Boolean(
      request.locallyVerifiedAuthId && !request.supabaseUser,
    );
    return this.bootstrap.load(userId, chapterId, query.include, {
      locallyVerified,
      enabledModules,
      tenantKind,
    });
  }
}
