import { NotAllowedError } from '#domain/errors/domain-error';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  baseEvent,
  createEventServiceFixture,
  type EventServiceFixture,
} from '#test/helpers/event-service.fixture';
import { editChangesRequirements } from './event-edit-access';

/**
 * Paul, 2026-12-16 ("Yes, creators can edit theirs"): whoever made an event
 * edits and deletes it without `events:update` or `events:delete`, but
 * points and Required stay with `events:update` holders (#3709).
 */
describe('who may change an event', () => {
  let fixture: EventServiceFixture;
  const member = { user_id: 'creator-1', role_ids: ['role-member'] };
  // A member's own event is stored with no points and nobody required.
  const theirs = {
    ...baseEvent,
    created_by: 'creator-1',
    point_value: 0,
  };

  beforeEach(async () => {
    fixture = await createEventServiceFixture();
  });

  const holds = (...granted: string[]) =>
    fixture.mockRbacService.memberHasAnyPermission.mockImplementation(
      async (_chapterId: string, _userId: string, wanted: string[]) =>
        wanted.some((permission) => granted.includes(permission)),
    );

  const refusedWith = async (call: Promise<unknown>, code: string) => {
    const error: unknown = await call.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(NotAllowedError);
    expect((error as NotAllowedError).getResponse()).toEqual(
      expect.objectContaining({ code }),
    );
  };

  describe('assertMayUpdate', () => {
    it('lets an events:update holder edit any event without reading it', async () => {
      holds(SystemPermissions.EVENTS_UPDATE);
      await expect(
        fixture.service.assertMayUpdate('evt-1', 'ch-1', 'officer-1', {
          point_value: 25,
          is_mandatory: true,
        }),
      ).resolves.toBeUndefined();
      expect(fixture.mockEventRepo.findById).not.toHaveBeenCalled();
    });

    it("lets the creator move their own event's day (Charlie's wrong date)", async () => {
      fixture.mockEventRepo.findById.mockResolvedValue(theirs);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await expect(
        fixture.service.assertMayUpdate('evt-1', 'ch-1', 'creator-1', {
          start_time: '2026-02-27T18:00:00.000Z',
          end_time: '2026-02-27T19:00:00.000Z',
          name: 'Study night',
        }),
      ).resolves.toBeUndefined();
    });

    it('refuses the creator points or Required', async () => {
      fixture.mockEventRepo.findById.mockResolvedValue(theirs);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await refusedWith(
        fixture.service.assertMayUpdate('evt-1', 'ch-1', 'creator-1', {
          point_value: 10,
        }),
        'event.requirements_officers_only',
      );
      await refusedWith(
        fixture.service.assertMayUpdate('evt-1', 'ch-1', 'creator-1', {
          is_mandatory: true,
        }),
        'event.requirements_officers_only',
      );
    });

    it('refuses an event someone else made, as edit_not_yours', async () => {
      fixture.mockEventRepo.findById.mockResolvedValue({
        ...theirs,
        created_by: 'someone-else',
      });
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await refusedWith(
        fixture.service.assertMayUpdate('evt-1', 'ch-1', 'creator-1', {
          name: 'Mine now',
        }),
        'event.edit_not_yours',
      );
    });

    it('answers an event that is not there the same way', async () => {
      fixture.mockEventRepo.findById.mockResolvedValue(null);
      await refusedWith(
        fixture.service.assertMayUpdate('evt-1', 'ch-1', 'creator-1', {
          name: 'x',
        }),
        'event.edit_not_yours',
      );
    });

    it('refuses a creator who has left the chapter', async () => {
      fixture.mockEventRepo.findById.mockResolvedValue(theirs);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);
      await refusedWith(
        fixture.service.assertMayUpdate('evt-1', 'ch-1', 'creator-1', {
          name: 'x',
        }),
        'event.edit_not_yours',
      );
    });

    it('refuses a creator their own event no longer invites', async () => {
      // An officer narrowed it to a role the creator doesn't hold.
      fixture.mockEventRepo.findById.mockResolvedValue({
        ...theirs,
        others_invited: false,
        optional_role_ids: ['role-exec'],
      });
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await refusedWith(
        fixture.service.assertMayUpdate('evt-1', 'ch-1', 'creator-1', {
          name: 'x',
        }),
        'event.edit_not_yours',
      );
    });
  });

  describe('assertMayDelete', () => {
    it('lets an events:delete holder delete any id without reading it', async () => {
      holds(SystemPermissions.EVENTS_DELETE);
      await expect(
        fixture.service.assertMayDelete('evt-1', 'ch-1', 'officer-1'),
      ).resolves.toBeUndefined();
      expect(fixture.mockEventRepo.findById).not.toHaveBeenCalled();
    });

    it('lets the creator delete their own event', async () => {
      fixture.mockEventRepo.findById.mockResolvedValue(theirs);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await expect(
        fixture.service.assertMayDelete('evt-1', 'ch-1', 'creator-1'),
      ).resolves.toBeUndefined();
    });

    it('lets a creator who edits events but may not delete them delete their own', async () => {
      holds(SystemPermissions.EVENTS_UPDATE);
      fixture.mockEventRepo.findById.mockResolvedValue(theirs);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await expect(
        fixture.service.assertMayDelete('evt-1', 'ch-1', 'creator-1'),
      ).resolves.toBeUndefined();
    });

    it('refuses anyone else, and an id that is not there', async () => {
      fixture.mockEventRepo.findById.mockResolvedValue({
        ...theirs,
        created_by: 'someone-else',
      });
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await refusedWith(
        fixture.service.assertMayDelete('evt-1', 'ch-1', 'creator-1'),
        'event.delete_not_yours',
      );
      fixture.mockEventRepo.findById.mockResolvedValue(null);
      await refusedWith(
        fixture.service.assertMayDelete('evt-1', 'ch-1', 'creator-1'),
        'event.delete_not_yours',
      );
    });
  });
});

