import { Inject, Injectable } from '@nestjs/common';
import {
  isOfficeRole,
  heldRoles,
  setupLinesFor,
  tierPositionsOf,
  type SetupLineKey,
  type TenantKind,
} from '@repo/validation';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import type { IAffiliationRepository } from '#domain/repositories/affiliation.repository.interface';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import { COUNCIL_CHAPTER_INVITE_REPOSITORY } from '#domain/repositories/council-chapter-invite.repository.interface';
import type { ICouncilChapterInviteRepository } from '#domain/repositories/council-chapter-invite.repository.interface';
import { COUNCIL_SCHOOL_SHARE_REPOSITORY } from '#domain/repositories/council-school-share.repository.interface';
import type { ICouncilSchoolShareRepository } from '#domain/repositories/council-school-share.repository.interface';
import { INTEREST_FORM_REPOSITORY } from '#domain/repositories/interest-form.repository.interface';
import type { IInterestFormRepository } from '#domain/repositories/interest-form.repository.interface';
import { INVITE_REPOSITORY } from '#domain/repositories/invite.repository.interface';
import type { IInviteRepository } from '#domain/repositories/invite.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { PNM_REPOSITORY } from '#domain/repositories/pnm.repository.interface';
import type { IPnmRepository } from '#domain/repositories/pnm.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import type { EnabledModules } from './module-gate';
import { ChapterDocumentService } from './chapter-document.service';
import { EventService } from './event.service';
import { inviteStatus } from './invite.service';
import { RbacService } from './rbac.service';

/** One line of the setup checklist, with what the chapter has so far. */
export interface ChapterSetupLine {
  key: SetupLineKey;
  done: boolean;
  /**
   * `members` and `council-officers`: who is in it. `roles`: who holds an
   * office. `council-chapters`: chapters that joined. `council-school`: the
   * addresses it shares with.
   */
  count: number | null;
  /** `members` and the council's two: invites nobody has answered yet. */
  waiting: number | null;
  /** `roles`: the caller is the only one who holds an office. */
  only_you: boolean;
  /**
   * The event's or document's name, the season's, or the one school address,
   * once there is one.
   */
  name: string | null;
  /** When the named event starts: an instant, or the plain day of a dated one. */
  starts_at: string | null;
}

export interface ChapterSetup {
  lines: ChapterSetupLine[];
}

const EMPTY = {
  count: null,
  waiting: null,
  only_you: false,
  name: null,
  starts_at: null,
} as const;

/** How far ahead the named event is looked for before the past is. */
const AHEAD_MS = 366 * 24 * 60 * 60 * 1000;

/**
 * The officer setup checklist's one read (#6563, `spec/product/modules.md`
 * § Setup checklist): the lines the caller can do (`setupLinesFor`, the rule
 * both apps ask before reading this), each worked out from what the chapter
 * has. A name on a line is one the caller may already see: events and
 * documents go through their own access rules.
 *
 * A failed read fails whole, so no line reads as undone that isn't.
 */
@Injectable()
export class ChapterSetupService {
  constructor(
    private readonly rbac: RbacService,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    @Inject(INVITE_REPOSITORY)
    private readonly inviteRepo: IInviteRepository,
    @Inject(ROLE_REPOSITORY)
    private readonly roleRepo: IRoleRepository,
    @Inject(ROLE_TIER_REPOSITORY)
    private readonly tierRepo: IRoleTierRepository,
    private readonly events: EventService,
    private readonly documents: ChapterDocumentService,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    @Inject(PNM_REPOSITORY)
    private readonly pnms: IPnmRepository,
    @Inject(INTEREST_FORM_REPOSITORY)
    private readonly forms: IInterestFormRepository,
    @Inject(COUNCIL_SCHOOL_SHARE_REPOSITORY)
    private readonly shares: ICouncilSchoolShareRepository,
    @Inject(COUNCIL_CHAPTER_INVITE_REPOSITORY)
    private readonly emailInvites: ICouncilChapterInviteRepository,
  ) {}

  async read(
    chapterId: string,
    userId: string,
    enabledModules: EnabledModules,
    kind: TenantKind,
    now: Date,
  ): Promise<ChapterSetup> {
    const [permissions, council] = await Promise.all([
      this.rbac.getEffectivePermissions(chapterId, userId),
      kind === 'council' ? this.chapterRepo.findById(chapterId) : null,
    ]);
    const readers: Record<SetupLineKey, () => Promise<ChapterSetupLine>> = {
      members: () => this.members('members', chapterId, now),
      roles: () => this.roles(chapterId, userId),
      event: () => this.event(chapterId, userId, now),
      document: () => this.document(chapterId, userId),
      'council-chapters': () => this.councilChapters(chapterId),
      'council-officers': () =>
        this.members('council-officers', chapterId, now),
      'council-season': () => this.councilSeason(chapterId, now),
      'council-form': () => this.councilForm(chapterId),
      'council-school': () => this.councilSchool(chapterId),
    };
    return {
      lines: await Promise.all(
        setupLinesFor(permissions, enabledModules, {
          kind,
          recruitmentModel: council?.recruitment_model,
        }).map((key) => readers[key]()),
      ),
    };
  }

