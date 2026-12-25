import { MeetingNotesController } from './meeting-notes.controller';

const CHAPTER = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const MEETING = '33333333-3333-4333-8333-333333333333';
const AT = '2026-11-08T21:00:00.123456+00:00';

describe('MeetingNotesController', () => {
  it.each([[AT], [null], [undefined]])(
    'hands on the version a save was written on: %s (#8747)',
    async (expected_updated_at) => {
      const save = jest.fn().mockResolvedValue({});
      const controller = new MeetingNotesController({ save } as never);
      await controller.save(CHAPTER, USER, MEETING, {
        notes: 'Dues',
        expected_updated_at,
      });
      expect(save).toHaveBeenCalledWith(
        CHAPTER,
        MEETING,
        USER,
        'Dues',
        expected_updated_at,
      );
    },
  );
});
