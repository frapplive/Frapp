import {
  SPRING_ID,
  SPRING_LINE,
  SPRING_TOKEN,
  buildEventNames,
  spring,
} from '#test/helpers/chat-event-names.fixture';
import { BASE_ROLE } from '#test/helpers/inclusions.fixture';
import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';

const CHAPTER = 'ch-1';
const WORDS = { name: 'Spring formal', line: SPRING_LINE };
const LONDON_WORDS = {
  name: 'Spring formal',
  line: '"Spring formal" — Saturday, March 6, 2027, 7–11 PM at The Lodge',
};

const viewer = (
  userId: string,
  roles: string[],
  permissions: string[] = [],
) => ({
  user_id: userId,
  role_ids: roles,
  permissions: new Set(permissions),
});

describe('ChatEventNamesService', () => {
  afterEach(() => jest.restoreAllMocks());

  describe('load, for many readers', () => {
    it('names the event to those who may see it, and to nobody else', async () => {
      const { eventNames } = buildEventNames({ events: [spring()] });
      const names = await eventNames.load(
        [{ content: SPRING_TOKEN }],
        CHAPTER,
        ['ana'],
      );

      expect(
        names.forViewer(viewer('ana', [BASE_ROLE.actives])).get(SPRING_ID),
      ).toEqual(WORDS);
      expect(names.forViewer(viewer('lee', [BASE_ROLE.alumni])).size).toBe(0);
      // Whoever manages events sees every one of them.
      expect(
        names
          .forViewer(viewer('kim', [BASE_ROLE.alumni], ['events:update']))
          .get(SPRING_ID),
      ).toEqual(WORDS);
    });

    it('reads the events once, however many messages and readers', async () => {
      const second = spring({
        id: '11111111-2222-4333-8444-555555555555',
        name: 'Chapter',
        excluded_role_ids: null,
      });
      const { eventNames, eventRepo, memberRepo, rbac } = buildEventNames({
        events: [spring(), second],
      });
      const names = await eventNames.load(
        [
          { content: `${SPRING_TOKEN} and ${SPRING_TOKEN}` },
          {
            content: '',
            forwarded_from: {
              content: `https://app.frapp.live/events?event=${second.id}`,
            },
          },
        ],
        CHAPTER,
        [],
      );
      const read = Array.from({ length: 200 }, (_, i) =>
        names.forViewer(
          viewer(`u${i}`, [i % 2 ? BASE_ROLE.alumni : BASE_ROLE.actives]),
        ),
      );

      expect(eventRepo.findByIds).toHaveBeenCalledTimes(1);
      expect(eventRepo.findByIds).toHaveBeenCalledWith(
        [SPRING_ID, second.id],
        CHAPTER,
      );
      expect(memberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      expect(rbac.memberHasAnyPermission).not.toHaveBeenCalled();
      expect(read[0].size).toBe(2);
      expect([...read[1].keys()]).toEqual([second.id]);
      // Readers who see the same events share one answer.
      expect(new Set(read).size).toBe(2);
    });

    it('says the time on each reader’s own clock, and names a guessed zone', async () => {
      const { eventNames, notifications } = buildEventNames({
        events: [spring()],
        zones: { ana: 'Europe/London' },
      });
      const names = await eventNames.load(
        [{ content: SPRING_TOKEN }],
        CHAPTER,
        ['ana', 'bea'],
      );
      const read = (id: string) =>
        names.forViewer(viewer(id, [BASE_ROLE.actives])).get(SPRING_ID);

      expect(read('ana')).toEqual(LONDON_WORDS);
      expect(read('bea')).toEqual(WORDS);
      expect(notifications.timeZonesFor).toHaveBeenCalledTimes(1);
    });

    it('still names the event when the zones can’t be read, and reports it', async () => {
      const report = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);
      const { eventNames, notifications } = buildEventNames({
        events: [spring()],
        zones: { ana: 'Europe/London' },
      });
      notifications.timeZonesFor.mockRejectedValue(new Error('down'));

      const names = await eventNames.load(
        [{ content: SPRING_TOKEN }],
        CHAPTER,
        ['ana'],
      );

      expect(
        names.forViewer(viewer('ana', [BASE_ROLE.actives])).get(SPRING_ID),
      ).toEqual(WORDS);
      expect(report).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'chat-event-names-zones' }),
      );
    });

    it('reads the event of a card, whose text holds no mention', async () => {
      const { eventNames, eventRepo } = buildEventNames({ events: [spring()] });
      await eventNames.load(
        [
          {
            content: 'Jane scheduled it',
            kind: 'event',
            payload: { event_id: SPRING_ID, name: 'Spring formal' },
          },
        ],
        CHAPTER,
        ['ana'],
      );
      expect(eventRepo.findByIds).toHaveBeenCalledWith([SPRING_ID], CHAPTER);
    });

    it('reads nothing when no event is mentioned', async () => {
      const { eventNames, eventRepo } = buildEventNames();
      const names = await eventNames.load(
        [
          { content: 'see you at 6' },
          { content: null },
          {
            content: `do https://app.frapp.live/activity?task=${SPRING_ID}`,
          },
        ],
        CHAPTER,
        [],
      );
      expect(eventRepo.findByIds).not.toHaveBeenCalled();
      expect(names.forViewer(viewer('ana', [])).size).toBe(0);
    });

    it('names nothing, and reports it, when the read fails', async () => {
      const report = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);
      const { eventNames, eventRepo } = buildEventNames({ events: [spring()] });
      eventRepo.findByIds.mockRejectedValue(new Error('down'));

      const names = await eventNames.load(
        [{ content: SPRING_TOKEN }],
        CHAPTER,
        ['ana'],
      );

      expect(names.forViewer(viewer('ana', [BASE_ROLE.actives])).size).toBe(0);
      expect(report).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'chat-event-names-read' }),
      );
    });
  });

  describe('forMember', () => {
    it('names the event to a member it invites, and not to one it leaves out', async () => {
      const invited = buildEventNames({
        events: [spring()],
        roles: [BASE_ROLE.actives],
      });
      const leftOut = buildEventNames({
        events: [spring()],
        roles: [BASE_ROLE.alumni],
      });
      const messages = [{ content: SPRING_TOKEN }];

      expect(
        (await invited.eventNames.forMember(messages, CHAPTER, 'ana')).get(
          SPRING_ID,
        ),
      ).toEqual(WORDS);
      expect(
        (await leftOut.eventNames.forMember(messages, CHAPTER, 'lee')).size,
      ).toBe(0);
    });

    it('says a mention’s and a card’s time on the member’s own clock', async () => {
      const { eventNames } = buildEventNames({
        events: [spring()],
        roles: [BASE_ROLE.actives],
        zones: { ana: 'Europe/London' },
      });
      const card = {
        content: 'Jane scheduled it',
        kind: 'event',
        payload: { event_id: SPRING_ID, name: 'Spring formal' },
      };
      for (const message of [{ content: SPRING_TOKEN }, card]) {
        const words = await eventNames.forMember([message], CHAPTER, 'ana');
        expect(words.get(SPRING_ID)).toEqual(LONDON_WORDS);
      }
    });

    it('names nothing to someone who has left the chapter', async () => {
      const { eventNames, memberRepo } = buildEventNames({
        events: [spring()],
      });
      memberRepo.findByUserAndChapter.mockResolvedValue(null);
      expect(
        (
          await eventNames.forMember(
            [{ content: SPRING_TOKEN }],
            CHAPTER,
            'ana',
          )
        ).size,
      ).toBe(0);
    });

    it('names nothing, and reports it, when the member can’t be read', async () => {
      const report = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);
      const { eventNames, rbac } = buildEventNames({ events: [spring()] });
      rbac.memberHasAnyPermission.mockRejectedValue(new Error('down'));

      expect(
        (
          await eventNames.forMember(
            [{ content: SPRING_TOKEN }],
            CHAPTER,
            'ana',
          )
        ).size,
      ).toBe(0);
      expect(report).toHaveBeenCalledTimes(1);
    });
  });
});
