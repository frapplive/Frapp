import { Inject, Injectable, Logger } from '@nestjs/common';
import { buildChapterConfigFromArchetype } from '@repo/org-archetypes';
import type { CustomFieldEntry } from '@repo/org-archetypes';
import {
  CHAPTER_ALREADY_ON_FRAPP_CODE,
  CHAPTER_STILL_OPENING_CODE,
} from '@repo/validation';
import {
  buildChapterPalette,
  chapterPaletteColumns,
  logChapterPaletteWarnings,
  type ChapterBrandingInput,
} from './chapter-palette';
import { buildCustomFieldRows } from './custom-field-provisioning';
import { LEGAL_POLICY_VERSION } from '#domain/constants/legal';
import {
  toChapterMemberView,
  type ChapterMemberView,
} from './chapter-member-view';
import { CHAPTER_SEED, ChapterService } from './chapter.service';
import { ActivationService } from './activation.service';
import { AnalyticsService } from './analytics.service';
import { LegalAcceptanceService } from './legal-acceptance.service';
import { SchoolService } from './affiliation/school.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import type { Chapter } from '#domain/entities/chapter.entity';
import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
import {
  CHAT_CHANNEL_REPOSITORY,
  CHAT_MESSAGE_REPOSITORY,
  type IChatChannelRepository,
  type IChatMessageRepository,
} from '#domain/repositories/chat.repository.interface';
import {
  CUSTOM_FIELD_REPOSITORY,
  type ICustomFieldRepository,
} from '#domain/repositories/custom-field.repository.interface';
import {
  PLAN_CREDIT_REPOSITORY,
  type IPlanCreditRepository,
} from '#domain/repositories/plan-credit.repository.interface';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  COUNCIL_CHAPTER_INVITE_REPOSITORY,
  type ICouncilChapterInviteRepository,
} from '#domain/repositories/council-chapter-invite.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import {
  CHAPTERS_STARTED_PER_USER_PER_DAY,
  DAILY_LIMIT_WINDOW_MS,
} from '#domain/constants/daily-send-limits';
import { rollingWindowRoom, waitPhrase } from '#domain/utils/rolling-window';
import {
  isUniqueViolationOf,
  PG_CHAPTER_START_LIMIT,
} from '#domain/constants/postgres-error-codes';
import {
  CHAPTER_DIRECTORY_REPOSITORY,
  type IChapterDirectoryRepository,
  type NewChapterDirectoryRequest,
} from '#domain/repositories/chapter-directory.repository.interface';
import {
  ConflictError,
  RateLimitedError,
  UnavailableError,
} from '#domain/errors/domain-error';

type Branding = Record<string, unknown>;

/** The daily chapter-start ceiling's refusal (429), on top of its sentence. */
export const CHAPTER_START_LIMIT_CODE = 'chapter.start_daily_limit';

/**
 * How long a chapter with nobody in it may still be a setup that is running.
 * The founder moves in last (`ChapterService.create`), so past this it is
 * what a stopped server left behind.
 */
const SETUP_WINDOW_MS = 2 * 60_000;

/**
 * The unique index that holds one real chapter per directory row
 * (`20261216052333_chapters_directory_id_unique.sql`, #7845), so a race past
 * the read-first check gets the same 409.
 */
const CHAPTERS_DIRECTORY_ID_UNIQUE = 'chapters_directory_id_unique';

function alreadyOnFrapp(): ConflictError {
  return new ConflictError({
    code: CHAPTER_ALREADY_ON_FRAPP_CODE,
    message:
      'This chapter is already on Frapp. Ask a member for their link to join it.',
  });
}

function stillOpening(): UnavailableError {
  return new UnavailableError({
    code: CHAPTER_STILL_OPENING_CODE,
    message: 'This chapter is still being set up. Try again in a moment.',
  });
}

/**
 * What `onboard` answers: the chapter as its members may read it (#930), and
 * whether an earlier try already had it whole.
 */
export type OnboardedChapter = ChapterMemberView & {
  already_started: boolean;
};

/** What the wizard's answers come to. */
interface WizardChoices {
  /** The type applied: the one asked for, or `ifc`. */
  archetype: string;
  branding: Branding;
  customFields: CustomFieldEntry[];
  /** What they write on the chapter's own row. */
  columns: Partial<Chapter>;
}

