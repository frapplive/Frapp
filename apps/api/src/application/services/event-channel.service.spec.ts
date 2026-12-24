import type { EventAgendaItem } from '@repo/validation';
import type { Event } from '#domain/entities/event.entity';
import {
  BASE_ROLE,
  chapterInclusions,
  inclusionRole,
} from '#test/helpers/inclusions.fixture';
import { EventChannelService } from './event-channel.service';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

const CHAPTER = 'chapter-1';
const ME = 'user-me';
const OTHER = 'user-other';
const EVENT = 'event-1';
const CHANNEL = 'channel-1';
const ROLE = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-12-11T05:00:00Z');

function meeting(over: Partial<Event> = {}): Event {
  return {
    id: EVENT,
    chapter_id: CHAPTER,
    name: 'Committee meeting',
    start_time: '2026-12-12T23:30:00Z',
    end_time: '2026-12-13T00:30:00Z',
    required_role_ids: [ROLE],
    optional_role_ids: [],
    excluded_role_ids: [],
    required_user_ids: [],
    optional_user_ids: [],
    excluded_user_ids: [],
    others_invited: false,
    agenda: [],
    agenda_revision: 0,
    shows_in_channel_id: null,
    ...over,
  } as Event;
}

function build(event: Event = meeting(), canEdit = false) {
  let agenda = [...(event.agenda ?? [])];
  const events = {
    findById: jest.fn(async () => ({ ...event, agenda })),
    findByChapter: jest.fn(async () => [event]),
    appendAgendaItem: jest.fn(
      async (_id: string, _chapter: string, item: EventAgendaItem) => {
        agenda = [...agenda, item];
        return agenda;
      },
    ),
    removeAgendaItem: jest.fn(
      async (_id: string, _chapter: string, itemId: string) => {
        agenda = agenda.filter((entry) => entry.id !== itemId);
        return agenda;
      },
    ),
  };
  const chat = {
    getChannel: jest.fn(async (id: string) => ({ id, type: 'ROLE_GATED' })),
    getChannels: jest.fn(async () => [
      {
        id: CHANNEL,
        type: 'ROLE_GATED',
        who_can_see: [`role:${ROLE}`],
        member_ids: null,
      },
    ]),
  };
  const rbac = {
    memberHasAnyPermission: jest.fn(async () => canEdit),
    findByChapter: jest.fn(async () => [{ id: ROLE, tier_id: null }]),
    inclusions: jest.fn(async () => chapterInclusions([inclusionRole(ROLE)])),
  };
  const links = {
    checked: jest.fn(async (_chapter: string, list: unknown[]) => list),
  };
  const channelAccess = {
    readableOrNotFound: jest.fn(async (id: string) => ({
      id,
      type: 'DM',
      member_ids: [ME, OTHER],
    })),
    channelReaders: jest.fn(async () => [
      { user_id: ME, permissions: new Set<string>(), role_ids: [ROLE] },
      {
        user_id: OTHER,
        permissions: new Set<string>(),
        role_ids: [BASE_ROLE.actives],
      },
    ]),
  };
  Object.assign(events, {
    inviteRights: jest.fn(async () => ({ optional: true, required: false })),
  });
  const service = new EventChannelService(
    events as never,
    chat as never,
    rbac as never,
    links as never,
    channelAccess as never,
  );
  return { service, events, chat, rbac, links, channelAccess };
}