describe('editChangesRequirements', () => {
  const stored = {
    ...baseEvent,
    point_value: 0,
    is_mandatory: false,
    required_role_ids: null,
    required_user_ids: [],
  };

  it('passes an edit that leaves points and Required alone', () => {
    expect(
      editChangesRequirements(
        { name: 'Study night', location: 'Library' },
        stored,
      ),
    ).toBe(false);
  });

  it('passes the attendance rule resent unchanged beside a changed list', () => {
    expect(
      editChangesRequirements(
        {
          is_mandatory: false,
          others_invited: false,
          required_role_ids: [],
          optional_role_ids: ['role-a'],
          required_user_ids: [],
        },
        stored,
      ),
    ).toBe(false);
  });

  it('catches new points, a required role, a required person or everyone required', () => {
    expect(editChangesRequirements({ point_value: 5 }, stored)).toBe(true);
    expect(editChangesRequirements({ is_mandatory: true }, stored)).toBe(true);
    expect(
      editChangesRequirements({ required_role_ids: ['role-a'] }, stored),
    ).toBe(true);
    expect(
      editChangesRequirements({ required_user_ids: ['user-a'] }, stored),
    ).toBe(true);
  });

  it('catches taking away what an officer set, too', () => {
    const officers = {
      ...stored,
      point_value: 10,
      required_role_ids: ['role-a'],
    };
    expect(editChangesRequirements({ point_value: 0 }, officers)).toBe(true);
    expect(editChangesRequirements({ required_role_ids: [] }, officers)).toBe(
      true,
    );
    expect(editChangesRequirements({ calendar_only: true }, officers)).toBe(
      true,
    );
    // The officer's rule resent as it stands still saves.
    expect(
      editChangesRequirements(
        { required_role_ids: ['role-a'], point_value: 10 },
        officers,
      ),
    ).toBe(false);
  });

  it('reads a tier pick as it was saved, not as the roles it expands to', () => {
    const tiered = {
      ...stored,
      required_role_ids: ['role-a', 'role-b'],
      attendance_picks: {
        required: ['tier:exec'],
        optional: [],
        not_invited: [],
      },
    };
    expect(
      editChangesRequirements({ required_role_ids: ['tier:exec'] }, tiered),
    ).toBe(false);
  });

  it('lets a member put their own no-points event on the calendar only', () => {
    expect(editChangesRequirements({ calendar_only: true }, stored)).toBe(
      false,
    );
  });
});