/**
 * What `onboard` needs from the wizard submit.
 *
 * `accept_terms_privacy` is **required here**, and that is deliberate.
 * `onboard` stamps the chapter's `legal_accepted_at`, `legal_policy_version`
 * and `legal_accepted_by` unconditionally (`spec/behavior/legal.md`), so the
 * acceptance record it writes is only truthful because
 * `ChapterOnboardingDto`'s `@Equals(true)` refused the request otherwise. It
 * also passes the flag to `LegalAcceptanceService.requireOrAccept`, which
 * records the officer's own acceptance on their user row (#2302). Dropping the field from this signature would leave that gate
 * enforceable by exactly one controller, and a second caller — a backfill, a
 * seed, a partner-provisioning route with its own DTO — could then compile a
 * call that writes a legal acceptance for an acceptance that never happened.
 * Keeping it in the signature is what makes such a caller state the claim.
 * (It is `boolean`, not the literal `true`, only so the DTO stays assignable;
 * `@Equals(true)` is what enforces the value.)
 *
 * The interface layer's `ChapterOnboardingDto` is the validated wire shape and
 * stays there: the application layer may not import it (dependency-cruiser
 * `api-application-not-to-interface`), and `ChapterController.onboard` is where the two
 * meet. That call site checks assignability, which is **one-directional**:
 * it catches a field this type requires that the DTO stopped supplying, and
 * it does not catch a field added to the DTO and never added here — that one
 * validates on the wire and is silently dropped before it reaches this
 * service. Widen the DTO and this type together.
 */
export interface ChapterOnboardingInput {
  /** Chapter display name (org name). */
  name: string;
  /** University / institution name. */
  university: string;
  /** Org archetype key (`ifc`, `npc`, …). Defaults to `ifc` when omitted. */
  org_archetype?: string;
  /** `chapter_directory` row id when the wizard matched a listed chapter. */
  directory_id?: string;
  /** The school picked for a chapter added by hand; a directory row wins. */
  school_id?: string;
  branding?: ChapterBrandingInput;
  /** The slug in the link that brought them here (`broughtByPath`). */
  brought_by?: string;
  /** The admin accepted the Terms of Service and Privacy Policy. See above. */
  accept_terms_privacy: boolean;
}

/**
 * Orchestrates the onboarding wizard submit (Chunk 03), entirely on the cold
 * path (NestJS + service-role Supabase), not the chat hot path:
 *  1. materialize the chapter config from the archetype seed,
 *  2. create the chapter (+ default roles / channels via
 *     ChapterService.create) and, before its founder moves in, seed the
 *     archetype's default custom fields and link the school the founder
 *     picked (#5929),
 *  3. post a one-time welcome system_audit message into #general,
 *  4. for manual-entry chapters (no directory match), record a
 *     chapter_directory_requests row so the curated seed can be backfilled.
 */
@Injectable()
export class ChapterOnboardingService {
  private readonly logger = new Logger(ChapterOnboardingService.name);

  constructor(
    private readonly chapterService: ChapterService,
    @Inject(CUSTOM_FIELD_REPOSITORY)
    private readonly customFieldRepo: ICustomFieldRepository,
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messageRepo: IChatMessageRepository,
    @Inject(CHAPTER_DIRECTORY_REPOSITORY)
    private readonly directoryRepo: IChapterDirectoryRepository,
    private readonly activation: ActivationService,
    private readonly legalAcceptance: LegalAcceptanceService,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    private readonly schools: SchoolService,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    @Inject(PLAN_CREDIT_REPOSITORY)
    private readonly planCredits: IPlanCreditRepository,
    @Inject(COUNCIL_CHAPTER_INVITE_REPOSITORY)
    private readonly councilInvites: ICouncilChapterInviteRepository,
    private readonly analytics: AnalyticsService,
  ) {}

