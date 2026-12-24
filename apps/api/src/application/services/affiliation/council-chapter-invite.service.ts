import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AFFILIATION_NOT_FOUND_CODE,
  CHAPTER_ALREADY_ON_FRAPP_CODE,
  councilOffersArchetype,
} from '@repo/validation';
import {
  EMAIL_PROVIDER,
  type IEmailProvider,
} from '#domain/adapters/email.interface';
import type {
  CouncilChapterInvite,
  CouncilChapterInviteRow,
} from '#domain/entities/council-chapter-invite.entity';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
  type TenantListing,
} from '#domain/repositories/affiliation.repository.interface';
import {
  CHAPTER_DIRECTORY_REPOSITORY,
  type ChapterDirectorySearchResult,
  type ChapterDirectorySearchRow,
  type IChapterDirectoryRepository,
} from '#domain/repositories/chapter-directory.repository.interface';
import {
  COUNCIL_CHAPTER_INVITE_REPOSITORY,
  type ICouncilChapterInviteRepository,
} from '#domain/repositories/council-chapter-invite.repository.interface';
import {
  SCHOOL_REPOSITORY,
  type ISchoolRepository,
} from '#domain/repositories/school.repository.interface';
import { chapterCardMarkText } from '#domain/utils/chapter-card-mark';
import { ConflictError, NotFoundError } from '#domain/errors/domain-error';
import { resolveAppOrigin } from '../../../infrastructure/email/invite-link.util';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { AnalyticsService } from '../analytics.service';
import type { ChapterListingView } from './affiliation.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Days until the next email, after the first and after the second. */
const REMIND_AFTER_DAYS = [3, 7];
const SWEEP_BATCH = 20;
/** An email that has failed this often is worth an alert, not only a log line. */
const REPORT_AFTER_TRIES = 6;

/** A chapter at the council's school that isn't on Frapp: its directory row. */
export interface DirectoryChapterView extends Omit<ChapterListingView, 'id'> {
  directory_id: string;
}

export interface CouncilChapterInviteView {
  id: string;
  chapter: DirectoryChapterView;
  email: string | null;
  /** When it went out, or was made while the council waits for approval. */
  created_at: string;
  /** The chapter, once somebody the invite didn't go to has set it up. */
  chapter_id: string | null;
}

/** A council's invite waiting for the reader to set the chapter up. */
export interface WaitingCouncilInviteView {
  id: string;
  council_name: string;
  chapter: ChapterDirectorySearchRow;
}

/**
 * Inviting a chapter that isn't on Frapp (#9071, `school-layer.md` § 2.4): the
 * council picks it from the directory and writes to somebody in it. Whoever
 * reads that address sets the chapter up and answers the council
 * (`ChapterOnboardingService`); anyone else who sets it up is invited the way
 * any chapter is, since the council only vouched for the address.
 */
@Injectable()
export class CouncilChapterInviteService {
  private readonly logger = new Logger(CouncilChapterInviteService.name);
  private readonly appOrigin: string;

  constructor(
    @Inject(COUNCIL_CHAPTER_INVITE_REPOSITORY)
    private readonly invites: ICouncilChapterInviteRepository,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(CHAPTER_DIRECTORY_REPOSITORY)
    private readonly directory: IChapterDirectoryRepository,
    @Inject(SCHOOL_REPOSITORY) private readonly schools: ISchoolRepository,
    @Inject(EMAIL_PROVIDER) private readonly email: IEmailProvider,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    this.appOrigin = resolveAppOrigin(config);
  }

  /**
   * The council's invites, newest first. One whose chapter has a live link to
   * the council is that link's to show.
   */
  async list(councilId: string): Promise<CouncilChapterInviteView[]> {
    const invites = await this.invites.findByCouncil(councilId);
    if (!invites.length) return [];
    const ids = invites.map((invite) => invite.directory_id);
    const [rows, onFrapp, links] = await Promise.all([
      this.directory.findByIds(ids),
      this.directory.findLinkedChapters(ids),
      this.affiliations.findLiveLinksForCouncil(councilId),
    ]);
    const byId = new Map(rows.map((row) => [row.id, row]));
    const linked = new Set(links.map((link) => link.chapter_id));
    return invites.flatMap((invite) => {
      const row = byId.get(invite.directory_id);
      const chapterId = onFrapp.get(invite.directory_id) ?? null;
      if (!row || (chapterId && linked.has(chapterId))) return [];
      return [inviteView(invite, row, chapterId)];
    });
  }

