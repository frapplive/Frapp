import type {
  ChapterCouncilEvent,
  CouncilCheckInResult,
  CouncilEvent,
  CouncilEventCount,
  CouncilEventGoing,
  CouncilEventPerson,
  CouncilRoleHolder,
} from '../entities/council-event.entity';

export const COUNCIL_EVENT_REPOSITORY = 'COUNCIL_EVENT_REPOSITORY';

/** What an officer sets. */
export type CouncilEventFields = Pick<
  CouncilEvent,
  | 'name'
  | 'description'
  | 'location'
  | 'starts_at'
  | 'ends_at'
  | 'chapter_ids'
  | 'need_kind'
  | 'need_value'
  | 'need_roles'
>;

/**
 * Council events (#8909). The council's reads and writes are keyed by the
 * council, a chapter's by the chapter. The three that take only an event or
 * its screen's key serve a scan, which belongs to neither: the code is what
 * was checked first.
 */
export interface ICouncilEventRepository {
  // The council's
  findByCouncil(councilId: string): Promise<CouncilEvent[]>;
  findForCouncil(councilId: string, id: string): Promise<CouncilEvent | null>;
  create(
    row: CouncilEventFields & { council_id: string; created_by: string },
  ): Promise<CouncilEvent>;
  /** Null when the council has no such event. */
  update(
    councilId: string,
    id: string,
    changes: Partial<
      CouncilEventFields &
        Pick<CouncilEvent, 'check_in_until' | 'check_in_opened_at'>
    >,
  ): Promise<CouncilEvent | null>;
  /** Moves when an open check-in closes. Null when it isn't open. */
  extendOpenCheckIn(
    councilId: string,
    id: string,
    until: string,
  ): Promise<CouncilEvent | null>;
  delete(councilId: string, id: string): Promise<boolean>;
  /** Takes a typed name off an event's sheet; false when there is none. */
  removeTyped(eventId: string, checkInId: string): Promise<boolean>;

  /** Every chapter's count at these events, or one chapter's. */
  counts(eventIds: string[], chapterId?: string): Promise<CouncilEventCount[]>;
  /** The sign-in sheet, or one chapter's part of it. */
  sheet(eventId: string, chapterId?: string): Promise<CouncilEventPerson[]>;

  // A chapter's
  /** From councils that are approved and the chapter joined. */
  findForChapter(
    chapterId: string,
    userId: string,
    filter?: { eventId?: string; since?: string },
  ): Promise<ChapterCouncilEvent[]>;
  going(chapterId: string, eventId: string): Promise<CouncilEventGoing[]>;
  addGoing(
    chapterId: string,
    eventId: string,
    userIds: string[],
    pickedBy: string,
  ): Promise<void>;
  removeGoing(
    chapterId: string,
    eventId: string,
    userId: string,
  ): Promise<void>;
  setCant(
    chapterId: string,
    eventId: string,
    userId: string,
    cant: boolean,
  ): Promise<void>;
  roleHolders(
    chapterId: string,
    labels: string[],
  ): Promise<CouncilRoleHolder[]>;
  setRoleHolder(
    chapterId: string,
    label: string,
    userId: string | null,
    setBy: string,
  ): Promise<void>;

  // A scan's
  findById(id: string): Promise<CouncilEvent | null>;
  findByScreenKey(key: string): Promise<CouncilEvent | null>;
  checkIn(input: {
    eventId: string;
    chapterId: string;
    userId: string | null;
    name: string | null;
    role: string | null;
  }): Promise<CouncilCheckInResult>;
}