  async onboard(
    userId: string,
    dto: ChapterOnboardingInput,
    verifiedEmail: string | null = null,
  ): Promise<OnboardedChapter> {
    const choices = this.choicesOf(dto);
    // Before the daily ceiling, so a founder's second try at a chapter that
    // did open is never told they have started too many.
    const started = await this.alreadyStarted(userId, dto);
    if (started) return this.openAgain(userId, dto, choices, started);
    const refusal = await this.chapterStartRefusal(userId);
    if (refusal) throw refusal;

    // The same checkbox is also the founding officer's own acceptance (#2302),
    // recorded on their user row before the chapter and their membership
    // exist, so no member is ever created without one. The chapter-level
    // stamp below stays: it is the officer agreeing for the chapter.
    await this.legalAcceptance.requireOrAccept(
      userId,
      dto.accept_terms_privacy,
    );

    const config: Partial<Chapter> = {
      ...choices.columns,
      directory_id: dto.directory_id ?? null,
      // FRA-17: stamp Terms/Privacy acceptance from the session actor + server
      // clock. The DTO's @Equals(true) guarantees the admin accepted before we
      // reach here, so we set it unconditionally; we never trust a
      // client-supplied timestamp or policy version.
      legal_accepted_at: new Date().toISOString(),
      legal_policy_version: LEGAL_POLICY_VERSION,
      legal_accepted_by: userId,
    };

    let chapter: Chapter;
    try {
      chapter = await this.chapterService.create(
        userId,
        { name: dto.name, university: dto.university, config },
        {
          ...CHAPTER_SEED,
          beforeFounder: async (made) => {
            await this.furnish(made.id, userId, dto, choices.customFields);
            if (dto.directory_id && verifiedEmail) {
              await this.claimCouncilInvites(made.id, verifiedEmail);
            }
          },
        },
      );
    } catch (error) {
      // Two submits for the same directory row at once both pass the read
      // above; the unique index refuses the second create (#7845). It may be
      // the founder's own first try, so the read answers again.
      if (isUniqueViolationOf(error, CHAPTERS_DIRECTORY_ID_UNIQUE)) {
        const first = await this.alreadyStarted(userId, dto);
        if (first) return this.openAgain(userId, dto, choices, first);
        throw stillOpening();
      }
      // Submits that arrive together all pass the count above; the database
      // counts again under a lock on the starter and refuses the one past
      // the ceiling (`20261117172019_daily_limits_counted_under_lock.sql`).
      throw await this.startLimitFromCreateError(error, userId);
    }

    await this.recordOpened(chapter.id, choices);
    await this.greet(userId, dto, choices, chapter);
    return { ...toChapterMemberView(chapter), already_started: false };
  }

  /**
   * A founder's second try at a chapter their first one made (#8873). They
   * may have picked another colour or kind in between, so while nobody else
   * is in it, what they chose last is what the chapter gets. A first try that
   * stopped just after they moved in never greeted the chapter, so this one
   * does.
   */
  private async openAgain(
    userId: string,
    dto: ChapterOnboardingInput,
    choices: WizardChoices,
    first: Chapter,
  ): Promise<OnboardedChapter> {
    const alone = (await this.memberRepo.countByChapter(first.id)) === 1;
    const chapter = alone
      ? await this.chapterRepo.update(first.id, choices.columns)
      : first;
    const unfinished = await this.recordOpened(chapter.id, choices);
    if (unfinished) await this.greet(userId, dto, choices, chapter);
    return { ...toChapterMemberView(chapter), already_started: !unfinished };
  }

  private choicesOf(dto: ChapterOnboardingInput): WizardChoices {
    // buildChapterConfigFromArchetype deep-clones (structuredClone) the seed,
    // so per-chapter edits never leak back into the shared catalog.
    const seed = buildChapterConfigFromArchetype(dto.org_archetype ?? 'ifc');
    const branding = this.normalizeBranding(dto.branding);
    const colors = (branding.colors ?? {}) as { accent?: string };
    return {
      archetype: seed.archetype,
      branding,
      customFields: seed.customFields,
      columns: {
        org_archetype: seed.archetype,
        enabled_modules: seed.modules,
        // `vocabulary`/`theme_palette` are stored as loose jsonb
        // (Record<string, unknown>) but sourced from fixed-key interfaces
        // (VocabularyDefaults/ChapterPalette) that carry no index signature, so
        // widen through `unknown` to keep the assignment type-check deterministic.
        vocabulary: seed.vocabulary as unknown as Record<string, unknown>,
        branding,
        // #795: the wizard's accent never reached `chapters.accent_color`, so the
        // column kept its schema default `#2563EB` and every surface reading it —
        // the dashboard shell, mobile branding, the membership summary — showed
        // Royal Blue for a chapter that had chosen something else. `branding` is
        // authoritative; this mirrors it into the column in the same write.
        ...(colors.accent ? { accent_color: colors.accent } : {}),
        // Always present now: `buildChapterPalette` yields at least the accent
        // map even for a chapter that supplied no colours, because §3 defines the
        // no-accent case as the house seed run through the same pipeline. The
        // conditional spread this replaced could never be false. Stamped with
        // the engine version in the same spread (#1165), so a new chapter is
        // never mistaken for a stale one by the palette sweep.
        ...this.buildPalette(colors),
      },
    };
  }

