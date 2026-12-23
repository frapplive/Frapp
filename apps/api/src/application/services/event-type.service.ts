import { Inject, Injectable } from '@nestjs/common';
import {
  EVENT_TYPES_MAX,
  eventTypeColorKeyOrNull,
  eventTypeHueOrNull,
  isModuleEnabled,
  nextEventTypeColorKey,
} from '@repo/validation';
import { EVENT_TYPE_REPOSITORY } from '#domain/repositories/event-type.repository.interface';
import type { IEventTypeRepository } from '#domain/repositories/event-type.repository.interface';
import type { EventType } from '#domain/entities/event-type.entity';
import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '#domain/errors/domain-error';

/**
 * A chapter's event types (#3730, `spec/behavior/events.md` § Event types).
 *
 * A type is a name and the points and attendance an event of that kind starts
 * from. The New event form copies them onto the event, which keeps its own
 * values, so nothing here touches events: editing or deleting a type leaves
 * every event already made as it was (a delete only clears their type).
 */
@Injectable()
export class EventTypeService {
  constructor(
    @Inject(EVENT_TYPE_REPOSITORY)
    private readonly eventTypeRepo: IEventTypeRepository,
  ) {}

  list(chapterId: string): Promise<EventType[]> {
    return this.eventTypeRepo.findByChapter(chapterId);
  }

  /** Adds a type at the end of the chapter's list. */
  async create(
    chapterId: string,
    input: {
      name: string;
      point_value?: number;
      is_mandatory?: boolean;
      color?: string | null;
      color_key?: string;
      counts_study_hours?: boolean;
    },
  ): Promise<EventType> {
    const existing = await this.eventTypeRepo.findByChapter(chapterId);
    if (existing.length >= EVENT_TYPES_MAX) {
      throw new InvalidInputError(
        `A chapter can have at most ${EVENT_TYPES_MAX} event types`,
      );
    }
    const last = existing.reduce((max, t) => Math.max(max, t.position), 0);
    const created = await this.eventTypeRepo.create({
      chapter_id: chapterId,
      name: input.name.trim(),
      point_value: input.point_value ?? 0,
      is_mandatory: input.is_mandatory ?? false,
      color: eventTypeHueOrNull(input.color),
      // Every type carries a colour in the new look (#6449): the officer's
      // pick, else the one the chapter wears least.
      color_key:
        eventTypeColorKeyOrNull(input.color_key) ??
        nextEventTypeColorKey(existing.map((t) => t.color_key)),
      counts_study_hours: input.counts_study_hours ?? false,
      position: last + 1,
    });
    if (!created) throw this.nameTaken(input.name);
    return created;
  }

  async update(
    id: string,
    chapterId: string,
    input: {
      name?: string;
      point_value?: number;
      is_mandatory?: boolean;
      color?: string | null;
      color_key?: string;
      counts_study_hours?: boolean;
    },
  ): Promise<EventType> {
    // Rebuilt key by key, so only the six editable columns can reach the
    // write whatever the DTO instance carries.
    const patch: Partial<
      Pick<
        EventType,
        | 'name'
        | 'point_value'
        | 'is_mandatory'
        | 'color'
        | 'color_key'
        | 'counts_study_hours'
      >
    > = {};
    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.point_value !== undefined) patch.point_value = input.point_value;
    if (input.is_mandatory !== undefined) {
      patch.is_mandatory = input.is_mandatory;
    }
    // Null clears a picked hue, so the type takes its derived one again.
    if (input.color !== undefined) {
      patch.color = eventTypeHueOrNull(input.color);
    }
    // A type always carries one, so there is no clearing it: anything that
    // isn't one of the eight leaves it as it was (the DTO refuses it first).
    const colorKey = eventTypeColorKeyOrNull(input.color_key);
    if (colorKey) patch.color_key = colorKey;
    if (typeof input.counts_study_hours === 'boolean') {
      patch.counts_study_hours = input.counts_study_hours;
    }
    if (Object.keys(patch).length === 0) {
      const found = await this.eventTypeRepo.findById(id, chapterId);
      if (!found) throw new NotFoundError('Event type not found');
      return found;
    }
    const updated = await this.eventTypeRepo.update(id, chapterId, patch);
    if (updated === undefined) {
      throw new NotFoundError('Event type not found');
    }
    if (updated === null) throw this.nameTaken(input.name ?? '');
    return updated;
  }

  /** Its events keep their points and attendance and lose the type. */
  async remove(id: string, chapterId: string): Promise<void> {
    const found = await this.eventTypeRepo.findById(id, chapterId);
    if (!found) throw new NotFoundError('Event type not found');
    await this.eventTypeRepo.delete(id, chapterId);
  }

  /**
   * Refuses a type id that isn't one of the chapter's, before an event write
   * reaches the composite foreign key (which would otherwise surface as a
   * 500). `null` and `undefined` pass: no type, or the field left alone.
   */
  async assertBelongs(
    id: string | null | undefined,
    chapterId: string,
  ): Promise<void> {
    if (id === null || id === undefined) return;
    const found = await this.eventTypeRepo.findById(id, chapterId);
    if (!found) throw new InvalidInputError('Event type not found');
  }

  /**
   * Whether an event of this type earns study hours (#8758). An event with no
   * type, or one whose type has since been deleted, earns none, and none does
   * while the chapter has Hours off. `modules` is the chapter's
   * `enabled_modules`, null for none switched off.
   */
  async countsStudyHours(
    id: string | null | undefined,
    chapterId: string,
    modules: Record<string, boolean> | null,
  ): Promise<boolean> {
    if (!id || !isModuleEnabled(modules, 'hours')) return false;
    const type = await this.eventTypeRepo.findById(id, chapterId);
    return type?.counts_study_hours ?? false;
  }

  private nameTaken(name: string): ConflictError {
    return new ConflictError(
      `This chapter already has an event type named "${name.trim()}"`,
    );
  }
}
