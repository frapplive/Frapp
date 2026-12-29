import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AFFILIATION_NOT_FOUND_CODE,
  COUNCIL_EVENT_REFUSAL,
  councilCheckInUntil,
  councilCheckInUrl,
  councilEventNeed,
  councilScreenUrl,
  councilSemesterStart,
  isCouncilCheckInOpen,
  type AnalyticsProperties,
  type CouncilEventNeedKind,
} from '@repo/validation';
import type {
  CouncilEvent,
  CouncilEventCount,
  CouncilEventPerson,
} from '#domain/entities/council-event.entity';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';
import {
  AFFILIATION_REPOSITORY,
  type IAffiliationRepository,
} from '#domain/repositories/affiliation.repository.interface';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  COUNCIL_EVENT_REPOSITORY,
  type CouncilEventFields,
  type ICouncilEventRepository,
} from '#domain/repositories/council-event.repository.interface';
import { councilPictureCode } from '#domain/utils/council-check-in-code';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { AnalyticsService } from './analytics.service';
import { checkInTokenSecret } from './check-in-token-secret';
import {
  councilEventNotFound,
  councilEventView,
  tenantView,
  type CouncilEventTenant,
  type CouncilEventView,
} from './council-event-views';
import { MemberService } from './member.service';

export interface CouncilEventInput {
  name: string;
  description?: string | null;
  location?: string | null;
  starts_at: string;
  ends_at: string;
  /** Null: every chapter in the council. Empty: its own people only. */
  chapter_ids: string[] | null;
  need_kind: CouncilEventNeedKind;
  need_value: number | null;
  need_roles: string[];
}

export interface CouncilEventRow extends CouncilEventView {
  chapter_ids: string[] | null;
}

export interface CouncilEventChapterView extends CouncilEventTenant {
  needed: number;
  here: number;
  people: number;
}

export interface CouncilEventDetail extends CouncilEventRow {
  chapters: CouncilEventChapterView[];
  /** Everyone on the sheet. */
  people: number;
}

/** The ways to show the code. Each is a way in, so only an officer reads them. */
export interface CouncilEventLinks {
  /** The big screen, for a slide. */
  screen: string;
  /** What the picture's code holds. */
  picture: string;
}

export interface CouncilEventPersonView extends Omit<
  CouncilEventPerson,
  'user_id'
> {
  /** Their title in their chapter; null for none, or a typed name. */
  title: string | null;
}

/** How a chapter did at one event this semester. */
export interface CouncilChapterEventView {
  id: string;
  name: string;
  starts_at: string;
  needed: number;
  here: number;
}

/**
 * A council's own side of its events (#8909,
 * `spec/behavior/council-events.md`): the calendar, what each chapter sends,
 * check-in, and who came.
 */
@Injectable()
export class CouncilEventService {
  private readonly origin: string;

  constructor(
    @Inject(COUNCIL_EVENT_REPOSITORY)
    private readonly events: ICouncilEventRepository,
    @Inject(AFFILIATION_REPOSITORY)
    private readonly affiliations: IAffiliationRepository,
    @Inject(CHAPTER_REPOSITORY) private readonly chapters: IChapterRepository,
    private readonly members: MemberService,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    this.origin = resolveAppOrigin(config);
  }

  async list(councilId: string): Promise<CouncilEventRow[]> {
    return (await this.events.findByCouncil(councilId)).map(rowOf);
  }

  async get(councilId: string, id: string): Promise<CouncilEventDetail> {
    return this.detail(await this.event(councilId, id));
  }

  async links(councilId: string, id: string): Promise<CouncilEventLinks> {
    const event = await this.event(councilId, id);
    return {
      screen: councilScreenUrl(this.origin, event.screen_key),
      picture: councilCheckInUrl(
        this.origin,
        event.id,
        councilPictureCode(event.id, checkInTokenSecret()),
      ),
    };
  }

  async create(
    councilId: string,
    userId: string,
    input: CouncilEventInput,
  ): Promise<CouncilEventDetail> {
    const fields = await this.fields(councilId, input);
    const event = await this.events.create({
      ...fields,
      council_id: councilId,
      created_by: userId,
    });
    this.record('council_event_created', councilId, askedOf(event));
    return this.detail(event);
  }

