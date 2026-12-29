import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  COUNCIL_CHECK_IN_NAME_MAX,
  COUNCIL_CHECK_IN_REFUSAL,
  councilCheckInUrl,
  isCouncilCheckInOpen,
  type AnalyticsProperties,
} from '@repo/validation';
import type {
  CouncilCheckInResult,
  CouncilEvent,
  CouncilEventPerson,
} from '#domain/entities/council-event.entity';
import {
  ConflictError,
  InvalidInputError,
  type DomainError,
} from '#domain/errors/domain-error';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import {
  COUNCIL_EVENT_REPOSITORY,
  type ICouncilEventRepository,
} from '#domain/repositories/council-event.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  councilCodeKind,
  councilLiveCode,
  mintCouncilPass,
  verifyCouncilPass,
} from '#domain/utils/council-check-in-code';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { AnalyticsService } from './analytics.service';
import { checkInTokenSecret } from './check-in-token-secret';
import {
  councilEventNotFound,
  tenantView,
  type CouncilEventTenant,
} from './council-event-views';
import {
  councilEventChapterRows,
  type CouncilEventChapterView,
} from './council-event.service';

export interface CouncilScreenView {
  council: CouncilEventTenant;
  name: string;
  open: boolean;
  /** What the code holds; null while check-in is closed. */
  code: { url: string; rotates_in_ms: number; window_ms: number } | null;
  people: number;
  /** Each chapter's mark, lit once it has sent what was asked. */
  chapters: (CouncilEventTenant & { lit: boolean })[];
}

export interface CouncilCheckInStart {
  /** Good for this event for ten minutes. */
  pass: string;
  event: { id: string; name: string };
  council: CouncilEventTenant;
  chapters: CouncilEventTenant[];
  /** The roles the form asks which of, when the event asks for roles. */
  roles: string[];
}

export interface CouncilCheckInDone {
  event: { id: string; name: string };
  council: CouncilEventTenant;
  chapter: CouncilEventTenant;
  checked_in_at: string;
  already: boolean;
}

export interface CouncilCheckInMine extends CouncilCheckInDone {
  check_in_id: string;
  need_kind: CouncilEvent['need_kind'];
  needed: number;
  here: number;
  /** Their own chapter's people so far. */
  here_people: CouncilEventPerson[];
}

/**
 * Checking in to a council event by scanning (#8909,
 * `spec/behavior/council-events.md` § Checking in): the big screen's code, and
 * what a scan does. Councils only: nobody checks themselves in to a chapter's
 * own event (`events.md` § Check-In).
 *
 * A scan is worth what the code proves, that someone could see it: the code
 * is checked first and becomes a pass, and only a pass puts anyone on the
 * sheet.
 */
@Injectable()
export class CouncilCheckInService {
  private readonly origin: string;

  constructor(
    @Inject(COUNCIL_EVENT_REPOSITORY)
    private readonly events: ICouncilEventRepository,
    @Inject(CHAPTER_REPOSITORY) private readonly chapters: IChapterRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    private readonly analytics: AnalyticsService,
    config: ConfigService,
  ) {
    this.origin = resolveAppOrigin(config);
  }

  /**
   * The slide link's page, read every few seconds while it is up. `opening` is
   * the page's first read, which is the one recorded: nobody is signed in
   * there, so the page can't record itself.
   */
  async screen(key: string, opening = false): Promise<CouncilScreenView> {
    const event = await this.events.findByScreenKey(key);
    if (!event) throw councilEventNotFound();
    const now = Date.now();
    const open = isCouncilCheckInOpen(event, new Date(now));
    if (opening) this.record('council_code_screen_opened', event, { open });
    const [council, chapters] = await Promise.all([
      this.council(event),
      this.rows(event),
    ]);
    let code: CouncilScreenView['code'] = null;
    if (open) {
      const live = councilLiveCode(event.id, checkInTokenSecret(), now);
      code = {
        url: councilCheckInUrl(this.origin, event.id, live.token),
        rotates_in_ms: live.rotatesInMs,
        window_ms: live.windowMs,
      };
    }
    return {
      council,
      name: event.name,
      open,
      code,
      people: chapters.reduce((sum, chapter) => sum + chapter.people, 0),
      chapters: chapters.map(({ needed, here, people, ...chapter }) => ({
        ...chapter,
        lit: people > 0 && here >= needed,
      })),
    };
  }

  /** Turns the code someone scanned into a pass. */
  async start(eventId: string, token: string): Promise<CouncilCheckInStart> {
    const event = await this.events.findById(eventId);
    if (!event) throw councilEventNotFound();
    const now = Date.now();
    const secret = checkInTokenSecret();
    const kind = councilCodeKind(token, event.id, secret, now);
    if (!kind) throw this.refuse(event, 'code');
    if (!isCouncilCheckInOpen(event, new Date(now))) {
      throw this.refuse(event, 'closed');
    }
    const [council, chapters] = await Promise.all([
      this.council(event),
      this.rows(event),
    ]);
    this.record('council_check_in_scanned', event, { code: kind });
    return {
      pass: mintCouncilPass(event.id, secret, now),
      event: { id: event.id, name: event.name },
      council,
      chapters: chapters.map(({ id, name, mark_text, color }) => ({
        id,
        name,
        mark_text,
        color,
      })),
      roles: event.need_roles,
    };
  }

