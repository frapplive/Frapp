import { NotAllowedError } from '#domain/errors/domain-error';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  baseEvent,
  createEventServiceFixture,
  type EventServiceFixture,
} from '#test/helpers/event-service.fixture';
import { creatorEditRefusal } from './event-edit-access';
import type { UpdateEventInput } from './event-input';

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

  /**
   * #8758: a mark at a study event is an hour someone earned, so the member
   * who made it can't move those hours to another week, or erase them.
   */
  describe('an event whose attendance gave study hours', () => {
    const edit = (patch: UpdateEventInput) =>
      fixture.service.assertMayUpdate('evt-1', 'ch-1', 'creator-1', patch);

    beforeEach(() => {
      fixture.mockEventRepo.findById.mockResolvedValue(theirs);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      fixture.mockAttendanceRepo.anyStudyMinutes.mockResolvedValue(true);
    });

    it.each<[string, UpdateEventInput]>([
      ['its start', { start_time: '2026-02-19T18:00:00.000Z' }],
      ['its type', { event_type_id: 'type-social' }],
      ['whether it has a time', { timing: 'all_day' }],
      ['On the calendar only', { calendar_only: true }],
    ])('keeps its creator from changing %s', async (_what, patch) => {
      await refusedWith(edit(patch), 'event.study_hours_locked');
      expect(fixture.mockAttendanceRepo.anyStudyMinutes).toHaveBeenCalledWith([
        'evt-1',
      ]);
    });

    it('leaves them the rest, and a form that sends its start back unchanged', async () => {
      await expect(
        edit({
          name: 'Study night',
          location: 'Library',
          start_time: theirs.start_time,
          event_type_id: theirs.event_type_id,
        }),
      ).resolves.toBeUndefined();
    });

    it('keeps its creator from deleting it', async () => {
      await refusedWith(
        fixture.service.assertMayDelete('evt-1', 'ch-1', 'creator-1'),
        'event.delete_study_hours_locked',
      );
    });

    it('leaves both to a creator who manages study hours', async () => {
      holds(SystemPermissions.STUDY_HOURS_MANAGE);
      await expect(
        edit({ start_time: '2026-02-19T18:00:00.000Z' }),
      ).resolves.toBeUndefined();
      await expect(
        fixture.service.assertMayDelete('evt-1', 'ch-1', 'creator-1'),
      ).resolves.toBeUndefined();
    });

    it('leaves both to its creator while nobody has hours from it', async () => {
      fixture.mockAttendanceRepo.anyStudyMinutes.mockResolvedValue(false);
      await expect(
        edit({ start_time: '2026-02-19T18:00:00.000Z' }),
      ).resolves.toBeUndefined();
      await expect(
        fixture.service.assertMayDelete('evt-1', 'ch-1', 'creator-1'),
      ).resolves.toBeUndefined();
    });
  });

  describe('a series edit', () => {
    const upcoming = '2027-03-01T18:00:00.000Z';
    const head = {
      ...theirs,
      id: 'head-1',
      recurrence_rule: 'FREQ=WEEKLY',
      start_time: upcoming,
    };
    const child = {
      ...theirs,
      id: 'child-1',
      parent_event_id: 'head-1',
      start_time: upcoming,
    };

    it("checks every meeting it writes, so an officer's Required on one holds", async () => {
      fixture.mockEventRepo.findById.mockImplementation(async (id: string) =>
        id === 'head-1' ? head : child,
      );
      fixture.mockEventRepo.findChildren.mockResolvedValue([
        child,
        { ...child, id: 'child-2', required_user_ids: ['user-a'] },
      ]);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await refusedWith(
        fixture.service.assertMayUpdate(
          'child-1',
          'ch-1',
          'creator-1',
          { required_user_ids: [] },
          'series',
        ),
        'event.requirements_officers_only',
      );
      // The same edit to only this meeting is the creator's.
      await expect(
        fixture.service.assertMayUpdate(
          'child-1',
          'ch-1',
          'creator-1',
          { required_user_ids: [] },
          'instance',
        ),
      ).resolves.toBeUndefined();
    });

    it("refuses moving the series' times while a meeting carries an officer's settings", async () => {
      fixture.mockEventRepo.findById.mockResolvedValue(head);
      fixture.mockEventRepo.findChildren.mockResolvedValue([
        { ...child, point_value: 10 },
      ]);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await refusedWith(
        fixture.service.assertMayUpdate(
          'head-1',
          'ch-1',
          'creator-1',
          { start_time: '2026-03-01T18:00:00.000Z' },
          'series',
        ),
        'event.officer_settings_locked',
      );
      await expect(
        fixture.service.assertMayUpdate(
          'head-1',
          'ch-1',
          'creator-1',
          { name: 'Renamed' },
          'series',
        ),
      ).resolves.toBeUndefined();
    });

    it("leaves out a meeting that has begun, which a series edit doesn't write", async () => {
      fixture.mockEventRepo.findById.mockResolvedValue(head);
      fixture.mockEventRepo.findChildren.mockResolvedValue([
        // Last month's meeting, which an officer made required.
        {
          ...theirs,
          id: 'past-1',
          parent_event_id: 'head-1',
          is_mandatory: true,
        },
        child,
      ]);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await expect(
        fixture.service.assertMayUpdate(
          'head-1',
          'ch-1',
          'creator-1',
          { start_time: '2027-03-01T19:00:00.000Z' },
          'series',
        ),
      ).resolves.toBeUndefined();
    });

    it('lets the creator move their own series with no officer settings', async () => {
      fixture.mockEventRepo.findById.mockResolvedValue(head);
      fixture.mockEventRepo.findChildren.mockResolvedValue([child]);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await expect(
        fixture.service.assertMayUpdate(
          'head-1',
          'ch-1',
          'creator-1',
          { recurrence_rule: 'FREQ=WEEKLY;INTERVAL=2' },
          'series',
        ),
      ).resolves.toBeUndefined();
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

    it('refuses the creator an event an officer gave points or Required', async () => {
      fixture.mockEventRepo.findById.mockResolvedValue({
        ...theirs,
        is_mandatory: true,
      });
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await refusedWith(
        fixture.service.assertMayDelete('evt-1', 'ch-1', 'creator-1'),
        'event.delete_officers_only',
      );
    });

    it("refuses deleting a series when any of its meetings carries an officer's settings", async () => {
      const upcoming = '2027-03-01T18:00:00.000Z';
      const head = {
        ...theirs,
        id: 'head-1',
        recurrence_rule: 'FREQ=WEEKLY',
        start_time: upcoming,
      };
      fixture.mockEventRepo.findById.mockResolvedValue(head);
      fixture.mockEventRepo.findChildren.mockResolvedValue([
        {
          ...theirs,
          id: 'child-1',
          parent_event_id: 'head-1',
          point_value: 5,
          start_time: upcoming,
        },
      ]);
      fixture.mockMemberRepo.findByUserAndChapter.mockResolvedValue(member);
      await refusedWith(
        fixture.service.assertMayDelete(
          'head-1',
          'ch-1',
          'creator-1',
          'series',
        ),
        'event.delete_officers_only',
      );
      // Their own untouched head on its own still goes.
      await expect(
        fixture.service.assertMayDelete(
          'head-1',
          'ch-1',
          'creator-1',
          'instance',
        ),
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

describe('creatorEditRefusal', () => {
  const stored = {
    ...baseEvent,
    point_value: 0,
    is_mandatory: false,
    required_role_ids: null,
    required_user_ids: [],
  };
  // An officer gave the creator's event points and required a role.
  const officers = {
    ...stored,
    point_value: 10,
    others_invited: true,
    required_role_ids: ['role-a'],
    optional_role_ids: ['role-b'],
    optional_user_ids: ['user-b'],
  };

  it('passes an edit that leaves points and Required alone', () => {
    expect(
      creatorEditRefusal({ name: 'Study night', location: 'Library' }, stored),
    ).toBeNull();
  });

  it('passes the attendance rule resent unchanged beside a changed list', () => {
    expect(
      creatorEditRefusal(
        {
          is_mandatory: false,
          others_invited: false,
          required_role_ids: [],
          optional_role_ids: ['role-a'],
          required_user_ids: [],
        },
        stored,
      ),
    ).toBeNull();
  });

  it('catches new points, a required role, a required person or everyone required', () => {
    expect(creatorEditRefusal({ point_value: 5 }, stored)).toBe('requirements');
    expect(creatorEditRefusal({ is_mandatory: true }, stored)).toBe(
      'requirements',
    );
    expect(creatorEditRefusal({ required_role_ids: ['role-a'] }, stored)).toBe(
      'requirements',
    );
    expect(creatorEditRefusal({ required_user_ids: ['user-a'] }, stored)).toBe(
      'requirements',
    );
  });

  it('catches taking away what an officer set, too', () => {
    expect(creatorEditRefusal({ point_value: 0 }, officers)).toBe(
      'requirements',
    );
    expect(creatorEditRefusal({ required_role_ids: [] }, officers)).toBe(
      'requirements',
    );
    expect(creatorEditRefusal({ calendar_only: true }, officers)).toBe(
      'requirements',
    );
    // The officer's rule resent as it stands still saves.
    expect(
      creatorEditRefusal(
        {
          required_role_ids: ['role-a'],
          optional_role_ids: ['role-b'],
          others_invited: true,
          point_value: 10,
        },
        officers,
      ),
    ).toBeNull();
  });

  it("keeps who an officer's event reaches as the officer left it", () => {
    // Moving a required person to Optional or Not invited takes them off
    // the required list's effect, so each list is the officer's.
    expect(creatorEditRefusal({ optional_role_ids: [] }, officers)).toBe(
      'officerSet',
    );
    expect(
      creatorEditRefusal({ excluded_role_ids: ['role-c'] }, officers),
    ).toBe('officerSet');
    expect(creatorEditRefusal({ optional_user_ids: [] }, officers)).toBe(
      'officerSet',
    );
    expect(
      creatorEditRefusal({ excluded_user_ids: ['user-c'] }, officers),
    ).toBe('officerSet');
    expect(creatorEditRefusal({ others_invited: false }, officers)).toBe(
      'officerSet',
    );
    // Name, place and an instance's time are still the creator's.
    expect(
      creatorEditRefusal(
        { name: 'Moved', start_time: '2026-03-01T18:00:00.000Z' },
        officers,
      ),
    ).toBeNull();
  });

  it('lets the creator change who is invited on an event with no officer settings', () => {
    expect(
      creatorEditRefusal(
        { others_invited: false, optional_role_ids: ['role-b'] },
        stored,
      ),
    ).toBeNull();
  });

  it('refuses clearing the channel an event shows in', () => {
    expect(
      creatorEditRefusal(
        { shows_in_channel_id: null },
        { ...stored, shows_in_channel_id: 'chan-1' },
      ),
    ).toBe('showsIn');
    expect(
      creatorEditRefusal(
        { shows_in_channel_id: 'chan-1' },
        { ...stored, shows_in_channel_id: 'chan-1' },
      ),
    ).toBeNull();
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
      creatorEditRefusal({ required_role_ids: ['tier:exec'] }, tiered),
    ).toBeNull();
  });

  it('lets a member put their own no-points event on the calendar only', () => {
    expect(creatorEditRefusal({ calendar_only: true }, stored)).toBeNull();
  });
});
