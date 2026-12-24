import { Inject, Injectable } from '@nestjs/common';
import {
  COUNCIL_EVENT_REFUSAL,
  type AnalyticsProperties,
} from '@repo/validation';
import type {
  ChapterCouncilEvent,
  CouncilEventPerson,
} from '#domain/entities/council-event.entity';
import { InvalidInputError } from '#domain/errors/domain-error';
import {
  COUNCIL_EVENT_REPOSITORY,
  type ICouncilEventRepository,
} from '#domain/repositories/council-event.repository.interface';
import { AnalyticsService } from './analytics.service';
import {
  councilEventNotFound,
  councilEventView,
  tenantView,
  type CouncilEventTenant,
  type CouncilEventView,
} from './council-event-views';
import { MemberService } from './member.service';

/** An event a chapter's council runs, as one of its members reads it. */
export interface ChapterCouncilEventView extends CouncilEventView {
  council: CouncilEventTenant;
  /** What the chapter has to send: people, or roles. 0 when nothing is asked. */
  needed: number;
  here: number;
  people: number;
  going: number;
  my_pick: 'going' | 'cant' | null;
  my_roles: string[];
  open_roles: string[];
  my_check_in_at: string | null;
}

export interface ChapterCouncilEventGoingView {
  user_id: string;
  name: string;
  title: string | null;
  cant: boolean;
  /** Who picked them; null once that account is gone. */
  picked_by_name: string | null;
}

export interface ChapterCouncilEventDetail extends ChapterCouncilEventView {
  going_people: ChapterCouncilEventGoingView[];
  /** One per role asked for, in the council's order. */
  roles: {
    label: string;
    people: { user_id: string; name: string }[];
    /** Chosen by the chapter, rather than its own role of that name. */
    chosen: boolean;
  }[];
  /** The chapter's own part of the sign-in sheet. */
  here_people: CouncilEventPerson[];
}

/**
 * A chapter's side of its council's events (#8909,
 * `spec/behavior/council-events.md` § In a chapter). Who a chapter picks is
 * its own: nothing here is read by a council's route.
 */
@Injectable()
export class ChapterCouncilEventService {
  constructor(
    @Inject(COUNCIL_EVENT_REPOSITORY)
    private readonly events: ICouncilEventRepository,
    private readonly members: MemberService,
    private readonly analytics: AnalyticsService,
  ) {}

  async list(
    chapterId: string,
    userId: string,
    since?: string,
  ): Promise<ChapterCouncilEventView[]> {
    const events = await this.events.findForChapter(chapterId, userId, {
      since,
    });
    return events.map(viewOf);
  }

  async get(
    chapterId: string,
    userId: string,
    id: string,
  ): Promise<ChapterCouncilEventDetail> {
    const event = await this.event(chapterId, userId, id);
    const [going, holders, here, roster] = await Promise.all([
      this.events.going(chapterId, id),
      this.events.roleHolders(chapterId, event.need_roles),
      this.events.sheet(id, chapterId),
      this.members.findRosterByChapter(chapterId),
    ]);
    const byId = new Map(roster.map((entry) => [entry.user_id, entry]));
    return {
      ...viewOf(event),
      // Someone who left the chapter since isn't going for it.
      going_people: going.flatMap((pick) => {
        const person = byId.get(pick.user_id);
        return person
          ? [
              {
                user_id: pick.user_id,
                name: person.display_name,
                title: person.title,
                cant: pick.cant,
                picked_by_name:
                  (pick.picked_by && byId.get(pick.picked_by)?.display_name) ||
                  null,
              },
            ]
          : [];
      }),
      roles: event.need_roles.map((label) => {
        const held = holders.filter((holder) => holder.label === label);
        return {
          label,
          people: held.flatMap((holder) => {
            const person = byId.get(holder.user_id);
            return person
              ? [{ user_id: holder.user_id, name: person.display_name }]
              : [];
          }),
          chosen: held.some((holder) => holder.chosen),
        };
      }),
      here_people: here,
    };
  }

  async addGoing(
    chapterId: string,
    userId: string,
    id: string,
    picked: string[],
  ): Promise<ChapterCouncilEventDetail> {
    await this.event(chapterId, userId, id);
    const ids = [...new Set(picked)];
    await this.assertInChapter(chapterId, ids);
    await this.events.addGoing(chapterId, id, ids, userId);
    this.record('council_event_going_added', chapterId, { people: ids.length });
    return this.get(chapterId, userId, id);
  }

  async removeGoing(
    chapterId: string,
    userId: string,
    id: string,
    person: string,
  ): Promise<ChapterCouncilEventDetail> {
    await this.event(chapterId, userId, id);
    await this.events.removeGoing(chapterId, id, person);
    this.record('council_event_going_removed', chapterId);
    return this.get(chapterId, userId, id);
  }

  /** A picked member says whether they can make it. */
  async answer(
    chapterId: string,
    userId: string,
    id: string,
    cant: boolean,
  ): Promise<ChapterCouncilEventDetail> {
    await this.event(chapterId, userId, id);
    await this.events.setCant(chapterId, id, userId, cant);
    this.record('council_event_pick_answered', chapterId, {
      answer: cant ? 'cant' : 'going',
    });
    return this.get(chapterId, userId, id);
  }

  /** Chooses who fills a role the event asks for; null goes back to none. */
  async chooseRole(
    chapterId: string,
    userId: string,
    id: string,
    label: string,
    person: string | null,
  ): Promise<ChapterCouncilEventDetail> {
    const event = await this.event(chapterId, userId, id);
    if (!event.need_roles.includes(label)) {
      throw new InvalidInputError({
        code: COUNCIL_EVENT_REFUSAL.role,
        message: "The event doesn't ask for that role anymore.",
      });
    }
    if (person) await this.assertInChapter(chapterId, [person]);
    await this.events.setRoleHolder(chapterId, label, person, userId);
    this.record('council_event_role_chosen', chapterId, {
      cleared: person === null,
    });
    return this.get(chapterId, userId, id);
  }

  private async event(
    chapterId: string,
    userId: string,
    id: string,
  ): Promise<ChapterCouncilEvent> {
    const [event] = await this.events.findForChapter(chapterId, userId, {
      eventId: id,
    });
    if (!event) throw councilEventNotFound();
    return event;
  }

  private async assertInChapter(
    chapterId: string,
    userIds: string[],
  ): Promise<void> {
    const roster = await this.members.findRosterByChapter(chapterId);
    const inChapter = new Set(roster.map((entry) => entry.user_id));
    if (userIds.some((id) => !inChapter.has(id))) {
      throw new InvalidInputError({
        code: COUNCIL_EVENT_REFUSAL.person,
        message: "Someone you picked isn't in the chapter anymore.",
      });
    }
  }

  private record(
    name: string,
    chapterId: string,
    properties?: AnalyticsProperties,
  ): void {
    void this.analytics.trackForChapter(name, chapterId, properties);
  }
}

function viewOf(event: ChapterCouncilEvent): ChapterCouncilEventView {
  return {
    ...councilEventView(event),
    council: tenantView({
      id: event.council_id,
      name: event.council_name,
      branding: event.council_branding,
    }),
    needed: event.needed,
    here: event.here,
    people: event.people,
    going: event.going,
    my_pick: event.my_pick ? (event.my_pick.cant ? 'cant' : 'going') : null,
    my_roles: event.my_roles,
    open_roles: event.open_roles,
    my_check_in_at: event.my_check_in_at,
  };
}
