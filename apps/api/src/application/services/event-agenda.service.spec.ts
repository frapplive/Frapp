import { BadRequestException } from '@nestjs/common';
import { FRAPP_LINK_NOT_PUBLIC_MESSAGE } from '@repo/validation';
import { Event } from '#domain/entities/event.entity';
import {
  baseEvent,
  createEventServiceFixture,
  occurrenceRows,
  type EventServiceFixture,
} from '#test/helpers/event-service.fixture';

/**
 * An event's agenda and attachments (#4934, `spec/behavior/events.md`
 * § Agenda and attachments): validated and normalized on the way in, written
 * to one meeting only, and never copied across a series.
 */
describe('EventService — agenda and attachments', () => {
  let service: EventServiceFixture['service'];
  let mockEventRepo: EventServiceFixture['mockEventRepo'];
  let mockDocumentRepo: EventServiceFixture['mockDocumentRepo'];

  const DOC_ID = '11111111-1111-4111-8111-111111111111';
  const upcoming: Event = {
    ...baseEvent,
    start_time: '2099-01-01T18:00:00.000Z',
    end_time: '2099-01-01T19:00:00.000Z',
  };
  const createBase = {
    chapter_id: 'ch-1',
    name: 'Chapter Meeting',
    start_time: '2026-12-01T18:00:00.000Z',
    end_time: '2026-12-01T19:00:00.000Z',
  };

  beforeEach(async () => {
    ({ service, mockEventRepo, mockDocumentRepo } =
      await createEventServiceFixture());
    mockEventRepo.create.mockImplementation(async (row) => ({
      ...baseEvent,
      ...row,
      id: 'evt-new',
    }));
    // A meeting that hasn't started: its agenda is open to any change.
    mockEventRepo.findById.mockResolvedValue(upcoming);
    mockEventRepo.update.mockImplementation(async (id, _chapterId, data) => ({
      ...baseEvent,
      ...data,
      id,
    }));
    mockEventRepo.updateAtAgendaRevision.mockImplementation(
      async (id, _chapterId, data, revision) => ({
        ...baseEvent,
        ...data,
        agenda_revision: revision + 1,
        id,
      }),
    );
  });

  describe('create', () => {
    it('stores the agenda and attachments, normalized', async () => {
      await service.create({
        ...createBase,
        agenda: [
          { id: 'a1', text: '  Treasurer   report ', done: false },
          { id: 'a2', text: 'Rush recap', done: true },
        ],
        attachments: [
          {
            id: 'x1',
            kind: 'link',
            url: ' https://docs.example.com/budget ',
            title: ' Budget ',
          },
          {
            id: 'x2',
            kind: 'document',
            document_id: DOC_ID,
            // A stray url on a document is dropped, not stored.
            url: 'https://ignored.example.com',
            title: 'Last week agenda',
          },
        ],
      });

      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          agenda: [
            { id: 'a1', text: 'Treasurer report', done: false },
            { id: 'a2', text: 'Rush recap', done: true },
          ],
          attachments: [
            {
              id: 'x1',
              kind: 'link',
              url: 'https://docs.example.com/budget',
              title: 'Budget',
            },
            {
              id: 'x2',
              kind: 'document',
              document_id: DOC_ID,
              title: 'Document',
            },
          ],
        }),
      );
      expect(mockDocumentRepo.findByIds).toHaveBeenCalledWith([DOC_ID], 'ch-1');
    });

    it('stores empty lists when none are sent', async () => {
      await service.create(createBase);
      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ agenda: [], attachments: [] }),
      );
      expect(mockDocumentRepo.findByIds).not.toHaveBeenCalled();
    });

    it("gives a series' other meetings none of the first meeting's", async () => {
      await service.create({
        ...createBase,
        recurrence_rule: 'WEEKLY',
        agenda: [{ id: 'a1', text: 'Opening', done: false }],
        attachments: [
          { id: 'x1', kind: 'link', url: 'https://a.example.com', title: 'A' },
        ],
      });
      const rows = occurrenceRows(mockEventRepo);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.agenda).toBeUndefined();
        expect(row.attachments).toBeUndefined();
      }
    });

    it.each([
      [
        'an empty agenda item',
        { agenda: [{ id: 'a1', text: '   ', done: false }] },
        'An agenda item needs some text.',
      ],
      [
        'two agenda items with one id',
        {
          agenda: [
            { id: 'a1', text: 'One', done: false },
            { id: 'a1', text: 'Two', done: false },
          ],
        },
        'agenda has two entries with id a1.',
      ],
      [
        'a link that is not http or https',
        {
          attachments: [
            {
              id: 'x1',
              kind: 'link' as const,
              url: 'javascript:alert(1)',
              title: 'Bad',
            },
          ],
        },
        'A link attachment needs a web address starting with http:// or https://.',
      ],
      [
        'a link to https://test, which no phone can open (#5883)',
        {
          attachments: [
            {
              id: 'x1',
              kind: 'link' as const,
              url: 'https://test',
              title: 'Dead',
            },
          ],
        },
        FRAPP_LINK_NOT_PUBLIC_MESSAGE,
      ],
      [
        'a link to http://localhost:3000, which no phone can open (#5883)',
        {
          attachments: [
            {
              id: 'x1',
              kind: 'link' as const,
              url: 'http://localhost:3000',
              title: 'Dead',
            },
          ],
        },
        FRAPP_LINK_NOT_PUBLIC_MESSAGE,
      ],
      [
        'a link to https://192.168.1.20, which no phone can open (#5883)',
        {
          attachments: [
            {
              id: 'x1',
              kind: 'link' as const,
              url: 'https://192.168.1.20',
              title: 'Dead',
            },
          ],
        },
        FRAPP_LINK_NOT_PUBLIC_MESSAGE,
      ],
      [
        'a document attachment with no document',
        {
          attachments: [
            { id: 'x1', kind: 'document' as const, title: 'Agenda' },
          ],
        },
        'A document link needs the document it points at.',
      ],
    ])('refuses %s with a 400 naming it', async (_label, extra, message) => {
      await expect(service.create({ ...createBase, ...extra })).rejects.toThrow(
        new BadRequestException(message),
      );
      expect(mockEventRepo.create).not.toHaveBeenCalled();
    });

    it("refuses a document that isn't one of the chapter's files, never naming it", async () => {
      mockDocumentRepo.findByIds.mockResolvedValue([]);
      await expect(
        service.create({
          ...createBase,
          attachments: [
            {
              id: 'x1',
              kind: 'document',
              document_id: DOC_ID,
              title: 'Bylaws',
            },
          ],
        }),
      ).rejects.toThrow(
        new BadRequestException(
          "A document you attached isn't one of this chapter's files any more. Remove it, or attach it again from Chapter Files.",
        ),
      );
      expect(mockEventRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('once the meeting has started (Paul 2026-11-20)', () => {
    const started: Event = {
      ...baseEvent,
      start_time: '2026-01-01T18:00:00.000Z',
      end_time: '2026-01-01T19:00:00.000Z',
      agenda: [
        { id: 'a1', text: 'Vote', done: false },
        { id: 'a2', text: 'Rush recap', done: false },
      ],
    };
    const locked = expect.objectContaining({
      response: expect.objectContaining({ code: 'event.agenda_locked' }),
    });

    beforeEach(() => {
      mockEventRepo.findById.mockResolvedValue(started);
    });

    it('still takes check-offs', async () => {
      await service.update('evt-1', 'ch-1', {
        agenda: [
          { id: 'a1', text: 'Vote', done: true },
          { id: 'a2', text: 'Rush recap', done: false },
        ],
      });
      expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
        agenda: [
          { id: 'a1', text: 'Vote', done: true },
          { id: 'a2', text: 'Rush recap', done: false },
        ],
      });
    });

    it.each([
      [
        'adding an item',
        [...started.agenda, { id: 'a3', text: 'New', done: false }],
      ],
      ['removing an item', [started.agenda[0]]],
      ['moving an item', [started.agenda[1], started.agenda[0]]],
      [
        'rewording an item',
        [{ id: 'a1', text: 'Revote', done: false }, started.agenda[1]],
      ],
    ])('refuses %s', async (_label, agenda) => {
      await expect(service.update('evt-1', 'ch-1', { agenda })).rejects.toEqual(
        locked,
      );
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });

    it('opens again when the same write moves the meeting later', async () => {
      await service.update('evt-1', 'ch-1', {
        start_time: '2099-02-01T18:00:00.000Z',
        end_time: '2099-02-01T19:00:00.000Z',
        agenda: [started.agenda[1]],
      });
      expect(mockEventRepo.update).toHaveBeenCalled();
    });

    describe('New business stays open (#6478)', () => {
      const withNewBusiness: Event = {
        ...started,
        agenda: [
          ...started.agenda,
          {
            id: 'n1',
            text: 'Formal date',
            done: false,
            section: 'new_business',
          },
        ],
      };
      beforeEach(() => {
        mockEventRepo.findById.mockResolvedValue(withNewBusiness);
      });

      it('takes an item added, reworded, nested or removed there', async () => {
        const agenda = [
          started.agenda[0],
          started.agenda[1],
          {
            id: 'n1',
            text: 'Formal date and venue',
            done: false,
            section: 'new_business' as const,
          },
          {
            id: 'n2',
            text: 'Venue deposit',
            done: false,
            section: 'new_business' as const,
            indented: true,
          },
        ];
        await service.update('evt-1', 'ch-1', {
          agenda,
          agenda_outline: true,
        });
        expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
          agenda,
        });
        mockEventRepo.update.mockClear();
        await service.update('evt-1', 'ch-1', {
          agenda: started.agenda,
          agenda_outline: true,
        });
        expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
          agenda: started.agenda,
        });
      });

      it('takes an item tabled, or un-tabled, anywhere', async () => {
        const agenda = [
          { ...started.agenda[0], tabled: true },
          started.agenda[1],
          withNewBusiness.agenda[2],
        ];
        await service.update('evt-1', 'ch-1', {
          agenda,
          agenda_outline: true,
        });
        expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
          agenda,
        });
      });

      it.each([
        [
          'an item added to the agenda itself',
          [
            ...started.agenda,
            { id: 'a3', text: 'Sneaked in', done: false },
            withNewBusiness.agenda[2],
          ],
        ],
        [
          'an agenda item moved into New business',
          [
            started.agenda[0],
            { ...started.agenda[1], section: 'new_business' as const },
            withNewBusiness.agenda[2],
          ],
        ],
        [
          'an agenda item indented',
          [
            started.agenda[0],
            { ...started.agenda[1], indented: true },
            withNewBusiness.agenda[2],
          ],
        ],
      ])('still refuses %s', async (_label, agenda) => {
        await expect(
          service.update('evt-1', 'ch-1', { agenda, agenda_outline: true }),
        ).rejects.toEqual(locked);
        expect(mockEventRepo.update).not.toHaveBeenCalled();
      });

      it("keeps the outline an older phone build's check-off leaves out", async () => {
        await service.update('evt-1', 'ch-1', {
          agenda: [
            { id: 'a1', text: 'Vote', done: true },
            started.agenda[1],
            { id: 'n1', text: 'Formal date', done: true },
          ],
        });
        expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
          agenda: [
            { id: 'a1', text: 'Vote', done: true },
            started.agenda[1],
            {
              id: 'n1',
              text: 'Formal date',
              done: true,
              section: 'new_business',
            },
          ],
        });
      });
    });

    it("keeps a New business item an older phone build's stale copy leaves out", async () => {
      mockEventRepo.findById.mockResolvedValue({
        ...started,
        agenda: [
          ...started.agenda,
          { id: 'n1', text: 'Formal', done: false, section: 'new_business' },
        ],
      });
      await service.update('evt-1', 'ch-1', {
        agenda: [{ ...started.agenda[0], done: true }, started.agenda[1]],
      });
      expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
        agenda: [
          { ...started.agenda[0], done: true },
          started.agenda[1],
          { id: 'n1', text: 'Formal', done: false, section: 'new_business' },
        ],
      });
    });

    it('refuses a suggestion added to its agenda', async () => {
      await expect(
        service.appendAgendaItem('evt-1', 'ch-1', {
          id: 'a3',
          text: 'Tabled matter',
          done: false,
        }),
      ).rejects.toEqual(locked);
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });
  });

  it('adds a suggestion ahead of New business (#6478)', async () => {
    mockEventRepo.findById.mockResolvedValue({
      ...upcoming,
      agenda: [
        { id: 'a1', text: 'Vote', done: false },
        { id: 'n1', text: 'Formal', done: false, section: 'new_business' },
      ],
    });
    const saved = await service.appendAgendaItem('evt-1', 'ch-1', {
      id: 'a2',
      text: 'Tabled matter',
      done: false,
    });
    expect(saved.map((item) => item.id)).toEqual(['a1', 'a2', 'n1']);
  });

  /**
   * Suggested's Add and Add to next meeting's agenda (and its Undo) change
   * the agenda on the server (#6483): written only at the revision read, and
   * re-applied on the agenda as it then stands when an editor's save landed
   * in between, so neither drops the other.
   */
  describe("the API's own agenda changes (#6483)", () => {
    const first = {
      ...upcoming,
      agenda_revision: 2,
      agenda: [{ id: 'a1', text: 'Vote', done: false }],
    };
    // An editor's save landed after the read: a1 checked, n1 added.
    const second = {
      ...upcoming,
      agenda_revision: 3,
      agenda: [
        { id: 'a1', text: 'Vote', done: true },
        {
          id: 'n1',
          text: 'Formal',
          done: false,
          section: 'new_business' as const,
        },
      ],
    };

    it('adds at the revision it read', async () => {
      mockEventRepo.findById.mockResolvedValue(first);
      await service.appendAgendaItem('evt-1', 'ch-1', {
        id: 'a2',
        text: 'Dues',
        done: false,
      });
      expect(mockEventRepo.updateAtAgendaRevision).toHaveBeenCalledWith(
        'evt-1',
        'ch-1',
        { agenda: [...first.agenda, { id: 'a2', text: 'Dues', done: false }] },
        2,
      );
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });

    it("re-applies an Add on an editor's save that landed in between", async () => {
      mockEventRepo.findById
        .mockResolvedValueOnce(first)
        .mockResolvedValueOnce(second);
      mockEventRepo.updateAtAgendaRevision.mockResolvedValueOnce(null);
      const saved = await service.appendAgendaItem('evt-1', 'ch-1', {
        id: 'a2',
        text: 'Dues',
        done: false,
      });
      expect(saved).toEqual([
        { id: 'a1', text: 'Vote', done: true },
        { id: 'a2', text: 'Dues', done: false },
        { id: 'n1', text: 'Formal', done: false, section: 'new_business' },
      ]);
      expect(mockEventRepo.updateAtAgendaRevision).toHaveBeenLastCalledWith(
        'evt-1',
        'ch-1',
        { agenda: saved },
        3,
      );
    });

    it('re-applies an Undo the same way', async () => {
      const withA2 = (event: typeof first) => ({
        ...event,
        agenda: [...event.agenda, { id: 'a2', text: 'Dues', done: false }],
      });
      mockEventRepo.findById
        .mockResolvedValueOnce(withA2(first))
        .mockResolvedValueOnce(withA2(second));
      mockEventRepo.updateAtAgendaRevision.mockResolvedValueOnce(null);
      const saved = await service.removeAgendaItem('evt-1', 'ch-1', 'a2');
      expect(saved).toEqual(second.agenda);
    });

    it('gives up with a 409 when the agenda keeps moving', async () => {
      mockEventRepo.findById.mockResolvedValue(first);
      mockEventRepo.updateAtAgendaRevision.mockResolvedValue(null);
      await expect(
        service.removeAgendaItem('evt-1', 'ch-1', 'a1'),
      ).rejects.toMatchObject({ response: { code: 'event.agenda_stale' } });
      expect(mockEventRepo.updateAtAgendaRevision).toHaveBeenCalledTimes(3);
    });
  });

  describe('who added each item (#7283)', () => {
    it("stamps a new event's agenda with its creator", async () => {
      await service.create({
        ...createBase,
        created_by: 'u-creator',
        agenda: [{ id: 'a1', text: 'Budget', done: false }],
      });
      expect(mockEventRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          agenda: [
            { id: 'a1', text: 'Budget', done: false, added_by: 'u-creator' },
          ],
        }),
      );
    });

    it('stamps an item a save adds with the saver, and keeps the stamps it holds', async () => {
      mockEventRepo.findById.mockResolvedValue({
        ...upcoming,
        agenda: [{ id: 'a1', text: 'Budget', done: false, added_by: 'u-tess' }],
      });
      await service.update(
        'evt-1',
        'ch-1',
        {
          agenda: [
            { id: 'a1', text: 'Budget', done: false, added_by: 'u-forged' },
            { id: 'a2', text: 'Formal', done: false },
          ],
        },
        'instance',
        'u-saver',
      );
      expect(mockEventRepo.update).toHaveBeenCalledWith(
        'evt-1',
        'ch-1',
        expect.objectContaining({
          agenda: [
            { id: 'a1', text: 'Budget', done: false, added_by: 'u-tess' },
            { id: 'a2', text: 'Formal', done: false, added_by: 'u-saver' },
          ],
        }),
      );
    });
  });

  describe('update', () => {
    it('writes an instance edit with the rest of the patch', async () => {
      await service.update('evt-1', 'ch-1', {
        name: 'Renamed',
        agenda: [{ id: 'a1', text: ' Vote ', done: true }],
      });
      expect(mockEventRepo.update).toHaveBeenCalledTimes(1);
      expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
        name: 'Renamed',
        agenda: [{ id: 'a1', text: 'Vote', done: true }],
      });
    });

    it("clears a meeting's attachments with an empty list", async () => {
      await service.update('evt-1', 'ch-1', { attachments: [] });
      expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
        attachments: [],
      });
    });

    it("refuses a newly added document that isn't the chapter's", async () => {
      mockDocumentRepo.findByIds.mockResolvedValue([]);
      await expect(
        service.update('evt-1', 'ch-1', {
          attachments: [
            {
              id: 'x1',
              kind: 'document',
              document_id: DOC_ID,
              title: 'Bylaws',
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockDocumentRepo.findByIds).toHaveBeenCalledWith([DOC_ID], 'ch-1');
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });

    it('keeps a document the meeting already held, even once it is deleted', async () => {
      const held = {
        id: 'x1',
        kind: 'document' as const,
        document_id: DOC_ID,
        title: 'Bylaws',
      };
      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        attachments: [held],
      });
      // The file is gone from Chapter Files.
      mockDocumentRepo.findByIds.mockResolvedValue([]);
      await service.update('evt-1', 'ch-1', {
        attachments: [
          held,
          { id: 'x2', kind: 'link', url: 'https://a.example.com', title: 'A' },
        ],
      });
      expect(mockDocumentRepo.findByIds).not.toHaveBeenCalled();
      expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
        attachments: [
          // The name an older save stored gives way to the kind's word.
          { ...held, title: 'Document' },
          { id: 'x2', kind: 'link', url: 'https://a.example.com', title: 'A' },
        ],
      });
    });

    it('keeps a link the meeting already held that no phone can open (#5883)', async () => {
      const held = {
        id: 'x1',
        kind: 'link' as const,
        url: 'https://test',
        title: 'Old',
      };
      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        attachments: [held],
      });
      await service.update('evt-1', 'ch-1', {
        attachments: [
          held,
          { id: 'x2', kind: 'link', url: 'https://a.example.com', title: 'A' },
        ],
      });
      expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
        attachments: [
          held,
          { id: 'x2', kind: 'link', url: 'https://a.example.com', title: 'A' },
        ],
      });
    });

    it('refuses a new link that no phone can open beside a held one (#5883)', async () => {
      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        attachments: [
          { id: 'x1', kind: 'link', url: 'https://test', title: 'Old' },
        ],
      });
      await expect(
        service.update('evt-1', 'ch-1', {
          attachments: [
            {
              id: 'x2',
              kind: 'link',
              url: 'http://localhost:3000',
              title: 'New',
            },
          ],
        }),
      ).rejects.toThrow(FRAPP_LINK_NOT_PUBLIC_MESSAGE);
      expect(mockEventRepo.update).not.toHaveBeenCalled();
    });

    it('keeps the minutes, event and message links an older phone build could not see', async () => {
      const minutes = {
        id: 'x3',
        kind: 'minutes' as const,
        meeting_id: 'm1',
        title: 'Minutes',
      };
      const link = {
        id: 'x2',
        kind: 'link' as const,
        url: 'https://a.example.com',
        title: 'A',
      };
      mockEventRepo.findById.mockResolvedValue({
        ...baseEvent,
        attachments: [minutes, link],
      });
      // An older build sends only what it reads, and no flag.
      await service.update('evt-1', 'ch-1', { attachments: [link] });
      expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
        attachments: [link, minutes],
      });
      mockEventRepo.update.mockClear();
      // This build's list replaces it.
      await service.update('evt-1', 'ch-1', {
        attachments: [link],
        attachments_all_kinds: true,
      });
      expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
        attachments: [link],
      });
    });

    /**
     * Two officers saving the same agenda at once (#6483): a save names the
     * revision its list was edited from, and one made from a stale copy is
     * refused rather than dropping what the other saved.
     */
    describe('a save that names its agenda revision (#6483)', () => {
      const stored = { ...upcoming, agenda_revision: 4 };
      const mine = [
        { id: 'a', text: 'Budget', done: false },
        {
          id: 'n1',
          text: 'Formal',
          done: false,
          section: 'new_business' as const,
        },
      ];

      beforeEach(() => {
        mockEventRepo.findById.mockResolvedValue(stored);
        mockEventRepo.updateAtAgendaRevision.mockImplementation(
          async (id, _chapterId, data) => ({
            ...stored,
            ...data,
            agenda_revision: 5,
            id,
          }),
        );
      });

      it('writes only at the revision it names, and returns the new one', async () => {
        const result = await service.update('evt-1', 'ch-1', {
          agenda: mine,
          agenda_outline: true,
          agenda_revision: 4,
          notes: 'Bring the budget',
        });
        expect(mockEventRepo.updateAtAgendaRevision).toHaveBeenCalledWith(
          'evt-1',
          'ch-1',
          expect.objectContaining({ agenda: mine, notes: 'Bring the budget' }),
          4,
        );
        // The revision is the request's, never a column it writes.
        const written = mockEventRepo.updateAtAgendaRevision.mock.calls[0][2];
        expect(written).not.toHaveProperty('agenda_revision');
        expect(mockEventRepo.update).not.toHaveBeenCalled();
        expect(result.agenda_revision).toBe(5);
      });

      it('refuses a save from an older revision and writes nothing', async () => {
        await expect(
          service.update('evt-1', 'ch-1', {
            agenda: mine,
            agenda_outline: true,
            agenda_revision: 3,
            notes: 'Bring the budget',
          }),
        ).rejects.toMatchObject({
          status: 409,
          response: { code: 'event.agenda_stale' },
        });
        expect(mockEventRepo.updateAtAgendaRevision).not.toHaveBeenCalled();
        expect(mockEventRepo.update).not.toHaveBeenCalled();
      });

      it('refuses a save another one beat to the row after it was read', async () => {
        // Both read revision 4; the other save landed first.
        mockEventRepo.updateAtAgendaRevision.mockResolvedValue(null);
        await expect(
          service.update('evt-1', 'ch-1', {
            agenda: mine,
            agenda_outline: true,
            agenda_revision: 4,
          }),
        ).rejects.toMatchObject({
          status: 409,
          response: { code: 'event.agenda_stale' },
        });
      });

      it("judges a stale save before the started meeting's lock", async () => {
        // A stale copy of a started meeting reads as removing another
        // officer's item; it is stale, which the editor can re-apply.
        mockEventRepo.findById.mockResolvedValue({
          ...stored,
          start_time: '2020-01-01T18:00:00.000Z',
          end_time: '2020-01-01T19:00:00.000Z',
          agenda: [
            { id: 'a', text: 'Budget', done: false },
            { id: 'b', text: 'Rush', done: false },
          ],
        });
        await expect(
          service.update('evt-1', 'ch-1', {
            agenda: [{ id: 'a', text: 'Budget', done: true }],
            agenda_outline: true,
            agenda_revision: 3,
          }),
        ).rejects.toMatchObject({ response: { code: 'event.agenda_stale' } });
      });

      it('writes a save without one as before (shipped phone builds)', async () => {
        await service.update('evt-1', 'ch-1', {
          agenda: mine,
          agenda_outline: true,
        });
        expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
          agenda: mine,
        });
        expect(mockEventRepo.updateAtAgendaRevision).not.toHaveBeenCalled();
      });

      it('holds no save to it that leaves the agenda alone', async () => {
        await service.update('evt-1', 'ch-1', {
          notes: 'Bring the budget',
          agenda_revision: 1,
        });
        expect(mockEventRepo.update).toHaveBeenCalledWith('evt-1', 'ch-1', {
          notes: 'Bring the budget',
        });
        expect(mockEventRepo.updateAtAgendaRevision).not.toHaveBeenCalled();
      });

      it('answers a 404, not a stale agenda, for an event deleted mid-save', async () => {
        mockEventRepo.findById
          .mockResolvedValueOnce(stored)
          .mockResolvedValueOnce(null);
        mockEventRepo.updateAtAgendaRevision.mockResolvedValue(null);
        await expect(
          service.update('evt-1', 'ch-1', {
            agenda: mine,
            agenda_outline: true,
            agenda_revision: 4,
          }),
        ).rejects.toMatchObject({ status: 404 });
      });

      it("writes a series save's agenda at its revision", async () => {
        mockEventRepo.findById.mockResolvedValue({
          ...stored,
          id: 'child-1',
          parent_event_id: 'head-1',
        });
        await service.update(
          'child-1',
          'ch-1',
          { agenda: mine, agenda_outline: true, agenda_revision: 4 },
          'series',
        );
        expect(mockEventRepo.updateAtAgendaRevision).toHaveBeenCalledWith(
          'child-1',
          'ch-1',
          { agenda: mine },
          4,
        );
        expect(mockEventRepo.update).not.toHaveBeenCalled();
      });

      it("holds a series save's agenda write to it too", async () => {
        mockEventRepo.findById.mockResolvedValue({
          ...stored,
          id: 'child-1',
          parent_event_id: 'head-1',
        });
        await expect(
          service.update(
            'child-1',
            'ch-1',
            { agenda: mine, agenda_outline: true, agenda_revision: 3 },
            'series',
          ),
        ).rejects.toMatchObject({ response: { code: 'event.agenda_stale' } });
        expect(mockEventRepo.update).not.toHaveBeenCalled();
        expect(mockEventRepo.updateMany).not.toHaveBeenCalled();
      });
    });

    describe("with scope 'series'", () => {
      const head: Event = {
        ...baseEvent,
        id: 'head-1',
        recurrence_rule: 'WEEKLY',
        start_time: '2099-01-01T18:00:00.000Z',
        end_time: '2099-01-01T19:00:00.000Z',
      };
      const child: Event = {
        ...head,
        id: 'child-1',
        recurrence_rule: null,
        parent_event_id: 'head-1',
        start_time: '2099-01-08T18:00:00.000Z',
        end_time: '2099-01-08T19:00:00.000Z',
      };

      beforeEach(() => {
        mockEventRepo.findById.mockImplementation(
          async (id) => [head, child].find((row) => row.id === id) ?? null,
        );
        mockEventRepo.findChildren.mockResolvedValue([child]);
        // The write returns the whole row, as the real update does.
        mockEventRepo.update.mockImplementation(
          async (id, _chapterId, data) => ({
            ...([head, child].find((row) => row.id === id) ?? baseEvent),
            ...data,
            id,
          }),
        );
      });

      it('writes an agenda-only edit to the addressed meeting alone', async () => {
        const result = await service.update(
          'child-1',
          'ch-1',
          { agenda: [{ id: 'a1', text: 'Elections', done: false }] },
          'series',
        );
        expect(mockEventRepo.update).toHaveBeenCalledTimes(1);
        expect(mockEventRepo.update).toHaveBeenCalledWith('child-1', 'ch-1', {
          agenda: [{ id: 'a1', text: 'Elections', done: false }],
        });
        expect(mockEventRepo.updateMany).not.toHaveBeenCalled();
        expect(result.agenda).toEqual([
          { id: 'a1', text: 'Elections', done: false },
        ]);
      });

      it('puts the agenda back when the series edit is refused', async () => {
        const stored = [{ id: 'old', text: 'Old item', done: false }];
        mockEventRepo.findById.mockImplementation(
          async (id) =>
            [head, { ...child, agenda: stored }].find((row) => row.id === id) ??
            null,
        );
        await expect(
          service.update(
            'child-1',
            'ch-1',
            {
              agenda: [{ id: 'a1', text: 'New item', done: false }],
              // Times from a generated occurrence can't move the series.
              start_time: '2099-01-08T19:00:00.000Z',
              end_time: '2099-01-08T20:00:00.000Z',
            },
            'series',
          ),
        ).rejects.toThrow(BadRequestException);
        expect(mockEventRepo.update.mock.calls).toEqual([
          [
            'child-1',
            'ch-1',
            { agenda: [{ id: 'a1', text: 'New item', done: false }] },
          ],
        ]);
        // Put back only while it is still the agenda written (#6483): a
        // save landing in between stands.
        expect(mockEventRepo.updateAtAgendaRevision.mock.calls).toEqual([
          ['child-1', 'ch-1', { agenda: stored }, 0],
        ]);
      });

      it('still refuses a series edit from an occurrence that carries nothing', async () => {
        await expect(
          service.update('child-1', 'ch-1', {}, 'series'),
        ).rejects.toThrow(BadRequestException);
        expect(mockEventRepo.update).not.toHaveBeenCalled();
      });

      it('sends the rest of the edit across the series without them', async () => {
        await service.update(
          'head-1',
          'ch-1',
          {
            name: 'Renamed',
            attachments: [
              {
                id: 'x1',
                kind: 'link',
                url: 'https://a.example.com',
                title: 'A',
              },
            ],
          },
          'series',
        );
        // The attachment lands on the head alone, first.
        expect(mockEventRepo.update).toHaveBeenNthCalledWith(
          1,
          'head-1',
          'ch-1',
          {
            attachments: [
              {
                id: 'x1',
                kind: 'link',
                url: 'https://a.example.com',
                title: 'A',
              },
            ],
          },
        );
        // Nothing the series path writes carries it.
        const writes = [
          ...mockEventRepo.update.mock.calls.slice(1).map(([, , data]) => data),
          ...mockEventRepo.updateMany.mock.calls.map(([, , data]) => data),
        ];
        expect(writes.length).toBeGreaterThan(0);
        for (const data of writes) {
          expect(data).not.toHaveProperty('attachments');
          expect(data).not.toHaveProperty('agenda');
        }
        // The rename itself still went out.
        expect(writes).toContainEqual(
          expect.objectContaining({ name: 'Renamed' }),
        );
      });
    });
  });
});