  /**
   * The chapters at the council's school that it can write to: of a kind its
   * type takes, not on Frapp and not invited yet, by name.
   */
  async candidates(councilId: string): Promise<DirectoryChapterView[]> {
    const council = await this.council(councilId);
    if (!council) return [];
    const [atSchool, invites] = await Promise.all([
      this.offeredTo(council),
      this.invites.findByCouncil(councilId),
    ]);
    const invited = new Set(invites.map((invite) => invite.directory_id));
    const open = atSchool.filter((row) => !invited.has(row.id));
    const onFrapp = await this.directory.findLinkedIds(
      open.map((row) => row.id),
    );
    return open
      .filter((row) => !onFrapp.has(row.id))
      .map(directoryChapter)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Invites the chapter, or sends its invite to another address. */
  async invite(
    councilId: string,
    actor: string,
    input: { directory_id: string; email: string },
  ): Promise<CouncilChapterInviteView> {
    const council = await this.council(councilId);
    const row =
      council &&
      (await this.offeredTo(council)).find(
        (chapter) => chapter.id === input.directory_id,
      );
    if (!row) throw notFound();
    if ((await this.directory.findLinkedIds([row.id])).has(row.id)) {
      throw new ConflictError({
        code: CHAPTER_ALREADY_ON_FRAPP_CODE,
        message: 'This chapter is on Frapp now. Invite it from the list.',
      });
    }
    const invite = await this.invites.save({
      council_id: councilId,
      directory_id: row.id,
      email: input.email.trim().toLowerCase(),
      invited_by: actor,
    });
    this.record(councilId, 'invited');
    void this.tell(invite.id);
    return inviteView(invite, row, null);
  }

  async cancel(councilId: string, inviteId: string): Promise<void> {
    if (!(await this.invites.delete(councilId, inviteId))) throw notFound();
    this.record(councilId, 'cancelled');
  }

  /**
   * The invites sent to the reader, by the address Auth verified for them,
   * from approved councils, for chapters nobody has set up. One chapter shows
   * once, under the first council that invited it.
   */
  async waitingFor(
    verifiedEmail: string | null,
  ): Promise<WaitingCouncilInviteView[]> {
    const email = verifiedEmail?.trim().toLowerCase();
    if (!email) return [];
    const invites = await this.invites.findByEmail(email);
    if (!invites.length) return [];
    const ids = [...new Set(invites.map((invite) => invite.directory_id))];
    const [rows, onFrapp, councils] = await Promise.all([
      this.directory.findByIds(ids),
      this.directory.findLinkedIds(ids),
      this.affiliations.findListings([
        ...new Set(invites.map((invite) => invite.council_id)),
      ]),
    ]);
    const approved = new Map(
      councils
        .filter((council) => council.council_verified_at !== null)
        .map((council) => [council.id, council]),
    );
    const waiting = new Map<string, WaitingCouncilInviteView>();
    const rowById = new Map(rows.map((row) => [row.id, row]));
    // Newest first, so the last one written is the first that was sent.
    for (const invite of invites) {
      const row = rowById.get(invite.directory_id);
      const council = approved.get(invite.council_id);
      if (!row || !council || onFrapp.has(row.id)) continue;
      waiting.set(row.id, {
        id: invite.id,
        council_name: council.name,
        chapter: { ...row, on_frapp: false },
      });
    }
    return [...waiting.values()];
  }

  /** The sweep: every invite whose email is due, reminders included. */
  async sendDue(): Promise<{ sent: number; failed: number }> {
    const results = await this.sendClaimed(
      await this.invites.claimDue(SWEEP_BATCH),
    );
    const sent = results.filter(Boolean).length;
    return { sent, failed: results.length - sent };
  }

  /** Right after inviting. The invite is saved, so a failure is the sweep's. */
  private async tell(inviteId: string): Promise<void> {
    try {
      await this.sendClaimed(await this.invites.claimDue(1, inviteId));
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'council-chapter-invite',
        message: `Could not send council invite ${inviteId}; the sweep will`,
        error,
      });
    }
  }

  private async sendClaimed(
    claimed: CouncilChapterInviteRow[],
  ): Promise<boolean[]> {
    if (!claimed.length) return [];
    const [rows, councils] = await Promise.all([
      this.directory.findByIds(claimed.map((invite) => invite.directory_id)),
      this.affiliations.findListings(
        claimed.map((invite) => invite.council_id),
      ),
    ]);
    const rowById = new Map(rows.map((row) => [row.id, row]));
    const councilById = new Map(councils.map((row) => [row.id, row]));
    const results: boolean[] = [];
    for (const invite of claimed) {
      const row = rowById.get(invite.directory_id);
      const council = councilById.get(invite.council_id);
      if (!row || !council) continue;
      results.push(await this.sendOne(invite, council, row));
    }
    return results;
  }

  private async sendOne(
    invite: CouncilChapterInviteRow,
    council: TenantListing,
    row: ChapterDirectorySearchResult,
  ): Promise<boolean> {
    if (!invite.email) return false;
    let failure: unknown;
    let sent = false;
    try {
      sent = await this.email.sendCouncilChapterInviteEmail({
        to: invite.email,
        councilName: council.name,
        chapterName: row.org_name,
        reminder: invite.notice_sent > 0,
        setUpUrl: `${this.appOrigin}/join`,
      });
      if (sent) {
        const days = REMIND_AFTER_DAYS[invite.notice_sent];
        await this.invites.settleSent(
          invite,
          days === undefined ? null : new Date(Date.now() + days * DAY_MS),
        );
      }
    } catch (error) {
      failure = error;
      sent = false;
    }
    void this.analytics.trackForChapter(
      'council_chapter_invite_sent',
      invite.council_id,
      { time: invite.notice_sent + 1, attempt: invite.notice_attempts, sent },
    );
    if (failure || (!sent && invite.notice_attempts >= REPORT_AFTER_TRIES)) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'council-chapter-invite',
        message: `Council invite ${invite.id}'s email failed ${invite.notice_attempts} times`,
        error: failure,
      });
    }
    return sent;
  }

  private async council(councilId: string): Promise<TenantListing | null> {
    const [council] = await this.affiliations.findListings([councilId]);
    return council?.kind === 'council' ? council : null;
  }

  /** Every directory chapter at the council's school of a kind it takes. */
  private async offeredTo(
    council: TenantListing,
  ): Promise<ChapterDirectorySearchResult[]> {
    const { council_school_id: schoolId, council_type: type } = council;
    if (!schoolId || !type) return [];
    const school = await this.schools.findById(schoolId);
    if (!school?.directory_university) return [];
    const rows = await this.directory.findAtUniversity(
      school.directory_university,
    );
    return rows.filter((row) => councilOffersArchetype(type, row.archetype));
  }

  private record(councilId: string, step: 'invited' | 'cancelled'): void {
    void this.analytics.trackForChapter(
      'council_chapter_invite_changed',
      councilId,
      { step },
    );
  }
}

function directoryChapter(
  row: ChapterDirectorySearchResult,
): DirectoryChapterView {
  return {
    directory_id: row.id,
    name: row.org_name,
    org_archetype: row.archetype,
    university: row.university,
    mark_text: chapterCardMarkText({
      name: row.org_name,
      branding: { greek_letters: row.org_letters },
    }),
  };
}

function inviteView(
  invite: CouncilChapterInvite,
  row: ChapterDirectorySearchResult,
  chapterId: string | null,
): CouncilChapterInviteView {
  return {
    id: invite.id,
    chapter: directoryChapter(row),
    email: invite.email,
    created_at: invite.sent_at ?? invite.created_at,
    chapter_id: chapterId,
  };
}

function notFound(): NotFoundError {
  return new NotFoundError({
    code: AFFILIATION_NOT_FOUND_CODE,
    message: "That invite isn't there any more.",
  });
}