  /**
   * What a chapter from the wizard has beyond its roles and channels, written
   * before its founder moves in, so one with somebody in it has it all.
   *
   * Best-effort, as is {@link greet}: a failed write must not undo the
   * chapter, so each rejection (a PostgREST error the repository threw, or
   * fetch/DNS/TLS) is logged and reported to Sentry here, and nowhere else.
   * The field seed reports at `error`, not `warn`: a failure is silent from
   * the officer's side, nothing retries it, and it fails for *every* chapter,
   * not one, since the rows are identical each time. A wrong conflict target
   * or a renamed column would otherwise seed nothing indefinitely with no
   * signal above debug noise.
   */
  private async furnish(
    chapterId: string,
    userId: string,
    dto: ChapterOnboardingInput,
    customFields: readonly CustomFieldEntry[],
  ): Promise<void> {
    await this.provisionCustomFields(chapterId, customFields).catch((err) =>
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'onboarding-custom-field-seed',
        message: 'Failed to provision archetype custom fields',
        error: err,
      }),
    );
    // Picking the school in set-up confirms it: the founder is the chapter's
    // officer (school-layer.md § 2.4). It joins no council; it lets the
    // school's councils find the chapter, and once the school has a verified
    // email domain the chapter's interest form takes only its addresses. A
    // failure here is reported and moves on, since an officer can link the
    // school in Settings.
    if (dto.directory_id || dto.school_id) {
      await this.schools
        .linkFoundersSchool(
          chapterId,
          { directoryId: dto.directory_id, schoolId: dto.school_id },
          userId,
        )
        .catch((err) =>
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'onboarding-school-link',
            message: "Failed to link the chapter's school",
            error: err,
          }),
        );
    }
  }

  /**
   * A council's invite to this chapter, sent to the founder's own verified
   * address, becomes a link that waits on their answer (#9071). Best-effort:
   * without it the council invites the chapter like any other.
   */
  private async claimCouncilInvites(
    chapterId: string,
    verifiedEmail: string,
  ): Promise<void> {
    try {
      const links = await this.councilInvites.acceptForFounder(
        chapterId,
        verifiedEmail,
      );
      for (const link of links) {
        void this.analytics.trackForChapter(
          'council_link_changed',
          link.council_id,
          { side: 'council', status: 'proposed', asked_by: 'council' },
        );
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'onboarding-council-invite',
        message: "Failed to claim the founder's council invite",
        error,
      });
    }
  }

  /**
   * Step 1 of the activation funnel (#267), and the chapter's lasting mark
   * that its founder got in (`wasUsed`, #8873): true the first time only.
   * Recorded here rather than in ChapterService.create so it counts *wizard*
   * completions specifically — the flow the funnel is measuring — and not
   * chapters created by any other caller (tests, seeds, future admin tooling).
   */
  private recordOpened(
    chapterId: string,
    { archetype }: WizardChoices,
  ): Promise<boolean> {
    return this.activation.record(
      chapterId,
      'activation-onboarding-submitted',
      { archetype },
    );
  }

  /** The welcome post, and a request to list a chapter the directory lacks. */
  private async greet(
    userId: string,
    dto: ChapterOnboardingInput,
    { archetype, branding }: WizardChoices,
    chapter: Chapter,
  ): Promise<void> {
    await this.postWelcomeMessage(chapter.id, chapter.name, branding).catch(
      (err) =>
        reportCaughtFailure(this.logger, {
          level: 'warning',
          site: 'onboarding-welcome-message',
          message: 'Failed to post onboarding welcome message',
          error: err,
        }),
    );
    if (dto.brought_by) {
      await this.planCredits
        .recordReferral(chapter.id, dto.brought_by)
        .catch((err) =>
          // `error`: nothing retries it, and both chapters lose their months.
          reportCaughtFailure(this.logger, {
            level: 'error',
            site: 'onboarding-brought-by',
            message: `Failed to record who brought chapter ${chapter.id} in`,
            error: err,
          }),
        );
    }
    if (!dto.directory_id) {
      await this.recordDirectoryRequest(
        chapter.id,
        userId,
        dto,
        branding,
        archetype,
      ).catch((err) =>
        // `error`: silent from the officer's side, and nothing retries it.
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'onboarding-directory-request',
          message: 'Failed to record chapter directory request',
          error: err,
        }),
      );
    }
  }

  /**
   * The chapter this submit is a second try at, or null when there is none
   * and one may be made (#8873). For a day, a founder whose first answer
   * never arrived gets the chapter it made. One that stopped before anybody
   * got in is cleared away. Someone else's chapter is still a 409.
   */
  private async alreadyStarted(
    userId: string,
    dto: ChapterOnboardingInput,
  ): Promise<Chapter | null> {
    const standing = dto.directory_id
      ? await this.chapterRepo.findByDirectoryId(dto.directory_id)
      : await this.startedByHand(userId, dto);
    if (!standing) return null;

    const met = await this.meetStanding(
      userId,
      standing,
      await this.chapterRepo.wasUsed(standing.id),
    );
    // Somebody is in it, or was. By hand, nothing says it is the same chapter.
    if (met === 'taken' && dto.directory_id) throw alreadyOnFrapp();
    return met === 'theirs' ? standing : null;
  }

  /**
   * What a start finds where a chapter or council already stands: `theirs`,
   * whole, from a first try in the last day; `taken`, because somebody used
   * it (`used`); or `cleared`, one that stopped before anybody got in, which
   * is deleted here. Council creation (#8895) asks the same.
   */
  async meetStanding(
    userId: string,
    standing: Pick<Chapter, 'id' | 'created_at' | 'legal_accepted_by'>,
    used: boolean,
  ): Promise<'theirs' | 'taken' | 'cleared'> {
    const age = Date.now() - Date.parse(standing.created_at);
    if (
      standing.legal_accepted_by === userId &&
      age < DAILY_LIMIT_WINDOW_MS &&
      (await this.memberRepo.findByUserAndChapter(userId, standing.id))
    ) {
      return 'theirs';
    }
    if (used) return 'taken';
    if (age < SETUP_WINDOW_MS) throw stillOpening();
    return (await this.chapterRepo.deleteUnopened(standing.id))
      ? 'cleared'
      : 'taken';
  }

  /**
   * A chapter described by hand has no directory row to know it by, so it is
   * the founder's own from the last day with the same name, school and
   * designation.
   */
  private async startedByHand(
    userId: string,
    dto: ChapterOnboardingInput,
  ): Promise<Chapter | null> {
    const same = (stored: unknown, typed: string | undefined) =>
      (typeof stored === 'string' ? stored : '').trim().toLowerCase() ===
      (typed ?? '').trim().toLowerCase();
    const started = await this.startedToday(userId, new Date());
    return (
      started.findLast(
        (chapter) =>
          chapter.kind !== 'council' &&
          !chapter.directory_id &&
          same(chapter.name, dto.name) &&
          same(chapter.university, dto.university) &&
          same(chapter.branding?.designation, dto.branding?.designation),
      ) ?? null
    );
  }

  private startedToday(userId: string, now: Date): Promise<Chapter[]> {
    return this.chapterRepo.findStartedByUserSince(
      userId,
      new Date(now.getTime() - DAILY_LIMIT_WINDOW_MS),
    );
  }

  /**
   * What a failed tenant create throws: the daily ceiling's 429 when the
   * database's lock refused it (`FR429`), else the error itself. Chapter
   * onboarding and council creation (#5933) share the ceiling and this.
   */
  async startLimitFromCreateError(
    error: unknown,
    userId: string,
  ): Promise<unknown> {
    if ((error as { code?: unknown })?.code !== PG_CHAPTER_START_LIMIT) {
      return error;
    }
    return (
      (await this.chapterStartRefusal(userId)) ??
      this.startLimitError(new Date(Date.now() + 60_000), new Date())
    );
  }

  /**
   * The daily ceiling on starting chapters (`daily-send-limits.ts`): the 429
   * for an account that started that many in the last 24 hours, or null. Read
   * before anything is written, to say how long to wait; the database's
   * trigger is what holds when two submits arrive together. A chapter is a
   * fresh place to send invite email from, so the emailed-invite ceilings
   * lean on this one too. Nobody running one chapter, or helping a second one
   * start, meets it.
   */
  async chapterStartRefusal(userId: string): Promise<RateLimitedError | null> {
    const now = new Date();
    const started = await this.startedToday(userId, now);
    const { roomAt } = rollingWindowRoom(
      started.map((chapter) => chapter.created_at),
      CHAPTERS_STARTED_PER_USER_PER_DAY,
      1,
      now,
      DAILY_LIMIT_WINDOW_MS,
    );
    return roomAt ? this.startLimitError(roomAt, now) : null;
  }

  private startLimitError(roomAt: Date, now: Date): RateLimitedError {
    return new RateLimitedError({
      code: CHAPTER_START_LIMIT_CODE,
      message: `You've started ${CHAPTERS_STARTED_PER_USER_PER_DAY} chapters in the last 24 hours, the most allowed. You can start another in ${waitPhrase(roomAt, now)}.`,
    });
  }

  private normalizeBranding(
    branding?: ChapterOnboardingInput['branding'],
  ): Branding {
    const result: Branding = {};
    if (!branding) return result;
    if (branding.greek_letters) result.greek_letters = branding.greek_letters;
    const shortName = branding.short_name?.trim();
    if (shortName) result.short_name = shortName;
    // Stored only as an opt-out: absent already means shown, so a chapter that
    // keeps its letters carries no key it didn't choose.
    if (branding.show_greek_letters === false)
      result.show_greek_letters = false;
    if (branding.designation) result.designation = branding.designation;
    if (branding.school_short) result.school_short = branding.school_short;
    if (
      typeof branding.founded_at === 'number' &&
      Number.isFinite(branding.founded_at)
    ) {
      result.founded_at = branding.founded_at;
    }
    const colors: Record<string, string> = {};
    if (branding.colors?.accent) colors.accent = branding.colors.accent;
    if (Object.keys(colors).length > 0) result.colors = colors;
    return result;
  }

  private buildPalette(colors: { accent?: string }) {
    const build = buildChapterPalette(colors);

    // A substituted colour is always an upstream data or plumbing bug, and
    // without a log the chapter is simply onboarded with a plausible-looking
    // wrong brand colour and nothing anywhere records it (#840). The same goes
    // for a failed contrast or fill check, which only a generator change causes.
    logChapterPaletteWarnings(
      this.logger,
      'during onboarding',
      colors.accent,
      build,
    );

    return chapterPaletteColumns(build);
  }

  /**
   * Seed the archetype's default custom fields (#572). Without this a freshly
   * onboarded chapter opens Settings → Fields on an empty table, even though
   * `buildChapterConfigFromArchetype` already materialized the defaults.
   *
   * Written directly rather than through `CustomFieldService.create` on
   * purpose: that path appends a `chapter_audit_log` row per field, so routing
   * 8 seed fields through it would open every new chapter with 8 audit rows
   * before a human has touched anything. The two guarantees that matter (a per-chapter
   * `options` structure, and select-requires-choices) are kept by
   * `buildCustomFieldRows`; the audit trail is not, matching how default roles
   * and channels are seeded.
   *
   * Re-running provisioning is a no-op (see `seedDefaults`).
   */
  private async provisionCustomFields(
    chapterId: string,
    entries: readonly CustomFieldEntry[],
  ) {
    const { rows, skipped } = buildCustomFieldRows(chapterId, entries);

    // A malformed seed entry is a repo bug, not a chapter's problem — the rest
    // still seeds, but it must not disappear silently.
    if (skipped.length > 0) {
      this.logger.warn(
        `Skipped malformed custom-field seed entries: ${skipped.join(', ')}`,
      );
    }
    if (rows.length === 0) return;

    // A failure rejects to `onboard`, which logs it.
    await this.customFieldRepo.seedDefaults(rows);
  }

  private async postWelcomeMessage(
    chapterId: string,
    chapterName: string | null | undefined,
    branding: Branding,
  ) {
    const channel = await this.channelRepo.findByName(chapterId, 'general');
    if (!channel) return;

    // Names only, never Greek letters: some organizations (Phi Gamma Delta
    // among them) don't allow their letters to be shown, and a system post is
    // not where a chapter decides that (#2876, #3347). The short name ("FIJI")
    // when the wizard set one, else the organization's name.
    const shortName =
      typeof branding.short_name === 'string' ? branding.short_name.trim() : '';
    const designation =
      typeof branding.designation === 'string'
        ? branding.designation
        : undefined;
    const welcome = welcomeGreeting(
      shortName || chapterName?.trim() || undefined,
      designation,
    );

    await this.messageRepo.create({
      channel_id: channel.id,
      sender_id: SYSTEM_SENDER_ID,
      content: welcome,
      kind: 'system_audit',
    });
  }

  private async recordDirectoryRequest(
    chapterId: string,
    userId: string,
    dto: ChapterOnboardingInput,
    branding: Branding,
    // The archetype actually applied to the created chapter (resolved from the
    // seed, defaulted to `ifc` when the DTO omits one) — not the raw DTO value,
    // so the backfill candidate reflects what the officer's chapter really uses.
    effectiveArchetype: string,
  ) {
    const foundedAt = branding.founded_at;
    const request: NewChapterDirectoryRequest = {
      chapter_id: chapterId,
      requested_by: userId,
      org_letters: (branding.greek_letters as string | undefined) ?? null,
      org_name: dto.name,
      chapter_designation: (branding.designation as string | undefined) ?? null,
      university: dto.university,
      university_short: (branding.school_short as string | undefined) ?? null,
      founded_year: typeof foundedAt === 'number' ? foundedAt : null,
      archetype: effectiveArchetype,
    };
    await this.directoryRepo.createRequest(request);
  }
}