  async change(
    councilId: string,
    id: string,
    input: CouncilEventInput,
  ): Promise<CouncilEventDetail> {
    const before = await this.event(councilId, id);
    const fields = await this.fields(councilId, input, before);
    const now = new Date();
    const saved = await this.events.update(councilId, id, fields);
    if (!saved) throw councilEventNotFound();
    // A later end keeps an open check-in open, unless it was closed meanwhile.
    const event = isCouncilCheckInOpen(saved, now)
      ? ((await this.events.extendOpenCheckIn(
          councilId,
          id,
          councilCheckInUntil(fields.ends_at, now),
        )) ?? (await this.event(councilId, id)))
      : saved;
    this.record('council_event_changed', councilId, askedOf(event));
    return this.detail(event);
  }

  async delete(councilId: string, id: string): Promise<void> {
    if (!(await this.events.delete(councilId, id))) {
      throw councilEventNotFound();
    }
    this.record('council_event_deleted', councilId);
  }

  async setCheckIn(
    councilId: string,
    id: string,
    open: boolean,
  ): Promise<CouncilEventDetail> {
    const before = await this.event(councilId, id);
    const now = new Date();
    if (isCouncilCheckInOpen(before, now) === open) {
      return this.detail(before);
    }
    const event = await this.events.update(councilId, id, {
      check_in_until: open
        ? councilCheckInUntil(before.ends_at, now)
        : now.toISOString(),
      check_in_opened_at:
        before.check_in_opened_at ?? (open ? now.toISOString() : null),
    });
    if (!event) throw councilEventNotFound();
    this.record(
      open ? 'council_check_in_opened' : 'council_check_in_closed',
      councilId,
      askedOf(event),
    );
    return this.detail(event);
  }

  /** One chapter's people at an event, and how it did this semester. */
  async chapter(
    councilId: string,
    id: string,
    chapterId: string,
  ): Promise<{
    people: CouncilEventPersonView[];
    semester: CouncilChapterEventView[];
  }> {
    const event = await this.event(councilId, id);
    const [people, semester] = await Promise.all([
      this.people(councilId, event.id, chapterId),
      this.semester(councilId, chapterId, new Date(event.starts_at)),
    ]);
    return { people, semester };
  }

  /** How one of the council's chapters is doing this semester. */
  async chapterSemester(
    councilId: string,
    chapterId: string,
  ): Promise<CouncilChapterEventView[]> {
    const links = await this.affiliations.findLiveLinksForCouncil(councilId);
    if (!links.some((link) => link.chapter_id === chapterId)) {
      throw new NotFoundError({
        code: AFFILIATION_NOT_FOUND_CODE,
        message: "That chapter isn't in your council.",
      });
    }
    return this.semester(councilId, chapterId, new Date());
  }

  /** The whole sign-in sheet, for Download. */
  async sheet(
    councilId: string,
    id: string,
  ): Promise<Omit<CouncilEventPersonView, 'title'>[]> {
    const event = await this.event(councilId, id);
    const people = await this.events.sheet(event.id);
    this.record('council_event_sheet_downloaded', councilId, {
      people: people.length,
    });
    return people.map(withoutUser);
  }

  /** Takes a typed name off. Someone on Frapp who scanned stays. */
  async removeTyped(
    councilId: string,
    id: string,
    checkInId: string,
  ): Promise<void> {
    const event = await this.event(councilId, id);
    if (!(await this.events.removeTyped(event.id, checkInId))) {
      throw new InvalidInputError({
        code: COUNCIL_EVENT_REFUSAL.notTyped,
        message: "That name isn't on the list anymore.",
      });
    }
    this.record('council_event_name_removed', councilId);
  }

  // Helpers ----------------------------------------------------------------------

  private async event(councilId: string, id: string): Promise<CouncilEvent> {
    const event = await this.events.findForCouncil(councilId, id);
    if (!event) throw councilEventNotFound();
    return event;
  }

  /**
   * A chapter at each event of the semester `day` is in: only events that are
   * over, that people could check in to, and that asked for someone.
   */
  private async semester(
    councilId: string,
    chapterId: string,
    day: Date,
  ): Promise<CouncilChapterEventView[]> {
    const now = new Date();
    const start = councilSemesterStart(day);
    const events = (await this.events.findByCouncil(councilId)).filter(
      (event) =>
        councilSemesterStart(new Date(event.starts_at)) === start &&
        event.need_kind !== 'anyone' &&
        event.check_in_opened_at !== null &&
        Date.parse(event.ends_at) <= now.getTime() &&
        !isCouncilCheckInOpen(event, now),
    );
    const counts = await this.events.counts(
      events.map((event) => event.id),
      chapterId,
    );
    const countOf = new Map(counts.map((count) => [count.event_id, count]));
    return events.flatMap(({ id, name, starts_at }) => {
      const count = countOf.get(id);
      return count
        ? [{ id, name, starts_at, needed: count.needed, here: count.here }]
        : [];
    });
  }

