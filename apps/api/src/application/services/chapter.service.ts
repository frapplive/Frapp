import * as path from 'path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  fileExtension,
  isAllowedUploadExtension,
  isAllowedUploadMime,
  channelAccessEntry,
  normalizeChannelAccessList,
  ROLE_AREAS,
  ROLE_AREA_FIELDS,
  type RoleArea,
  type RoleAreaField,
  type TenantKind,
} from '@repo/validation';
import { assertSafeStoragePath } from '#domain/utils/storage-path';
import {
  buildChapterPalette,
  chapterPaletteColumns,
  disclosedContrastChecks,
  logChapterPaletteWarnings,
  type FailedContrastCheck,
} from './chapter-palette';
import {
  toChapterMemberView,
  type ChapterMemberView,
} from './chapter-member-view';
import { ChapterAuditLogService } from './chapter-audit-log.service';
import { channelAccessColumns } from './channel-access-list.service';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import { CHAPTER_DIRECTORY_REPOSITORY } from '#domain/repositories/chapter-directory.repository.interface';
import type { IChapterDirectoryRepository } from '#domain/repositories/chapter-directory.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import {
  TENANT_SLUG_REPOSITORY,
  type ITenantSlugRepository,
} from '#domain/repositories/tenant-slug.repository.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
  type StorageObject,
} from '#domain/adapters/storage.interface';
import { Chapter } from '#domain/entities/chapter.entity';
import type { Member } from '#domain/entities/member.entity';
import {
  DEFAULT_SYSTEM_ROLES,
  DEFAULT_CHANNELS,
  type SeededChannelAccess,
  STARTING_ROLE_TIERS,
  SystemRoleKeys,
} from '#domain/constants/permissions';
import {
  ROLE_TIER_REPOSITORY,
  type IRoleTierRepository,
} from '#domain/repositories/role-tier.repository.interface';
import {
  CHAT_CHANNEL_REPOSITORY,
  type IChatChannelRepository,
} from '#domain/repositories/chat.repository.interface';
import type { ChatChannel } from '#domain/entities/chat.entity';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { toReportableError } from '../../infrastructure/observability/reportable-error';
import { stripUploadedPhotoMetadata } from './uploaded-photo-metadata';
import {
  InternalFaultError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

/**
 * The core `chapters` columns `PATCH /v1/chapters/current` can write, and so
 * the exact set a profile save audits (#486).
 *
 * Kept in lockstep with `UpdateChapterDto` rather than with the `chapters`
 * table: the table has many more columns, but the ones reachable through this
 * route are what an officer can actually change from Settings. `accent_color`
 * belongs here even though it reads as branding — the accent editor posts to
 * this route, not to the config PATCH, so it is unaudited without this entry.
 *
 * An allowlist rather than `Object.keys(data)` on purpose. Audit rows are
 * member-visible, and `data` is typed `Partial<Chapter>`, so iterating whatever
 * the caller passed would log any future field, `subscription_status` say,
 * the moment some other caller appears. The lockstep it
 * needs instead is enforced at compile time by the exhaustiveness assertion in
 * `chapter.controller.ts`, which is the layer that can see both this list and
 * the DTO.
 */
export const AUDITED_PROFILE_FIELDS = [
  'name',
  'university',
  'donation_url',
  'accent_color',
] as const satisfies readonly (keyof Chapter)[];

/** One role a new tenant is seeded with: `DEFAULT_SYSTEM_ROLES`' shape. */
export interface TenantSeedRole {
  name: string;
  system_key: string | null;
  /** Position in the seed's `tiers`, 0 highest; `null` is outside them. */
  starting_tier: number | null;
  extra_permissions: readonly string[];
  is_system: boolean;
  display_order: number;
  color?: string | null;
  mentionable?: boolean;
  /** What its holders are left out of (#8816); absent leaves nothing out. */
  left_out_of?: readonly RoleArea[];
}

/** A seeded role's four Included in switches (#8816), all written. */
function seededInclusion(
  leftOutOf: readonly RoleArea[],
): Record<RoleAreaField, boolean> {
  return Object.fromEntries(
    ROLE_AREAS.map((area) => [
      ROLE_AREA_FIELDS[area],
      !leftOutOf.includes(area),
    ]),
  ) as Record<RoleAreaField, boolean>;
}

/** One channel a new tenant is seeded with: `DEFAULT_CHANNELS`' shape. */
export interface TenantSeedChannel {
  name: string;
  description: string;
  who_can_see: SeededChannelAccess;
  who_can_post: SeededChannelAccess;
}

/**
 * What `ChapterService.create` seeds a new tenant with. A chapter's is
 * {@link CHAPTER_SEED}; a council's comes from its role pack
 * (`CouncilService`, #5933). Exactly one role must carry the `PRESIDENT`
 * key: the founder holds it, and `founderAlsoHolds` picks what else.
 */
export interface TenantSeed {
  tiers: readonly { name: string; permissions: readonly string[] }[];
  roles: readonly TenantSeedRole[];
  channels: readonly TenantSeedChannel[];
  founderAlsoHolds: (role: {
    system_key: string | null;
    name: string;
  }) => boolean;
  /**
   * What the caller adds to the tenant beyond the seed. It runs once the
   * tenant's channels exist and before its founder moves in, so a tenant with
   * somebody in it has it (#8873). A rejection undoes the tenant.
   */
  beforeFounder?: (tenant: Chapter) => Promise<void>;
}

export const CHAPTER_SEED: TenantSeed = {
  tiers: STARTING_ROLE_TIERS,
  roles: DEFAULT_SYSTEM_ROLES,
  channels: DEFAULT_CHANNELS,
  founderAlsoHolds: (role) => role.system_key === SystemRoleKeys.MEMBER,
};

/**
 * Hex equality, case-folded.
 *
 * `#8B0000` and `#8b0000` are the same colour and derive a byte-identical
 * palette, but they are different strings. Chapters seeded from the directory
 * store uppercase, while `<input type="color">` always reports lowercase — so a
 * strict compare made *re-picking the same swatch* look like an edit and posted
 * a "chapter profile updated" card to the whole chapter for a no-op.
 */
function isSameAccent(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return a.toLowerCase() === b.toLowerCase();
}

const BRANDING_BUCKET = 'branding';

/**
 * How old an unconfirmed logo upload must be before a confirm sweeps it
 * (#2592). A signed upload URL lives for two hours, so an upload younger than
 * a day may still have its own confirm coming, possibly another officer's.
 */
const LOGO_UPLOAD_GRACE_MS = 24 * 60 * 60 * 1000;

/** The chapter's folder in the `branding` bucket; every logo object sits directly in it. */
function logoFolder(chapterId: string): string {
  return `chapters/${chapterId}/branding`;
}

const CHANNEL_SEEDING_ERROR_MESSAGE =
  'Unable to create default chat channels for this chapter';

export interface ChapterMembershipSummary {
  member_id: string;
  chapter_id: string;
  role_ids: string[];
  has_completed_onboarding: boolean;
  /**
   * `MODULE_CATALOG` keys whose ops-setup nudge this member has dismissed in
   * this chapter (#492). Rides this summary rather than getting its own read
   * for the same reason `has_completed_onboarding` does: chat home already
   * holds the membership, and a dedicated request per session would be a
   * round trip to decide whether to render one card.
   */
  dismissed_ops_nudges: string[];
  // Projected, not the raw row: this endpoint has no billing permission, and
  // an unprojected chapter here leaked the same identifiers `/current` did
  // (#930). See `chapter-member-view.ts`.
  chapter: ChapterMemberView;
  /**
   * The tenant's current slug (#5918), what its pages will live
   * under as `/c/<slug>/…`. Every tenant has one from 20261123194106 on;
   * null only if the registry read finds none.
   */
  slug: string | null;
  /** `chapters.kind`: a chapter or a council. */
  kind: TenantKind;
  /**
   * The tenant's school. Null until the school layer lands (#5835); the key
   * is here now so step 2's clients are written against the final shape.
   */
  school: null;
}

@Injectable()
export class ChapterService {
  private readonly logger = new Logger(ChapterService.name);

  constructor(
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(ROLE_REPOSITORY) private readonly roleRepo: IRoleRepository,
    @Inject(ROLE_TIER_REPOSITORY)
    private readonly roleTierRepo: IRoleTierRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: IStorageProvider,
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly auditLog: ChapterAuditLogService,
    @Inject(TENANT_SLUG_REPOSITORY)
    private readonly tenantSlugRepo: ITenantSlugRepository,
    @Inject(CHAPTER_DIRECTORY_REPOSITORY)
    private readonly directoryRepo: IChapterDirectoryRepository,
  ) {}

  /**
   * Persist the caller's active chapter so `custom_access_token_hook` can stamp
   * it into subsequent access tokens as the authoritative `active_chapter_id`
   * claim (spec/behavior/multi-tenancy.md).
   *
   * Membership is validated here because the claim becomes authoritative: a
   * chapter the caller cannot join must never reach the token. The caller must
   * refresh their session afterwards — the claim only changes when a token is
   * issued, so without a refresh the previous one stands until it expires.
   *
   * Any tenant kind (#5933, settling #5925's review note): the switcher lists
   * councils too, and a choice made there is saved as `active_chapter_id`
   * whatever it names. Membership is the check; a route
   * that doesn't serve the chosen kind refuses it on its own
   * (`ChapterGuard`), and the token hook never defaults to a council.
   */
  async setActiveChapter(userId: string, chapterId: string): Promise<void> {
    const membership = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    if (!membership) {
      throw new NotAllowedError('You are not a member of this chapter');
    }

    await this.userRepo.update(userId, { active_chapter_id: chapterId });
  }

  async findById(id: string): Promise<Chapter> {
    const chapter = await this.chapterRepo.findById(id);
    if (!chapter) throw new NotFoundError('Chapter not found');
    return chapter;
  }

  /**
   * `findById` plus the two computed fields `GET /v1/chapters/current` adds:
   * a signed URL for the chapter logo, and the organization's directory name
   * (`resolveOrgName`, one `chapter_directory` read when the chapter has a
   * directory row). Each degrades to null on its own failure.
   *
   * The `branding` bucket is private, so `logo_path` on its own renders
   * nothing — a client has no way to sign it. Mirrors the download-URL
   * resolution in `ChapterDocumentService.findById`.
   *
   * A storage failure resolves `logo_url` to null rather than throwing: the
   * logo is decoration on a payload that also carries name, subscription
   * status, and config, and failing the whole chapter read over an
   * unreachable asset would blank the caller's entire shell.
   */
  async findByIdWithLogoUrl(
    id: string,
  ): Promise<
    ChapterMemberView & { logo_url: string | null; org_name: string | null }
  > {
    const chapter = await this.findById(id);
    const [logo_url, org_name] = await Promise.all([
      this.resolveLogoUrl(chapter),
      this.resolveOrgName(chapter),
    ]);
    return {
      // Projected rather than spread. `findById` returns `select('*')`, and
      // this is the one caller whose result reaches a member-permissioned
      // route — see `chapter-member-view.ts` (#930).
      ...toChapterMemberView(chapter),
      logo_url,
      org_name,
    };
  }

  /**
   * The organization a chapter created from the directory belongs to, read
   * off the directory row it was created from (#3372). The accent pickers key
   * the organization's colors on it; the chapter's own name only matches
   * until an officer renames it ("FIJI at RPI").
   *
   * Null for a chapter with no directory row (manual entry), and, like the
   * logo, null rather than a failed read when the lookup fails: the pickers
   * then offer the presets, as they did before.
   */
  private async resolveOrgName(chapter: Chapter): Promise<string | null> {
    if (!chapter.directory_id) return null;

    try {
      return await this.directoryRepo.findOrgNameById(chapter.directory_id);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Could not read the directory organization for chapter ${chapter.id}`,
        error,
      );
      return null;
    }
  }

  private async resolveLogoUrl(chapter: Chapter): Promise<string | null> {
    if (!chapter.logo_path) return null;

    try {
      return await this.storageProvider.getSignedDownloadUrl(
        BRANDING_BUCKET,
        chapter.logo_path,
      );
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Could not sign logo for chapter ${chapter.id}`,
        error,
      );
      return null;
    }
  }

  async listForUser(userId: string): Promise<ChapterMembershipSummary[]> {
    const memberships = await this.memberRepo.findByUser(userId);
    if (!memberships.length) {
      return [];
    }

    const chapterIds = memberships.map((member) => member.chapter_id);
    const [chapters, slugs] = await Promise.all([
      this.chapterRepo.findByIds(chapterIds),
      this.tenantSlugRepo.findCurrentByChapterIds(chapterIds),
    ]);
    const chaptersById = new Map(
      chapters.map((chapter) => [chapter.id, chapter]),
    );
    const slugByChapter = new Map(
      slugs.map((row) => [row.chapter_id, row.slug]),
    );

    return memberships.flatMap((member) => {
      const chapter = chaptersById.get(member.chapter_id);
      if (!chapter) {
        return [];
      }

      return [
        this.mapMembershipSummary(
          member,
          chapter,
          slugByChapter.get(chapter.id) ?? null,
        ),
      ];
    });
  }

  async create(
    userId: string,
    data: { name: string; university: string; config: Partial<Chapter> },
    seed: TenantSeed = CHAPTER_SEED,
  ): Promise<Chapter> {
    const { name, university, config } = data;
    // `config` carries the customization columns (archetype, branding, palette,
    // enabled_modules, …) the onboarding flow sets, or a council's own fields
    // (`CouncilService`, #5933). Onboarding and council creation are the
    // API's only callers since the config-less `POST /v1/chapters` was
    // deleted (#2608). The type still accepts `{}`, and the demo seed inserts
    // chapters outside the API with no palette, so readers keep their
    // no-palette fallbacks.
    const chapter = await this.chapterRepo.create({
      name,
      university,
      ...config,
      // A chapter starts in its free period, with everything working, rather
      // than at the schema default `incomplete`, which refuses every paid-ops
      // write. The database gives it that period's end as it is inserted
      // (`chapters_start_billing`, #8877). Last, so no config key can
      // override it.
      subscription_status: 'active',
    });

    try {
      await this.seedTenant(userId, chapter, seed);
    } catch (error) {
      // A row left behind would hold its directory row, or its council type
      // at its school, for good with nobody in it, and refuse its own
      // founder's next try (#5933, #8873). So it goes, and the cascade takes
      // everything seeded under it.
      const deleted = await this.chapterRepo
        .deleteUnopened(chapter.id)
        .catch((cleanup) => {
          reportCaughtFailure(this.logger, {
            level: 'error',
            site: 'tenant-seed-cleanup',
            message: `Failed to delete tenant ${chapter.id} after its seed failed`,
            error: cleanup,
          });
          return true;
        });
      if (deleted) throw error;
      // It refused: the founder is in it. They move in last, so the write
      // landed and only its answer was lost, and the tenant is whole.
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'tenant-seed-answer-lost',
        message: `Tenant ${chapter.id} was seeded, but the last write's answer was lost`,
        error,
      });
    }

    return chapter;
  }

  /**
   * Seeds a new tenant's tiers, roles, channels and founder membership, in
   * that order: the founder moves in last, so a chapter with someone in it is
   * always a whole one. A second try at the same chapter reads it that way
   * (`ChapterOnboardingService`, #8873).
   */
  private async seedTenant(
    userId: string,
    chapter: Chapter,
    seed: TenantSeed,
  ): Promise<void> {
    // The starting tiers are rows from here on: the chapter can rename,
    // reorder, add and delete them, so they are matched to the seeded roles by
    // the position they were just inserted with and never looked up by name.
    const tiers = await this.roleTierRepo.createMany(
      seed.tiers.map((tier, index) => ({
        chapter_id: chapter.id,
        position: index + 1,
        name: tier.name,
        permissions: [...tier.permissions],
      })),
    );
    const tierIdByPosition = new Map(
      tiers.map((tier) => [tier.position, tier.id]),
    );

    const rolesData = seed.roles.map((roleDef) => {
      const tierId =
        roleDef.starting_tier === null
          ? null
          : tierIdByPosition.get(roleDef.starting_tier + 1);
      if (tierId === undefined) {
        // caught-failure-exempt: rethrown; AllExceptionsFilter reports the 5xx
        this.logger.error(
          `Starting tier missing for role ${roleDef.system_key ?? roleDef.name} in chapter ${chapter.id}`,
        );
        throw new InternalFaultError(
          'Failed to create the starting role tiers',
        );
      }
      return {
        chapter_id: chapter.id,
        name: roleDef.name,
        system_key: roleDef.system_key,
        tier_id: tierId,
        // What the role holds beyond its tier. The database writes
        // `permissions` from the tier and these; the list is sent as well so
        // the insert states what the role should end up with.
        permission_overrides: Object.fromEntries(
          roleDef.extra_permissions.map((permission) => [permission, true]),
        ),
        permissions: [
          ...new Set<string>([
            ...(roleDef.starting_tier === null
              ? []
              : (seed.tiers[roleDef.starting_tier]?.permissions ?? [])),
            ...roleDef.extra_permissions,
          ]),
        ],
        is_system: roleDef.is_system,
        display_order: roleDef.display_order,
        color: roleDef.color ?? null,
        // Every seeded role is mentionable unless its definition says not.
        mentionable: roleDef.mentionable ?? true,
        ...seededInclusion(roleDef.left_out_of ?? []),
      };
    });

    const roles = await this.roleRepo.createMany(rolesData);

    if (!roles || roles.length === 0) {
      // caught-failure-exempt: rethrown; AllExceptionsFilter reports the 5xx
      this.logger.error(
        `Failed to create default roles for chapter ${chapter.id}`,
      );
      throw new InternalFaultError('Failed to create default roles');
    }

    const presidentRole = roles.find(
      (r) => r.system_key === SystemRoleKeys.PRESIDENT,
    );
    if (!presidentRole) {
      // caught-failure-exempt: rethrown; AllExceptionsFilter reports the 5xx
      this.logger.error(
        `President role missing after default role creation for chapter ${chapter.id}`,
      );
      throw new InternalFaultError(
        'President role not found during chapter creation',
      );
    }
    // Who can see and post in each seeded channel, named by the tiers and
    // the Alumni role just created (#3722). `type` and `is_read_only` are
    // written to match; the database checks they do.
    const alumniRole = roles.find(
      (r) => r.system_key === SystemRoleKeys.ALUMNI,
    );
    const seededList = (access: SeededChannelAccess): string[] | null => {
      if (access === null) return null;
      const entries = access.tiers.map((position) => {
        const tierId = tierIdByPosition.get(position + 1);
        if (!tierId) {
          throw new InternalFaultError(
            'Failed to create the starting role tiers',
          );
        }
        return channelAccessEntry('tier', tierId);
      });
      if ('alumni' in access && access.alumni && alumniRole) {
        entries.push(channelAccessEntry('role', alumniRole.id));
      }
      return normalizeChannelAccessList(entries);
    };
    // One insert gives every row the same `created_at`, and the channel list
    // reads oldest first, so a tie fell to the random id and each new chapter
    // listed these in its own order (#8752). A millisecond apart, they read
    // in the seed's order.
    const seededAt = Date.now();
    const defaultChannels: Partial<ChatChannel>[] = seed.channels.map(
      (channelDef, index) => ({
        chapter_id: chapter.id,
        created_at: new Date(seededAt + index).toISOString(),
        name: channelDef.name,
        description: channelDef.description,
        ...channelAccessColumns(
          seededList(channelDef.who_can_see),
          seededList(channelDef.who_can_post),
        ),
      }),
    );

    try {
      await this.channelRepo.createMany(defaultChannels);
    } catch (err) {
      // caught-failure-exempt: rethrown; AllExceptionsFilter reports the 5xx
      logThrowable(
        this.logger,
        'error',
        `Failed to insert default chat channels for chapter ${chapter.id}`,
        err,
      );
      throw new InternalFaultError(CHANNEL_SEEDING_ERROR_MESSAGE, {
        cause: toReportableError(err),
      });
    }

    await seed.beforeFounder?.(chapter);

    // A chapter's founder is an active too (#5802), so their profile carries
    // a base role; a council's holds the title they picked (#5933). The
    // database appends Everyone.
    await this.memberRepo.create({
      user_id: userId,
      chapter_id: chapter.id,
      role_ids: [
        presidentRole.id,
        ...roles
          .filter((role) => seed.founderAlsoHolds(role))
          .map((role) => role.id),
      ],
      has_completed_onboarding: true,
    });
  }

  async update(
    id: string,
    data: Partial<Chapter>,
    /**
     * The member saving the form. Required rather than optional: this route is
     * only ever reached by an authenticated officer, and an audit row whose
     * actor defaulted to `null` would be indistinguishable from a genuine
     * system write (`ChapterAuditLogService`'s `actorUserId` contract).
     */
    actorUserId: string,
  ): Promise<{
    chapter: Chapter;
    /**
     * Accent-engine §8 text-contrast checks that came back below AA for this
     * save's generated accent, or empty, named as `disclosedContrastChecks`
     * names them. Empty in effectively every real case — the
     * generator's text roles are contrast-correct by construction for the
     * whole directory-seed corpus and every hue this repo has sampled — but an
     * officer can enter arbitrary hex, and the guarantee is by construction,
     * not by proof (#1183). The save still succeeds either way: §8 forbids a
     * runtime substitution here, this is disclosure, not correction.
     */
    failedContrastChecks: FailedContrastCheck[];
  }> {
    // Read once, up front, on every path — not only the accent path, which is
    // the only one that used to need it. The audit diff (#486) has to compare
    // against the stored row to tell a real edit from a re-save, and the
    // accent branch below then reuses this same read rather than issuing a
    // second one.
    const existing = await this.chapterRepo.findById(id);

    if (!data.accent_color) {
      const chapter = await this.chapterRepo.update(id, data);
      await this.recordProfileAudit(id, actorUserId, existing, data);
      return { chapter, failedContrastChecks: [] };
    }

    // No contrast gate here any more, and its removal is the point rather than
    // an oversight. `accent_color` is now a mirror of `branding.colors.accent`,
    // which is deliberately not contrast-gated (spec/behavior/branding.md): it
    // is the accent engine's seed, and gating it would reject most organizations'
    // colors (49 of the 50 chapters in the first directory seed).
    //
    // Keeping the gate on only this path made the column reachable in a state
    // it then refused to accept: onboarding, the config PATCH, and the backfill
    // all write it without checking, so a chapter created with a light gold
    // could never re-save its own accent from Settings — the form resends the
    // stored value and got a 400 telling the officer to pick a darker color
    // they had never picked. One value cannot have two different validities
    // depending on which door it came through.
    //
    // Why there is no contrast gate on save, and what legibility is and isn't
    // guaranteed: `spec/behavior/branding.md` § Accent Color.

    // `branding.colors.accent` is the authoritative accent (#795) and this
    // column mirrors it, so a Settings edit — the one path that writes the
    // column directly — has to carry the value back the other way. Without
    // this the two stores diverge the moment anyone touches Settings, which is
    // exactly how the original bug presented.
    const branding = (existing?.branding ?? {}) as {
      colors?: Record<string, string>;
    };
    // Spread first so every other stored key survives — including a legacy
    // `dark` written before the #920 slice-9 cutover removed the second brand
    // colour. Those values are inert (nothing reads them) but they are the
    // tenant's stored data, so an accent save preserves rather than prunes them.
    const colors: Record<string, string> = {
      ...(branding.colors ?? {}),
      accent: data.accent_color,
    };

    // Recompute the palette on the same write that changes the accent.
    //
    // This is the only door the accent editor uses — Settings sends
    // `PATCH /v1/chapters/current { accent_color }`, not the config PATCH — so
    // without this `theme_palette` stays frozen at whatever onboarding derived.
    // That was survivable while every client re-derived the accent from
    // `accent_color` itself, and stopped being survivable the moment a client
    // started reading the generated scale: mobile would paint the wizard's
    // original colour forever, with no in-product way to change it.
    //
    // `buildChapterPalette` never throws and always yields the accent map, so
    // this cannot turn a legitimate accent save into a failed request.
    const build = buildChapterPalette({ accent: colors.accent });
    logChapterPaletteWarnings(
      this.logger,
      `for chapter ${id}`,
      data.accent_color,
      build,
    );

    const chapter = await this.chapterRepo.update(id, {
      ...data,
      branding: { ...branding, colors },
      ...chapterPaletteColumns(build),
    });

    // The branding mirror is a second, independent change this same request
    // makes, and it does not always move with the column: a chapter carrying
    // the #795 divergence has `branding.colors.accent` different from
    // `accent_color`, so re-saving the stored column value still repaints every
    // branded surface. Recorded explicitly so that save is not invisible.
    // Only when the mirror already held a value AND it moved. `chapters.branding`
    // is `jsonb not null default '{}'`, and the #795 backfill only touched rows
    // whose `branding->'colors'->>'accent'` was already non-null — so a chapter
    // that never went through an onboarding branding step has `accent_color` set
    // and `branding = {}`. Treating that absent mirror as a change would fire on
    // *every* accent save for those chapters, re-opening the very no-op card the
    // case-fold fix above closes. Populating the mirror for the first time is
    // the system catching up, not an edit the officer made.
    const previousBrandingAccent = branding.colors?.accent ?? null;
    const brandingAccentChanged =
      previousBrandingAccent !== null &&
      !isSameAccent(previousBrandingAccent, colors.accent);

    await this.recordProfileAudit(
      id,
      actorUserId,
      existing,
      data,
      brandingAccentChanged
        ? {
            'branding.colors.accent': {
              from: previousBrandingAccent,
              to: colors.accent,
            },
          }
        : undefined,
    );

    return { chapter, failedContrastChecks: disclosedContrastChecks(build) };
  }

  /**
   * Audit a Settings → Organization → "Chapter profile" save (#486).
   *
   * Chunk 06 routes the four core `chapters` columns through this service
   * while archetype/vocabulary/branding go through `PATCH /chapters/:id/config`,
   * which has always written a `chapter_audit_log` row. That left the 06 brief's
   * "saving any Org field writes one audit row" true of config-backed fields
   * only. This closes the gap on the other door.
   *
   * Written *after* the update lands, so a save that fails leaves no audit row
   * claiming it happened. The inverse — the row failing after a successful
   * update — surfaces as a 500 rather than being swallowed, matching the other
   * writers' convention that an audit failure is never quietly dropped.
   *
   * That ordering has a known residue, recorded rather than glossed (#1599):
   * the update is already committed when the insert fails, so the officer sees
   * a 500 for a save that persisted, and retrying the identical form now
   * produces an empty diff and writes nothing. The change stays unaudited.
   * Closing it needs the row and the update in one transaction, which is not
   * reachable through PostgREST from here. `chapter-config.service.ts` has the
   * same hole for a retry whose update payload comes out empty (the
   * `return existing` in `ChapterConfigService.patchConfig`; a re-sent jsonb
   * field doesn't take it, see below) — so no writer in this codebase
   * actually guarantees "never silently unaudited", and the specs should not
   * be read as promising it.
   *
   * Officers read the row on the Logs page; there is no chat call to make here.
   */
  private async recordProfileAudit(
    chapterId: string,
    actorUserId: string,
    existing: Chapter | null,
    data: Partial<Chapter>,
    /**
     * Changes the caller detected that are not plain column comparisons — today
     * only `branding.colors.accent`, which the accent path rewrites from the
     * same request. Without it a save that repairs a legacy
     * `accent_color` ≠ `branding.colors.accent` divergence (#795) repaints every
     * branded surface in the chapter while the column itself is unchanged, and
     * would produce no audit row at all.
     */
    extra?: Record<string, { from: unknown; to: unknown }>,
  ): Promise<void> {
    // No stored row to diff against means no honest `from` value. The update
    // itself will have thrown for a genuinely missing chapter, so this is
    // defensive rather than a reachable state.
    if (!existing) return;

    const diff: Record<string, { from: unknown; to: unknown }> = {
      ...(extra ?? {}),
    };

    for (const field of AUDITED_PROFILE_FIELDS) {
      const next = data[field];
      if (next === undefined) continue;
      const previous = existing[field];
      if (
        field === 'accent_color'
          ? isSameAccent(previous ?? null, next ?? null)
          : next === previous
      ) {
        continue;
      }
      diff[field] = { from: previous, to: next };
    }

    // Not written when nothing changed. The Settings form re-sends every stored
    // value on save (see the accent_color note above), so without this an
    // officer who opened Settings and pressed Save without editing would log
    // a "chapter profile updated" entry carrying no information.
    //
    // Stated about this writer only, deliberately. Two earlier attempts at this
    // comment characterised `chapter-config.service.ts` and got it wrong both
    // times — it is neither "unconditional" nor the same rule. Its early return
    // (the empty-update `return existing` in `ChapterConfigService.patchConfig`)
    // is gated on an empty *update payload*, not an empty diff, so it still
    // writes a `from`-equals-`to` row for any jsonb field a client re-sends
    // unchanged (#1605). Do not re-describe it here without reading it.
    if (Object.keys(diff).length === 0) return;

    await this.auditLog.record({
      chapterId,
      actorUserId,
      action: 'chapter_profile_updated',
      targetType: 'chapter',
      targetId: chapterId,
      diff,
      memberVisible: true,
    });
  }

  async requestLogoUploadUrl(
    chapterId: string,
    filename: string,
    contentType: string,
  ): Promise<{ signedUrl: string; storagePath: string }> {
    // `fileExtension` trims, as the allowlist does, so the key's extension is
    // the one the allowlist approved (#3066).
    const ext = filename.includes('.') ? fileExtension(filename) : 'png';

    if (!isAllowedUploadMime('image', contentType)) {
      throw new InvalidInputError(
        'Invalid content type. Only images are allowed.',
      );
    }

    if (!isAllowedUploadExtension('image', ext)) {
      throw new InvalidInputError(
        'Invalid file extension. Only image files are allowed.',
      );
    }

    // A fresh key per mint (#2592). The key used to be `logo.<ext>`, fixed per
    // extension, and a signed upload URL can't overwrite an existing object
    // without `upsert` at mint time, so replacing a PNG with another PNG got a
    // 409 from storage (a 500 here). Upserting onto a fixed key isn't the fix
    // either: it would swap the displayed bytes at PUT time, before any
    // confirm and so before any audit row. With a unique key the mint never
    // collides, and confirm stays the only step that changes the logo.
    const storagePath = `${logoFolder(chapterId)}/logo-${crypto.randomUUID()}.${path.basename(ext)}`;

    const signedUrl = await this.storageProvider.getSignedUploadUrl(
      BRANDING_BUCKET,
      storagePath,
      contentType,
    );

    return { signedUrl, storagePath };
  }

  async confirmLogoUpload(
    chapterId: string,
    storagePath: string,
    /** The member confirming the upload; the audit row's actor. */
    actorUserId: string,
  ): Promise<Chapter> {
    const folder = logoFolder(chapterId);
    if (!storagePath.startsWith(`${folder}/`)) {
      throw new InvalidInputError(
        'storage_path must be within the chapter branding folder',
      );
    }
    // A prefix check alone is not containment: `chapters/<id>/branding/../../..`
    // satisfies it and still climbs out, and the stored value is later read back
    // to embed the logo in exported PDFs. Percent-encoded dot segments count —
    // see assertSafeStoragePath for why.
    assertSafeStoragePath(
      storagePath,
      'storage_path must not contain relative path segments',
    );
    const existing = await this.chapterRepo.findById(chapterId);
    if (!existing) throw new NotFoundError('Chapter not found');
    // The upload has to have happened (#2592). Confirm used to take any path
    // under the folder, so it could point `logo_path` at nothing. The listing
    // is direct children only, so a path in a sub-folder is refused here too.
    // The same check `ServiceEntryService` runs on a proof upload.
    const stored = await this.storageProvider.listObjects(
      BRANDING_BUCKET,
      folder,
    );
    if (!stored.some((object) => object.path === storagePath)) {
      throw new InvalidInputError(
        'storage_path does not reference an uploaded logo',
      );
    }
    // A logo can be a phone photo; it keeps no location either (#6470).
    await stripUploadedPhotoMetadata(
      this.storageProvider,
      BRANDING_BUCKET,
      storagePath,
    );
    const chapter = await this.chapterRepo.update(chapterId, {
      logo_path: storagePath,
    });
    // Written on every confirm, `from` equal to `to` included. A confirm that
    // re-sends the stored path changed nothing a member can see, but the row
    // is cheap and a missed change in an audit log is not; the profile diff's
    // skip-if-equal rule would buy nothing here.
    await this.recordLogoAudit(chapterId, actorUserId, 'chapter_logo_updated', {
      from: existing.logo_path ?? null,
      to: storagePath,
    });
    await this.sweepLogoFolder(chapterId, {
      confirmed: storagePath,
      replaced: existing.logo_path ?? null,
      listed: stored,
    });
    return chapter;
  }

  /**
   * Delete what a confirm left behind in the chapter's branding folder, after
   * it has moved `logo_path` (#2592): the logo it replaced, and uploads that
   * were minted and PUT but never confirmed, once they are old enough that no
   * confirm can still be coming for them.
   *
   * Nothing serializes two confirms, so this never trusts its own view of
   * which logo is current. It re-reads the column after its own write, and it
   * spares that path and every recent upload. Two officers replacing the logo
   * at once each delete only the logo they replaced, never each other's
   * upload, so whichever confirm lands last leaves the chapter on an object
   * that exists. The loser's upload stays behind until a later confirm finds
   * it past the grace period. Sweeping everything the listing held, as the
   * first cut did, let each confirm delete the other's object and left the
   * chapter pointing at nothing.
   *
   * After the column update, never before: deleting first would leave the
   * chapter pointing at a deleted object whenever the update failed. A failed
   * delete is logged with the paths it left and doesn't fail the confirm. The
   * logo did change, and with a unique key per upload a stranded object costs
   * storage but blocks no later upload, which a fixed key used to.
   */
  private async sweepLogoFolder(
    chapterId: string,
    {
      confirmed,
      replaced,
      listed,
    }: { confirmed: string; replaced: string | null; listed: StorageObject[] },
  ): Promise<void> {
    let current: string | null;
    try {
      current = (await this.chapterRepo.findById(chapterId))?.logo_path ?? null;
    } catch (error) {
      // Without knowing what is current, deleting anything could delete it.
      logThrowable(
        this.logger,
        'warn',
        `Skipped the logo sweep for chapter ${chapterId}: could not re-read logo_path`,
        error,
      );
      return;
    }
    const keep = new Set([confirmed, current]);
    const cutoff = Date.now() - LOGO_UPLOAD_GRACE_MS;
    const stale = new Set<string>();
    if (replaced && !keep.has(replaced)) stale.add(replaced);
    for (const object of listed) {
      // A null timestamp is "don't know how old", never "old enough".
      if (keep.has(object.path) || !object.createdAt) continue;
      if (object.createdAt.getTime() < cutoff) stale.add(object.path);
    }
    if (stale.size === 0) return;
    const paths = [...stale];
    try {
      await this.storageProvider.deleteFiles(BRANDING_BUCKET, paths);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Could not delete replaced logo objects for chapter ${chapterId} (${paths.join(
          ', ',
        )})`,
        error,
      );
    }
  }

  async deleteLogo(
    chapterId: string,
    /** The member removing the logo; the audit row's actor. */
    actorUserId: string,
  ): Promise<Chapter> {
    const existing = await this.chapterRepo.findById(chapterId);
    if (!existing) throw new NotFoundError('Chapter not found');
    // Object first, then the column: the order `backwork` and chapter
    // documents use. A failure between the two leaves the column naming a
    // deleted object, which a retried DELETE repairs, since the column still
    // points at it. The reverse order strands the object instead.
    if (existing.logo_path) {
      await this.storageProvider.deleteFile(
        BRANDING_BUCKET,
        existing.logo_path,
      );
    }
    const chapter = await this.chapterRepo.update(chapterId, {
      logo_path: null,
    });
    // Only when there was a logo to remove: deleting nothing changes nothing,
    // and a row for it would log an event that never happened.
    if (existing.logo_path) {
      await this.recordLogoAudit(
        chapterId,
        actorUserId,
        'chapter_logo_removed',
        { from: existing.logo_path, to: null },
      );
    }
    return chapter;
  }

  /**
   * Audit a logo change (#2575). The logo routes share the profile edit's
   * permissions, and every other edit behind them writes a member-visible
   * `chapter_audit_log` row, so these do too.
   *
   * Its own actions rather than `chapter_profile_updated`, so the audit log can
   * be filtered to logo changes, and so a removal reads as one. Written after
   * the update lands, like `recordProfileAudit`, and not transactional with it
   * (#1599). The two callers recover differently from a failed insert: a
   * retried confirm writes a row (with `from` equal to `to`), while a retried
   * removal finds no logo and writes none.
   */
  private async recordLogoAudit(
    chapterId: string,
    actorUserId: string,
    action: 'chapter_logo_updated' | 'chapter_logo_removed',
    logoPath: { from: string | null; to: string | null },
  ): Promise<void> {
    await this.auditLog.record({
      chapterId,
      actorUserId,
      action,
      targetType: 'chapter',
      targetId: chapterId,
      diff: { logo_path: logoPath },
      memberVisible: true,
    });
  }

  private mapMembershipSummary(
    member: Member,
    chapter: Chapter,
    slug: string | null,
  ): ChapterMembershipSummary {
    return {
      member_id: member.id,
      chapter_id: member.chapter_id,
      role_ids: member.role_ids,
      has_completed_onboarding: member.has_completed_onboarding,
      // `?? []` because the column was added after these rows existed: a member
      // row read back by a client older than the migration, or from a test
      // fixture that predates it, has no key here. The web contract declares a
      // plain array, so normalizing at the boundary keeps `undefined` from
      // reaching a client.
      dismissed_ops_nudges: member.dismissed_ops_nudges ?? [],
      chapter: toChapterMemberView(chapter),
      slug,
      // `select('*')` reads the column, which is `not null default 'chapter'`.
      kind: chapter.kind ?? 'chapter',
      school: null,
    };
  }
}