/** Greek and Coptic, plus Greek Extended: any of them means letters. */
const GREEK_LETTER = /[\u0370-\u03FF\u1F00-\u1FFF]/;

/**
 * The welcome post's first sentence: designation first, then the chapter's
 * name, as "Welcome to the Tau Nu chapter of FIJI." (owner's call, #3347).
 *
 * `name` is free text (the short name, else the wizard's "Chapter /
 * organization name", which manual entry seeds from the raw search), so it is
 * cleaned rather than trusted:
 * - a name (or designation) with any Greek letter in it is dropped, because
 *   some organizations (Phi Gamma Delta) don't allow their letters to be shown;
 * - a name that repeats the designation ("FIJI Tau Nu" with "Tau Nu") loses
 *   it, and one that is only the designation is dropped.
 * A designation typed as "Tau Nu Chapter" (or "Tau Nu chapter.") loses its own
 * trailing "chapter", so the sentence doesn't say it twice.
 */
export function welcomeGreeting(
  name: string | undefined,
  rawDesignation: string | undefined,
): string {
  const cleaned = rawDesignation
    ?.trim()
    .replace(/(^|\s+)chapter[\s.,;:!]*$/i, '')
    .trim();
  // A designation typed in Greek ("ΤΝ") is letters too.
  const designation =
    cleaned && !GREEK_LETTER.test(cleaned) ? cleaned : undefined;
  const nameText = cleanName(name, designation);
  if (designation && nameText) {
    return `Welcome to the ${designation} chapter of ${nameText}.`;
  }
  if (designation) return `Welcome to the ${designation} chapter.`;
  if (nameText) return `Welcome to ${nameText}.`;
  return 'Welcome to your chapter.';
}

function cleanName(
  name: string | undefined,
  designation: string | undefined,
): string | undefined {
  const text = name?.trim();
  if (!text || GREEK_LETTER.test(text)) return undefined;
  if (!designation) return text;
  const lower = text.toLowerCase();
  const d = designation.toLowerCase();
  if (lower === d) return undefined;
  let stripped = text;
  if (lower.endsWith(` ${d}`)) stripped = text.slice(0, -d.length - 1);
  else if (lower.startsWith(`${d} `)) stripped = text.slice(d.length + 1);
  return stripped.trim() || undefined;
}