  /**
   * Someone else is in, or was asked by name. The chapter's shared link
   * doesn't count: it can be on with nobody sent it. A council's people are
   * its officers, so its Officers line is this one.
   */
  private async members(
    key: 'members' | 'council-officers',
    chapterId: string,
    now: Date,
  ): Promise<ChapterSetupLine> {
    const [count, invites] = await Promise.all([
      this.memberRepo.countByChapter(chapterId),
      this.inviteRepo.findByChapter(chapterId),
    ]);
    const waiting = invites.filter(
      (invite) => !invite.reusable && inviteStatus(invite, now) === 'pending',
    ).length;
    return {
      ...EMPTY,
      key,
      done: count > 1 || waiting > 0,
      count,
      waiting,
    };
  }

  /** Someone besides the founder holds an office, so two people do. */
  private async roles(
    chapterId: string,
    userId: string,
  ): Promise<ChapterSetupLine> {
    const [members, roles, tiers] = await Promise.all([
      this.memberRepo.findByChapter(chapterId),
      this.roleRepo.findByChapter(chapterId),
      this.tierRepo.findByChapter(chapterId),
    ]);
    const positions = tierPositionsOf(tiers);
    const offices = roles.filter((role) => isOfficeRole(role, positions));
    const holders = members.filter(
      (member) => heldRoles(offices, member.role_ids ?? []).length > 0,
    );
    return {
      ...EMPTY,
      key: 'roles',
      done: holders.length > 1,
      count: holders.length,
      only_you: holders.length === 1 && holders[0].user_id === userId,
    };
  }

  /** The next event the caller sees, or the latest one once all are past. */
  private async event(
    chapterId: string,
    userId: string,
    now: Date,
  ): Promise<ChapterSetupLine> {
    const [next] = await this.events.findByChapter(chapterId, userId, {
      endsAfter: now.toISOString(),
      startsBefore: new Date(now.getTime() + AHEAD_MS).toISOString(),
    });
    const event =
      next ?? (await this.events.findByChapter(chapterId, userId)).at(-1);
    return {
      ...EMPTY,
      key: 'event',
      done: event !== undefined,
      name: event?.name ?? null,
      starts_at: event?.start_date ?? event?.start_time ?? null,
    };
  }

  private async document(
    chapterId: string,
    userId: string,
  ): Promise<ChapterSetupLine> {
    const name = await this.documents.firstVisibleTitle(chapterId, userId);
    return { ...EMPTY, key: 'document', done: name !== null, name };
  }

  /**
   * A chapter joined, or the council asked one to, by email too. One put on
   * hold is neither, and a chapter's own ask is the council's to answer, not
   * done.
   */
  private async councilChapters(councilId: string): Promise<ChapterSetupLine> {
    const [links, emailed] = await Promise.all([
      this.affiliations.findLiveLinksForCouncil(councilId),
      this.emailInvites.findByCouncil(councilId),
    ]);
    const count = links.filter((link) => link.status === 'accepted').length;
    const waiting =
      emailed.length +
      links.filter(
        (link) =>
          link.status === 'proposed' && link.proposed_by_side === 'council',
      ).length;
    return {
      ...EMPTY,
      key: 'council-chapters',
      done: count > 0 || waiting > 0,
      count,
      waiting,
    };
  }

  /** A season is open or still to come. */
  private async councilSeason(
    councilId: string,
    now: Date,
  ): Promise<ChapterSetupLine> {
    const season = await this.pnms.findLatestSeason(councilId);
    const current =
      season !== null && Date.parse(season.closes_at) > now.getTime();
    return {
      ...EMPTY,
      key: 'council-season',
      done: current,
      name: current ? season.term : null,
    };
  }

  /** Its form was opened and nobody stopped it. The first look makes it. */
  private async councilForm(councilId: string): Promise<ChapterSetupLine> {
    const form = await this.forms.findLiveForm(councilId);
    return { ...EMPTY, key: 'council-form', done: form?.is_open === true };
  }

  private async councilSchool(councilId: string): Promise<ChapterSetupLine> {
    const shares = await this.shares.findByCouncil(councilId);
    return {
      ...EMPTY,
      key: 'council-school',
      done: shares.length > 0,
      count: shares.length,
      name: shares.length === 1 ? shares[0].email : null,
    };
  }
}
