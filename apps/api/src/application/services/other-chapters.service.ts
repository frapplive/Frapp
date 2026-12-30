import { Inject, Injectable } from '@nestjs/common';
import { COUNCIL_EXEC_BOARD } from '@repo/validation';
import type {
  OutsideChapterRow,
  OutsidePersonRow,
  SharedFinderState,
  SharedReach,
} from '#domain/entities/shared-conversation.entity';
import { NotFoundError } from '#domain/errors/domain-error';
import { sharedChatRefusal } from '#domain/errors/shared-chat-refusal';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
  type OutsidePersonRef,
} from '#domain/repositories/shared-conversation.repository.interface';
import { tenantView, type CouncilEventTenant } from './council-event-views';
import { findableView, type FindableView } from './findable-view';
import { ProfilePhotoUrlService } from './profile-photo-url.service';

/** Enough to pick from; another letter narrows it. No total goes with it. */
const SEARCH_LIMIT = 20;

/** More than a chapter has people, so its page never leaves one out. */
const CHAPTER_PEOPLE_LIMIT = 500;

/** The jobs drawn as a chapter's exec board, as `council_jobs()` keeps them. */
const EXEC_JOBS: ReadonlySet<string> = new Set([
  COUNCIL_EXEC_BOARD.toLowerCase(),
  'president',
]);

/** A chapter or council the caller isn't in. */
export interface OutsideTenantView extends CouncilEventTenant {
  kind: 'chapter' | 'council';
}

export interface OutsideChapterView extends OutsideTenantView {
  school: { name: string };
}

export interface OutsidePersonView {
  user_id: string;
  name: string;
  avatar_url: string | null;
  title: string | null;
  chapter: OutsideTenantView;
  reach: SharedReach;
  /** The caller can put them in a group. */
  can_group: boolean;
}

export interface OutsidePersonCardView extends Omit<
  OutsidePersonView,
  'reach'
> {
  /** `none` for someone the caller has met here and can't write to now. */
  reach: SharedReach | 'none';
  class_year: number | null;
  bio: string | null;
  channel_id: string | null;
  blocked: boolean;
}

export interface OtherChaptersView {
  state: SharedFinderState;
  chapters: OutsideChapterView[];
}

export interface OtherChapterView {
  chapter: OutsideTenantView;
  school: { name: string };
  exec: OutsidePersonView[];
  officers: OutsidePersonView[];
  /** People who do no job and let others find them. */
  members: OutsidePersonView[];
}

/**
 * Who someone may write to or ask at other chapters
 * (`spec/behavior/chat/between-chapters.md`). The database decides who that is,
 * and everyone it leaves out answers the same as someone who doesn't exist.
 * Everything here is built field by field, so a column added to a query can't
 * reach another chapter by itself.
 */
@Injectable()
export class OtherChaptersService {
  constructor(
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
    private readonly photos: ProfilePhotoUrlService,
  ) {}

  async list(chapterId: string, userId: string): Promise<OtherChaptersView> {
    const state = await this.shared.finderState(chapterId, userId);
    if (state !== 'open') return { state, chapters: [] };
    const chapters = await this.shared.findChaptersInReach(chapterId, userId);
    return { state, chapters: chapters.map(chapterView) };
  }

  async search(
    chapterId: string,
    userId: string,
    query: string,
  ): Promise<{ people: OutsidePersonView[] }> {
    const rows = await this.shared.findPeopleInReach(chapterId, userId, {
      query,
      limit: SEARCH_LIMIT,
    });
    return { people: (await this.signed(rows)).map(personView) };
  }

  /**
   * A chapter's officers and the members who can be found, or a council's
   * officers. Someone is in one list only.
   */
  async chapter(
    chapterId: string,
    userId: string,
    targetChapterId: string,
  ): Promise<OtherChapterView> {
    const [chapter, rows] = await Promise.all([
      this.shared.findChapterInReach(chapterId, userId, targetChapterId),
      this.shared.findPeopleInReach(chapterId, userId, {
        targetChapterId,
        limit: CHAPTER_PEOPLE_LIMIT,
      }),
    ]);
    if (!chapter || rows.length === 0) throw sharedChatRefusal('not_found');
    const people = await this.signed(rows);
    const list = ({ jobs }: OutsidePersonRow) => {
      if (jobs?.some((job) => EXEC_JOBS.has(job))) return 'exec';
      return jobs || chapter.kind === 'council' ? 'officers' : 'members';
    };
    const inList = (name: ReturnType<typeof list>) =>
      people.filter((row) => list(row) === name).map(personView);
    const { school, ...tenant } = chapterView(chapter);
    return {
      chapter: tenant,
      school,
      exec: inList('exec'),
      officers: inList('officers'),
      members: inList('members'),
    };
  }

  async person(
    chapterId: string,
    userId: string,
    person: OutsidePersonRef,
  ): Promise<OutsidePersonCardView> {
    const row = await this.shared.findPersonCard(chapterId, userId, person);
    if (!row) throw sharedChatRefusal('not_found');
    const signed = await this.photos.signRow(row, row.user_id);
    return {
      ...personView(signed),
      class_year: signed.class_year,
      bio: signed.bio,
      channel_id: signed.channel_id,
      blocked: signed.blocked,
    };
  }

  /**
   * Who in the caller's own chapter or council they can put in a group with
   * other chapters. Ids alone, with no reason for whoever isn't here.
   */
  async groupPeople(
    chapterId: string,
    userId: string,
  ): Promise<{ user_ids: string[] }> {
    return {
      user_ids: await this.shared.findGroupPeople(chapterId, userId),
    };
  }

  /** Turns the caller's own switch on or off, and answers what it now is. */
  async setFindable(
    chapterId: string,
    userId: string,
    on: boolean,
  ): Promise<FindableView | null> {
    const setting = await this.shared.setFindable(chapterId, userId, on);
    if (!setting) throw new NotFoundError('Setting not found');
    return findableView(setting);
  }

  private signed(rows: OutsidePersonRow[]): Promise<OutsidePersonRow[]> {
    return this.photos.signRows(rows, ({ user_id }) => user_id);
  }
}

function chapterView(row: OutsideChapterRow): OutsideChapterView {
  return {
    ...tenantView({
      id: row.chapter_id,
      name: row.name,
      branding: row.branding,
    }),
    kind: row.kind,
    school: { name: row.school_name },
  };
}

function personView<Reach extends OutsidePersonCardView['reach']>(
  row: Omit<OutsidePersonRow, 'jobs' | 'reach'> & { reach: Reach },
): Omit<OutsidePersonView, 'reach'> & { reach: Reach } {
  return {
    user_id: row.user_id,
    name: row.name,
    avatar_url: row.avatar_url,
    title: row.title,
    chapter: {
      ...tenantView({
        id: row.chapter_id,
        name: row.chapter_name,
        branding: row.branding,
      }),
      kind: row.chapter_kind,
    },
    reach: row.reach,
    can_group: row.can_group,
  };
}