  /** The short form: a name and a chapter, from someone with no account. */
  async typed(input: {
    eventId: string;
    pass: string;
    name: string;
    chapterId: string;
    role: string | null;
  }): Promise<CouncilCheckInDone> {
    const event = await this.passed(input.eventId, input.pass);
    const name = input.name.trim().replace(/\s+/g, ' ');
    if (!name || name.length > COUNCIL_CHECK_IN_NAME_MAX) {
      throw this.refuse(event, 'name');
    }
    const done = await this.put(event, {
      chapterId: input.chapterId,
      userId: null,
      name,
      role: input.role,
    });
    this.record('council_event_checked_in', event, {
      way: 'form',
      already: done.already,
    });
    // Whoever types a name is not told it was already on the sheet, or since
    // when: with no account, that would answer who is here.
    return this.done(event, {
      chapter_id: done.chapter_id,
      checked_in_at: new Date().toISOString(),
      already: false,
    });
  }

  /**
   * The caller, for the one of the event's chapters they're in. Null when
   * they're in none: the page shows the form.
   */
  async mine(
    eventId: string,
    pass: string,
    userId: string,
  ): Promise<CouncilCheckInMine | null> {
    const event = await this.passed(eventId, pass);
    const [memberships, counts] = await Promise.all([
      this.members.findByUser(userId),
      this.events.counts([event.id]),
    ]);
    const theirs = new Set(memberships.map((member) => member.chapter_id));
    const chapterId = counts.find((count) =>
      theirs.has(count.chapter_id),
    )?.chapter_id;
    if (!chapterId) {
      this.record('council_check_in_no_chapter', event);
      return null;
    }
    const put = await this.put(event, {
      chapterId,
      userId,
      name: null,
      role: null,
    });
    this.record('council_event_checked_in', event, {
      way: 'account',
      already: put.already,
    });
    const [done, [count], people] = await Promise.all([
      this.done(event, put),
      this.events.counts([event.id], put.chapter_id),
      this.events.sheet(event.id, put.chapter_id),
    ]);
    return {
      ...done,
      check_in_id: put.id,
      need_kind: event.need_kind,
      needed: count?.needed ?? 0,
      here: count?.here ?? 0,
      // Someone checked in for a chapter they have since left reads only
      // their own line of its sheet.
      here_people: theirs.has(put.chapter_id)
        ? people
        : people.filter((person) => person.user_id === userId),
    };
  }

  // Helpers ----------------------------------------------------------------------

  private async passed(eventId: string, pass: string): Promise<CouncilEvent> {
    const event = await this.events.findById(eventId);
    if (!event) throw councilEventNotFound();
    if (!verifyCouncilPass(pass, event.id, checkInTokenSecret(), Date.now())) {
      throw this.refuse(event, 'code');
    }
    return event;
  }

  private async put(
    event: CouncilEvent,
    input: {
      chapterId: string;
      userId: string | null;
      name: string | null;
      role: string | null;
    },
  ): Promise<Extract<CouncilCheckInResult, { id: string }>> {
    const result = await this.events.checkIn({ eventId: event.id, ...input });
    if (result.refused === undefined) return result;
    if (result.refused === 'gone') throw councilEventNotFound();
    throw this.refuse(event, result.refused);
  }

  private async done(
    event: CouncilEvent,
    put: { chapter_id: string; checked_in_at: string; already: boolean },
  ): Promise<CouncilCheckInDone> {
    const [council, chapter] = await Promise.all([
      this.council(event),
      this.chapters.findById(put.chapter_id),
    ]);
    if (!chapter) throw councilEventNotFound();
    return {
      event: { id: event.id, name: event.name },
      council,
      chapter: tenantView(chapter),
      checked_in_at: put.checked_in_at,
      already: put.already,
    };
  }

  private async council(event: CouncilEvent): Promise<CouncilEventTenant> {
    const council = await this.chapters.findById(event.council_id);
    if (!council) throw councilEventNotFound();
    return tenantView(council);
  }

  private async rows(event: CouncilEvent): Promise<CouncilEventChapterView[]> {
    return councilEventChapterRows(
      this.chapters,
      await this.events.counts([event.id]),
    );
  }

  private refuse(
    event: CouncilEvent,
    reason: keyof typeof COUNCIL_CHECK_IN_REFUSAL,
  ): DomainError {
    this.record('council_check_in_refused', event, { reason });
    const refusal = {
      code: COUNCIL_CHECK_IN_REFUSAL[reason],
      message: REFUSAL_WORDS[reason],
    };
    return reason === 'closed'
      ? new ConflictError(refusal)
      : new InvalidInputError(refusal);
  }

  private record(
    name: string,
    event: CouncilEvent,
    properties?: AnalyticsProperties,
  ): void {
    void this.analytics.trackForChapter(name, event.council_id, properties);
  }
}

const REFUSAL_WORDS: Record<keyof typeof COUNCIL_CHECK_IN_REFUSAL, string> = {
  code: 'That code has changed. Scan the one on the screen now.',
  closed: "Check-in isn't open.",
  chapter: "That chapter isn't at this event.",
  name: 'Enter your name.',
};
