import { Inject, Injectable } from '@nestjs/common';
import {
  COUNCIL_JOBS,
  COUNCIL_OFFICER_ROLE_CODE,
  emailReach,
  OFFICER_EMAIL_STATE_OF,
  preferredEmail,
  type CouncilJob,
  type CouncilJobState,
  type OfficerEmailState,
} from '@repo/validation';
import type { ChapterCouncilMatches } from '#domain/entities/council-officer.entity';
import type { UserContact } from '#domain/entities/user.entity';
import { InvalidInputError } from '#domain/errors/domain-error';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
} from '#domain/repositories/affiliation.repository.interface';
import {
  COUNCIL_OFFICER_REPOSITORY,
  type ICouncilOfficerRepository,
} from '#domain/repositories/council-officer.repository.interface';
import {
  SCHOOL_REPOSITORY,
  type ISchoolRepository,
} from '#domain/repositories/school.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import { AnalyticsService } from './analytics.service';
import { tenantView, type CouncilEventTenant } from './council-event-views';
import {
  councilsOfChapter,
  type JoinedCouncil,
} from './affiliation/joined-councils';

export interface CouncilOfficerView {
  user_id: string;
  name: string;
  /** The chapter's own names for the roles that make them one. */
  title: string;
  /** Null unless `email_state` is `shared`. */
  email: string | null;
  email_state: OfficerEmailState;
}

/** One of a council's chapters, and who does each job in it. */
export interface CouncilChapterOfficersView {
  chapter: CouncilEventTenant;
  jobs: {
    job: string;
    state: CouncilJobState;
    people: CouncilOfficerView[];
  }[];
}

/** A chapter's side: which of its roles do each of its council's jobs. */
export interface ChapterCouncilMatchesView extends ChapterCouncilMatches {
  /** The approved councils it is in, which read these. */
  councils: JoinedCouncil[];
  /**
   * The school whose other chapters read these too. Null for a chapter with
   * none, whose answers nobody reads unless it is in a council.
   */
  school: { name: string } | null;
}

/** One member's own: the councils that get their email, if any do. */
export interface MyCouncilEmailView {
  /** Empty unless they do one of the jobs, in a chapter in a council. */
  councils: JoinedCouncil[];
  shared: boolean;
}

/**
 * Who a council can write to in its chapters (#8921,
 * `spec/behavior/council-officers.md`). The one thing a council reads from a
 * chapter as it stands today: the names of whoever does each job, and their
 * emails unless they keep them back. Which chapters and which roles is the
 * database's (`council_officers`); an email that isn't shared, or can't be
 * written to, never leaves here.
 */
@Injectable()
export class CouncilOfficerService {
  constructor(
    @Inject(COUNCIL_OFFICER_REPOSITORY)
    private readonly officers: ICouncilOfficerRepository,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(USER_REPOSITORY)
    private readonly users: IUserRepository,
    @Inject(SCHOOL_REPOSITORY)
    private readonly schools: ISchoolRepository,
    private readonly analytics: AnalyticsService,
  ) {}

  // The council's side ---------------------------------------------------------

  async listForCouncil(
    councilId: string,
  ): Promise<CouncilChapterOfficersView[]> {
    const rows = await this.officers.officers(councilId, COUNCIL_JOBS);
    if (!rows.length) return [];
    const [chapters, contacts] = await Promise.all([
      this.affiliations.findListings([
        ...new Set(rows.map((row) => row.chapter_id)),
      ]),
      this.users.findContactsByIds([
        ...new Set(
          rows.flatMap((row) => row.people.map((person) => person.user_id)),
        ),
      ]),
    ]);
    const contactById = new Map(contacts.map((user) => [user.id, user]));
    const rowOf = new Map(
      rows.map((row) => [`${row.chapter_id} ${row.job}`, row]),
    );
    return chapters
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((chapter) => ({
        chapter: tenantView(chapter),
        jobs: COUNCIL_JOBS.flatMap((job) => {
          const row = rowOf.get(`${chapter.id} ${job}`);
          if (!row) return [];
          const people = row.people.flatMap((person) => {
            const contact = contactById.get(person.user_id);
            return contact
              ? [
                  {
                    user_id: person.user_id,
                    name: contact.display_name,
                    title: person.title,
                    ...emailOf(contact, person.email_off),
                  },
                ]
              : [];
          });
          return [
            {
              job,
              state: row.state,
              people: people.sort((a, b) => a.name.localeCompare(b.name)),
            },
          ];
        }),
      }));
  }

  // The chapter's side ---------------------------------------------------------

  async matches(chapterId: string): Promise<ChapterCouncilMatchesView> {
    const [councils, school, matches] = await Promise.all([
      councilsOfChapter(this.affiliations, chapterId),
      this.schoolOf(chapterId),
      this.officers.matches(chapterId, COUNCIL_JOBS),
    ]);
    return { councils, school, ...matches };
  }

  /** The one it calls its own, when it is linked to more. */
  private async schoolOf(chapterId: string): Promise<{ name: string } | null> {
    const links = await this.affiliations.findLiveSchoolLinks(chapterId);
    const link = links.find(({ status }) => status === 'active');
    const school = link && (await this.schools.findById(link.school_id));
    return school ? { name: school.name } : null;
  }

  async match(
    chapterId: string,
    userId: string,
    input: { job: CouncilJob; role_ids: string[]; none: boolean },
  ): Promise<ChapterCouncilMatchesView> {
    // "We don't have this" and a role are two answers; the last one said wins.
    const roleIds = input.none ? [] : [...new Set(input.role_ids)];
    if (roleIds.length) {
      const { roles } = await this.officers.matches(chapterId, []);
      const known = new Set(roles.map((role) => role.id));
      if (roleIds.some((id) => !known.has(id))) {
        throw new InvalidInputError({
          code: COUNCIL_OFFICER_ROLE_CODE,
          message: "That role isn't here anymore.",
        });
      }
    }
    await this.officers.match(
      chapterId,
      input.job,
      { role_ids: roleIds, none: input.none },
      userId,
    );
    void this.analytics.trackForChapter('council_job_matched', chapterId, {
      job: input.job,
      answer: input.none ? 'none' : roleIds.length ? 'roles' : 'cleared',
      roles: roleIds.length,
    });
    return this.matches(chapterId);
  }

  // A member's own -------------------------------------------------------------

  async myEmail(
    chapterId: string,
    userId: string,
  ): Promise<MyCouncilEmailView> {
    const councils = await councilsOfChapter(this.affiliations, chapterId);
    if (!councils.length) return { councils: [], shared: true };
    const self = await this.officers.self(chapterId, userId, COUNCIL_JOBS);
    return {
      councils: self.officer ? councils : [],
      shared: self.email_shared,
    };
  }

  async shareMyEmail(
    chapterId: string,
    userId: string,
    shared: boolean,
  ): Promise<MyCouncilEmailView> {
    await this.officers.setEmailShared(chapterId, userId, shared);
    void this.analytics.trackForChapter(
      'council_email_shared_changed',
      chapterId,
      { shared },
    );
    return this.myEmail(chapterId, userId);
  }
}

function emailOf(
  contact: UserContact,
  off: boolean,
): Pick<CouncilOfficerView, 'email' | 'email_state'> {
  const email = preferredEmail(contact);
  const state = off ? 'off' : OFFICER_EMAIL_STATE_OF[emailReach(email)];
  return {
    email: state === 'shared' ? email.trim() : null,
    email_state: state,
  };
}
