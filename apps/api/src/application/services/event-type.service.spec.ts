import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { EVENT_TYPE_COLOR_KEYS, EVENT_TYPES_MAX } from '@repo/validation';
import type { IEventTypeRepository } from '#domain/repositories/event-type.repository.interface';
import type { EventType } from '#domain/entities/event-type.entity';
import { EventTypeService } from './event-type.service';

const type = (overrides: Partial<EventType> = {}): EventType => ({
  id: 'type-1',
  chapter_id: 'ch-1',
  name: 'Chapter meeting',
  point_value: 10,
  is_mandatory: true,
  color: null,
  color_key: 'amber',
  counts_study_hours: false,
  position: 1,
  created_at: '2026-11-11T00:00:00.000Z',
  updated_at: '2026-11-11T00:00:00.000Z',
  ...overrides,
});

describe('EventTypeService', () => {
  let repo: jest.Mocked<IEventTypeRepository>;
  let service: EventTypeService;

  beforeEach(() => {
    repo = {
      findByChapter: jest.fn().mockResolvedValue([]),
      findById: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };
    service = new EventTypeService(repo);
  });

  describe('create', () => {
    it('adds the type after the last one, trimmed, with its defaults', async () => {
      repo.findByChapter.mockResolvedValue([
        type({ position: 3 }),
        type({ id: 'type-2', position: 7, color_key: 'sky' }),
      ]);
      repo.create.mockImplementation(async (data) => type(data));

      await service.create('ch-1', { name: '  Work party ' });

      expect(repo.create).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        name: 'Work party',
        point_value: 0,
        is_mandatory: false,
        color: null,
        // Amber and sky are worn, so the first of the eight still free.
        color_key: 'coral',
        counts_study_hours: false,
        position: 8,
      });
    });

    it("gives a chapter's first type the first colour", async () => {
      repo.create.mockImplementation(async (data) => type(data));
      await service.create('ch-1', { name: 'Social' });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ color_key: EVENT_TYPE_COLOR_KEYS[0] }),
      );
    });

    it('gives the ninth type the colour worn least once all eight are taken', async () => {
      repo.findByChapter.mockResolvedValue([
        ...EVENT_TYPE_COLOR_KEYS.map((color_key, i) =>
          type({ id: `t-${i}`, position: i, color_key }),
        ),
        type({ id: 't-8', position: 8, color_key: 'amber' }),
      ]);
      repo.create.mockImplementation(async (data) => type(data));
      await service.create('ch-1', { name: 'Tenth' });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ color_key: 'coral' }),
      );
    });

    it("stores the officer's colour, even one another type wears", async () => {
      repo.findByChapter.mockResolvedValue([type({ color_key: 'teal' })]);
      repo.create.mockImplementation(async (data) => type(data));
      await service.create('ch-1', { name: 'Formal', color_key: 'teal' });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ color_key: 'teal' }),
      );
    });

    it('never stores a colour off the list, whatever reaches it', async () => {
      repo.create.mockImplementation(async (data) => type(data));
      await service.create('ch-1', { name: 'Formal', color_key: 'mauve' });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ color_key: 'amber' }),
      );
    });

    it('leaves the legacy hue and the new colour to themselves', async () => {
      repo.create.mockImplementation(async (data) => type(data));
      await service.create('ch-1', {
        name: 'Formal',
        color: '#F2994A',
        color_key: 'pink',
      });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ color: '#F2994A', color_key: 'pink' }),
      );
    });

    it('stores a picked hue', async () => {
      repo.create.mockImplementation(async (data) => type(data));
      // The DTO admits only the listed spellings (`@IsIn(EVENT_TYPE_HUES)`).
      await service.create('ch-1', { name: 'Formal', color: '#F2994A' });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ color: '#F2994A' }),
      );
    });

    it('makes a type that counts study hours when asked to (#8758)', async () => {
      repo.create.mockImplementation(async (data) => type(data));
      await service.create('ch-1', { name: 'Study', counts_study_hours: true });
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Study', counts_study_hours: true }),
      );
    });

    it('refuses a name the chapter already has', async () => {
      repo.create.mockResolvedValue(null);
      await expect(
        service.create('ch-1', { name: 'Social' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('refuses past the cap', async () => {
      repo.findByChapter.mockResolvedValue(
        Array.from({ length: EVENT_TYPES_MAX }, (_, i) =>
          type({ id: `t-${i}`, position: i }),
        ),
      );
      await expect(
        service.create('ch-1', { name: 'One more' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('writes only the fields sent', async () => {
      repo.update.mockResolvedValue(type({ point_value: 15 }));
      await service.update('type-1', 'ch-1', { point_value: 15 });
      expect(repo.update).toHaveBeenCalledWith('type-1', 'ch-1', {
        point_value: 15,
      });
    });

    it('writes a picked hue, and null to go back to the derived one', async () => {
      repo.update.mockResolvedValue(type());
      await service.update('type-1', 'ch-1', { color: '#3DD6C4' });
      expect(repo.update).toHaveBeenLastCalledWith('type-1', 'ch-1', {
        color: '#3DD6C4',
      });
      await service.update('type-1', 'ch-1', { color: null });
      expect(repo.update).toHaveBeenLastCalledWith('type-1', 'ch-1', {
        color: null,
      });
    });

    it('writes a picked colour and nothing else, the legacy hue included', async () => {
      repo.update.mockResolvedValue(type({ color_key: 'green' }));
      await service.update('type-1', 'ch-1', { color_key: 'green' });
      expect(repo.update).toHaveBeenCalledWith('type-1', 'ch-1', {
        color_key: 'green',
      });
    });

    it('turns study hours on and off, and nothing else', async () => {
      repo.update.mockResolvedValue(type());
      for (const counts_study_hours of [true, false]) {
        await service.update('type-1', 'ch-1', { counts_study_hours });
        expect(repo.update).toHaveBeenLastCalledWith('type-1', 'ch-1', {
          counts_study_hours,
        });
      }
    });

    it('keeps the colour it has when sent one off the list', async () => {
      repo.findById.mockResolvedValue(type());
      await service.update('type-1', 'ch-1', { color_key: 'mauve' });
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('is a 404 for a type outside the chapter', async () => {
      repo.update.mockResolvedValue(undefined);
      await expect(
        service.update('type-x', 'ch-1', { name: 'Formal' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('is a 409 for a taken name', async () => {
      repo.update.mockResolvedValue(null);
      await expect(
        service.update('type-1', 'ch-1', { name: 'Social' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('reads the type back for an empty patch, writing nothing', async () => {
      repo.findById.mockResolvedValue(type());
      await expect(service.update('type-1', 'ch-1', {})).resolves.toEqual(
        type(),
      );
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes a type of the chapter', async () => {
      repo.findById.mockResolvedValue(type());
      await service.remove('type-1', 'ch-1');
      expect(repo.delete).toHaveBeenCalledWith('type-1', 'ch-1');
    });

    it('is a 404 for a type outside the chapter', async () => {
      await expect(service.remove('type-x', 'ch-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.delete).not.toHaveBeenCalled();
    });
  });

  describe('countsStudyHours', () => {
    it.each([true, false])('says what the type says: %s', async (counts) => {
      repo.findById.mockResolvedValue(type({ counts_study_hours: counts }));
      await expect(
        service.countsStudyHours('type-1', 'ch-1', null),
      ).resolves.toBe(counts);
      expect(repo.findById).toHaveBeenCalledWith('type-1', 'ch-1');
    });

    it('is no for an event with no type, without a read', async () => {
      await expect(service.countsStudyHours(null, 'ch-1', null)).resolves.toBe(
        false,
      );
      await expect(
        service.countsStudyHours(undefined, 'ch-1', null),
      ).resolves.toBe(false);
      expect(repo.findById).not.toHaveBeenCalled();
    });

    it('is no for a type since deleted', async () => {
      await expect(
        service.countsStudyHours('gone', 'ch-1', null),
      ).resolves.toBe(false);
    });

    it('is no while the chapter has Hours off, whatever the type says', async () => {
      repo.findById.mockResolvedValue(type({ counts_study_hours: true }));
      await expect(
        service.countsStudyHours('type-1', 'ch-1', { hours: false }),
      ).resolves.toBe(false);
      await expect(
        service.countsStudyHours('type-1', 'ch-1', { hours: true }),
      ).resolves.toBe(true);
    });
  });

  describe('assertBelongs', () => {
    it('passes no type at all without a read', async () => {
      await service.assertBelongs(null, 'ch-1');
      await service.assertBelongs(undefined, 'ch-1');
      expect(repo.findById).not.toHaveBeenCalled();
    });

    it("refuses another chapter's type with a 400", async () => {
      await expect(
        service.assertBelongs('type-other', 'ch-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.findById).toHaveBeenCalledWith('type-other', 'ch-1');
    });
  });
});