describe('EventChannelService (#7689)', () => {
  describe('nextMeetings', () => {
    it("answers each channel's next meeting from the member's own reads", async () => {
      const { service, events, chat } = build();
      await expect(service.nextMeetings(CHAPTER, ME, NOW)).resolves.toEqual([
        { channel_id: CHANNEL, event: expect.objectContaining({ id: EVENT }) },
      ]);
      // The member's channels and the member's events: never the chapter's.
      expect(chat.getChannels).toHaveBeenCalledWith(CHAPTER, ME);
      expect(events.findByChapter).toHaveBeenCalledWith(
        CHAPTER,
        ME,
        expect.objectContaining({ endsAfter: NOW.toISOString() }),
      );
    });

    it('leaves out a channel whose meeting is over', async () => {
      const { service } = build(
        meeting({
          start_time: '2026-12-10T23:30:00Z',
          end_time: '2026-12-11T00:30:00Z',
        }),
      );
      await expect(service.nextMeetings(CHAPTER, ME, NOW)).resolves.toEqual([]);
    });
  });

  describe('reach (#8279)', () => {
    it('names the readers the event leaves out, never the caller, and what the caller may do', async () => {
      const { service, events, channelAccess } = build();
      await expect(service.reach(CHAPTER, ME, EVENT, CHANNEL)).resolves.toEqual(
        { members: 2, left_out: [OTHER], can_invite: true, can_require: false },
      );
      expect(events.findById).toHaveBeenCalledWith(EVENT, CHAPTER, ME);
      expect(channelAccess.readableOrNotFound).toHaveBeenCalledWith(
        CHANNEL,
        CHAPTER,
        ME,
      );
    });

    it('asks nothing of the invite rule when everyone here can see it', async () => {
      const { service, events } = build(meeting({ others_invited: true }));
      await expect(service.reach(CHAPTER, ME, EVENT, CHANNEL)).resolves.toEqual(
        { members: 2, left_out: [], can_invite: false, can_require: false },
      );
      expect(
        (events as unknown as { inviteRights: jest.Mock }).inviteRights,
      ).not.toHaveBeenCalled();
    });

    describe('who counts as left out (#8816)', () => {
      const readers = (rolesByUser: Record<string, string[]>) =>
        Object.entries({ [ME]: [ROLE], ...rolesByUser }).map(
          ([user_id, role_ids]) => ({
            user_id,
            role_ids,
            permissions: new Set<string>(),
          }),
        );
      const leftOut = async (
        event: Event,
        rolesByUser: Record<string, string[]>,
      ) => {
        const { service, channelAccess } = build(event);
        channelAccess.channelReaders.mockResolvedValue(readers(rolesByUser));
        return (await service.reach(CHAPTER, ME, EVENT, CHANNEL)).left_out;
      };
      /** An event for everyone the switches include. */
      const forEveryone = (over: Partial<Event> = {}) =>
        meeting({
          required_role_ids: [],
          others_invited: true,
          excluded_role_ids: [BASE_ROLE.alumni],
          ...over,
        });

      it('is not someone the Events switches leave out of every event', async () => {
        await expect(
          leftOut(forEveryone(), {
            alum: [BASE_ROLE.alumni],
            active: [BASE_ROLE.actives],
          }),
        ).resolves.toEqual([]);
      });

      it('is not someone with no base role', async () => {
        await expect(leftOut(meeting(), { nobody: [] })).resolves.toEqual([]);
      });

      it('is someone the event left out by choice, beside those the switches do', async () => {
        await expect(
          leftOut(
            forEveryone({
              excluded_role_ids: [BASE_ROLE.alumni, BASE_ROLE.newMember],
            }),
            {
              alum: [BASE_ROLE.alumni],
              nobody: [],
              pledge: [BASE_ROLE.newMember],
              active: [BASE_ROLE.actives],
            },
          ),
        ).resolves.toEqual(['pledge']);
      });

      it('is anyone the event leaves out by name, whatever the switches say', async () => {
        await expect(
          leftOut(forEveryone({ excluded_user_ids: ['alum'] }), {
            alum: [BASE_ROLE.alumni],
            other: [BASE_ROLE.alumni],
          }),
        ).resolves.toEqual(['alum']);
      });

      it('reads the switches once, and only when someone can’t see it', async () => {
        const open = build(meeting({ others_invited: true }));
        await open.service.reach(CHAPTER, ME, EVENT, CHANNEL);
        expect(open.rbac.inclusions).not.toHaveBeenCalled();

        const limited = build(forEveryone());
        limited.channelAccess.channelReaders.mockResolvedValue(
          readers(
            Object.fromEntries(
              Array.from({ length: 50 }, (_, i) => [
                `alum-${i}`,
                [BASE_ROLE.alumni],
              ]),
            ),
          ),
        );
        await limited.service.reach(CHAPTER, ME, EVENT, CHANNEL);
        expect(limited.rbac.inclusions).toHaveBeenCalledTimes(1);
      });
    });

    it('counts a reader who manages events as seeing it', async () => {
      const { service, channelAccess } = build();
      channelAccess.channelReaders.mockResolvedValue([
        { user_id: ME, permissions: new Set<string>(), role_ids: [ROLE] },
        {
          user_id: OTHER,
          permissions: new Set(['events:update']),
          role_ids: [],
        },
      ]);
      await expect(
        service.reach(CHAPTER, ME, EVENT, CHANNEL),
      ).resolves.toMatchObject({ left_out: [] });
    });

    it('is a 404 for a channel the caller can’t read', async () => {
      const { service, channelAccess } = build();
      channelAccess.readableOrNotFound.mockRejectedValue(
        new NotFoundError('Channel not found'),
      );
      await expect(
        service.reach(CHAPTER, ME, EVENT, CHANNEL),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('assertShowsIn', () => {
    it('passes no channel without a read', async () => {
      const { service, chat } = build();
      await service.assertShowsIn(CHAPTER, ME, null);
      await service.assertShowsIn(CHAPTER, ME, undefined);
      expect(chat.getChannel).not.toHaveBeenCalled();
    });

    it('refuses a member who cannot edit events, before any channel read', async () => {
      const { service, chat } = build();
      await expect(
        service.assertShowsIn(CHAPTER, ME, CHANNEL),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(chat.getChannel).not.toHaveBeenCalled();
    });

    it('refuses a direct conversation', async () => {
      const { service, chat } = build(meeting(), true);
      chat.getChannel.mockResolvedValue({ id: CHANNEL, type: 'DM' });
      await expect(
        service.assertShowsIn(CHAPTER, ME, CHANNEL),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it("refuses a channel the member can't read, as the channel read does", async () => {
      const { service, chat } = build(meeting(), true);
      chat.getChannel.mockRejectedValue(new NotFoundError());
      await expect(
        service.assertShowsIn(CHAPTER, ME, CHANNEL),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('addAgendaItem', () => {
    it('adds a member’s item, stamped with who added it', async () => {
      const { service, events, rbac } = build();
      const saved = await service.addAgendaItem(
        EVENT,
        CHAPTER,
        ME,
        { id: 'item-1', text: '  Order   the mics ' },
        NOW,
      );
      // Read as this member: an event they can't see is the read's 404.
      expect(events.findById).toHaveBeenCalledWith(EVENT, CHAPTER, ME);
      expect(saved.agenda).toEqual([
        { id: 'item-1', text: 'Order the mics', done: false, added_by: ME },
      ]);
      // Before the start nobody's permission is read.
      expect(rbac.memberHasAnyPermission).not.toHaveBeenCalled();
    });

    it("refuses an event the member can't read", async () => {
      const { service, events } = build();
      events.findById.mockRejectedValue(new NotFoundError());
      await expect(
        service.addAgendaItem(EVENT, CHAPTER, ME, { id: 'i', text: 'x' }, NOW),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect(events.appendAgendaItem).not.toHaveBeenCalled();
    });

    it('links the message, in the conversation it is really in', async () => {
      const { service, chat, links } = build();
      links.checked.mockResolvedValue([
        {
          id: 'm1',
          kind: 'message',
          channel_id: 'real-channel',
          message_id: 'm1',
        },
      ]);
      const saved = await service.addAgendaItem(
        EVENT,
        CHAPTER,
        ME,
        {
          id: 'item-1',
          text: 'Order the mics',
          from_message: { channel_id: 'claimed-channel', message_id: 'm1' },
        },
        NOW,
      );
      expect(chat.getChannel).toHaveBeenCalledWith('real-channel', CHAPTER, ME);
      expect(saved.agenda[0].from_message).toEqual({
        channel_id: 'real-channel',
        message_id: 'm1',
      });
    });

    it('adds nothing for a message in a direct conversation', async () => {
      const { service, chat, events } = build();
      chat.getChannel.mockResolvedValue({ id: 'dm', type: 'DM' });
      await expect(
        service.addAgendaItem(
          EVENT,
          CHAPTER,
          ME,
          {
            id: 'item-1',
            text: 'Order the mics',
            from_message: { channel_id: 'dm', message_id: 'm1' },
          },
          NOW,
        ),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(events.appendAgendaItem).not.toHaveBeenCalled();
    });

    it("adds nothing when the member can't read the message's conversation", async () => {
      const { service, chat, events } = build();
      chat.getChannel.mockRejectedValue(new NotAllowedError());
      await expect(
        service.addAgendaItem(
          EVENT,
          CHAPTER,
          ME,
          {
            id: 'item-1',
            text: 'x',
            from_message: { channel_id: CHANNEL, message_id: 'm1' },
          },
          NOW,
        ),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(events.appendAgendaItem).not.toHaveBeenCalled();
    });

    const running = {
      start_time: '2026-12-11T04:30:00Z',
      end_time: '2026-12-11T06:00:00Z',
    };

    it('is locked for a member once the meeting has started', async () => {
      const { service, events } = build(meeting(running), false);
      await expect(
        service.addAgendaItem(EVENT, CHAPTER, ME, { id: 'i', text: 'x' }, NOW),
      ).rejects.toMatchObject({
        body: { code: 'event.agenda_locked' },
      });
      expect(events.appendAgendaItem).not.toHaveBeenCalled();
    });

    it("puts an editor's item under New business once it has started", async () => {
      const { service } = build(meeting(running), true);
      const saved = await service.addAgendaItem(
        EVENT,
        CHAPTER,
        ME,
        { id: 'i', text: 'x' },
        NOW,
      );
      expect(saved.agenda[0].section).toBe('new_business');
    });

    it('takes nothing once the meeting is over', async () => {
      const { service } = build(
        meeting({
          start_time: '2026-12-10T23:30:00Z',
          end_time: '2026-12-11T00:30:00Z',
        }),
        true,
      );
      await expect(
        service.addAgendaItem(EVENT, CHAPTER, ME, { id: 'i', text: 'x' }, NOW),
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it('refuses an item with no words', async () => {
      const { service } = build();
      await expect(
        service.addAgendaItem(
          EVENT,
          CHAPTER,
          ME,
          { id: 'i', text: '   ' },
          NOW,
        ),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });
  });

  describe('removeAgendaItem', () => {
    const mine: EventAgendaItem = {
      id: 'mine',
      text: 'Mine',
      done: false,
      added_by: ME,
    };
    const theirs: EventAgendaItem = {
      id: 'theirs',
      text: 'Theirs',
      done: false,
      added_by: OTHER,
    };

    it('lets a member take off their own item', async () => {
      const { service } = build(meeting({ agenda: [mine, theirs] }));
      const saved = await service.removeAgendaItem(
        EVENT,
        CHAPTER,
        ME,
        'mine',
        NOW,
      );
      expect(saved.agenda).toEqual([theirs]);
    });

    it("refuses a member someone else's item", async () => {
      const { service, events } = build(meeting({ agenda: [mine, theirs] }));
      await expect(
        service.removeAgendaItem(EVENT, CHAPTER, ME, 'theirs', NOW),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(events.removeAgendaItem).not.toHaveBeenCalled();
    });

    it('lets whoever can edit the event take off any item', async () => {
      const { service } = build(meeting({ agenda: [mine, theirs] }), true);
      const saved = await service.removeAgendaItem(
        EVENT,
        CHAPTER,
        ME,
        'theirs',
        NOW,
      );
      expect(saved.agenda).toEqual([mine]);
    });

    it('changes nothing for an item already gone', async () => {
      const { service, events } = build(meeting({ agenda: [theirs] }));
      await service.removeAgendaItem(EVENT, CHAPTER, ME, 'gone', NOW);
      expect(events.removeAgendaItem).not.toHaveBeenCalled();
    });

    it("locks the agenda's own items at the start, even for an editor", async () => {
      const { service } = build(
        meeting({
          agenda: [mine],
          start_time: '2026-12-11T04:30:00Z',
          end_time: '2026-12-11T06:00:00Z',
        }),
        true,
      );
      await expect(
        service.removeAgendaItem(EVENT, CHAPTER, ME, 'mine', NOW),
      ).rejects.toMatchObject({ body: { code: 'event.agenda_locked' } });
    });
  });
});