  private async fields(
    councilId: string,
    input: CouncilEventInput,
    before?: CouncilEvent,
  ): Promise<CouncilEventFields> {
    if (Date.parse(input.ends_at) <= Date.parse(input.starts_at)) {
      throw new InvalidInputError({
        code: COUNCIL_EVENT_REFUSAL.times,
        message: 'The end has to be after the start.',
      });
    }
    // Nobody is asked of when it is for no chapter.
    const need = councilEventNeed(
      input.chapter_ids?.length === 0
        ? { need_kind: 'anyone', need_value: null, need_roles: [] }
        : input,
    );
    if (!need) {
      throw new InvalidInputError({
        code: COUNCIL_EVENT_REFUSAL.need,
        message: 'Say what each chapter sends.',
      });
    }
    return {
      name: input.name.trim(),
      description: input.description?.trim() || null,
      location: input.location?.trim() || null,
      starts_at: input.starts_at,
      ends_at: input.ends_at,
      chapter_ids: await this.pickedChapters(
        councilId,
        input.chapter_ids,
        before,
      ),
      ...need,
    };
  }

  private async pickedChapters(
    councilId: string,
    picked: string[] | null,
    before?: CouncilEvent,
  ): Promise<string[] | null> {
    if (picked === null || picked.length === 0) return picked;
    const links = await this.affiliations.findLiveLinksForCouncil(councilId);
    // One that has left the council since stays on an event it was picked for.
    const allowed = new Set([
      ...links
        .filter((link) => link.status === 'accepted')
        .map((link) => link.chapter_id),
      ...(before?.chapter_ids ?? []),
    ]);
    const ids = [...new Set(picked)];
    if (ids.some((id) => !allowed.has(id))) {
      throw new InvalidInputError({
        code: COUNCIL_EVENT_REFUSAL.chapters,
        message: "A chapter you picked isn't in the council.",
      });
    }
    return ids;
  }

  private async detail(event: CouncilEvent): Promise<CouncilEventDetail> {
    const counts = await this.events.counts([event.id]);
    return {
      ...rowOf(event),
      chapters: await councilEventChapterRows(this.chapters, counts),
      people: counts.reduce((sum, count) => sum + count.people, 0),
    };
  }

  private async people(
    councilId: string,
    eventId: string,
    chapterId: string,
  ): Promise<CouncilEventPersonView[]> {
    const [people, links] = await Promise.all([
      this.events.sheet(eventId, chapterId),
      this.affiliations.findLiveLinksForCouncil(councilId),
    ]);
    // Titles are read as they are now, so only from a chapter still in the
    // council.
    const joined = links.some(
      (link) => link.chapter_id === chapterId && link.status === 'accepted',
    );
    const roster =
      joined && people.some((person) => person.user_id !== null)
        ? await this.members.findRosterByChapter(chapterId)
        : [];
    const titles = new Map(roster.map((entry) => [entry.user_id, entry.title]));
    return people.map((person) => ({
      ...withoutUser(person),
      title: (person.user_id && titles.get(person.user_id)) || null,
    }));
  }

  private record(
    name: string,
    councilId: string,
    properties?: AnalyticsProperties,
  ): void {
    void this.analytics.trackForChapter(name, councilId, properties);
  }
}

/** The chapters of a count, named, A to Z. */
export async function councilEventChapterRows(
  chapters: Pick<IChapterRepository, 'findByIds'>,
  counts: CouncilEventCount[],
): Promise<CouncilEventChapterView[]> {
  if (counts.length === 0) return [];
  const found = await chapters.findByIds(
    counts.map((count) => count.chapter_id),
  );
  const byId = new Map(found.map((chapter) => [chapter.id, chapter]));
  return counts
    .flatMap((count) => {
      const chapter = byId.get(count.chapter_id);
      return chapter
        ? [
            {
              ...tenantView(chapter),
              needed: count.needed,
              here: count.here,
              people: count.people,
            },
          ]
        : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function rowOf(event: CouncilEvent): CouncilEventRow {
  return { ...councilEventView(event), chapter_ids: event.chapter_ids };
}

/** A council reads a name, never the account behind it. */
function withoutUser(
  person: CouncilEventPerson,
): Omit<CouncilEventPersonView, 'title'> {
  const { id, chapter_id, name, typed, roles, checked_in_at } = person;
  return { id, chapter_id, name, typed, roles, checked_in_at };
}

function askedOf(event: CouncilEvent): AnalyticsProperties {
  return {
    need: event.need_kind,
    chapters:
      event.chapter_ids === null
        ? 'all'
        : event.chapter_ids.length === 0
          ? 'none'
          : 'picked',
  };
}
