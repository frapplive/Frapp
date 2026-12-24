import type { EventAttendanceFields } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  actingCreatorOf,
  checkInAdmits,
  eventOrganizerRole,
  filterVisibleEvents,
  isEventVisibleTo,
  isEventVisibleWith,
  memberAttendance,
  visibleEventOrNotFound,
  visibleEventWithOrganizerRole,
  type EventViewerLookups,
} from './event-role-targeting';
import { NotFoundError } from '#domain/errors/domain-error';
import { BASE_ROLE } from '#test/helpers/inclusions.fixture';
import {
  EVENTS_OFF_ROLE,
  LEFT_OUT_OF_EVENTS,
  newEventAudience,
  OFFICE_ROLE,
  olderEventAudience,
} from '#test/helpers/event-audience.fixture';

const OPEN: EventAttendanceFields & { id: string } = {
  id: 'open',
  others_invited: true,
};
const OFFICERS_ONLY: EventAttendanceFields & { id: string } = {
  id: 'officers',
  others_invited: false,
  required_role_ids: ['role-officer'],
};
const NOT_NEW_MEMBERS: EventAttendanceFields & { id: string } = {
  id: 'not-new',
  others_invited: true,
  excluded_role_ids: ['role-new'],
};
const EVENTS = [OPEN, OFFICERS_ONLY, NOT_NEW_MEMBERS];

function lookups(opts: {
  manages?: boolean;
  member?: { role_ids: string[] } | null;
}): EventViewerLookups & {
  rbac: { memberHasAnyPermission: jest.Mock };
  memberRepo: { findByUserAndChapter: jest.Mock };
} {
  return {
    rbac: {
      memberHasAnyPermission: jest.fn().mockResolvedValue(!!opts.manages),
    },
    memberRepo: {
      findByUserAndChapter: jest
        .fn()
        .mockResolvedValue(opts.member === undefined ? null : opts.member),
    },
  };
}

describe('event read gate', () => {
  describe('isEventVisibleWith', () => {
    it('shows an event that invites everyone to anyone', () => {
      expect(
        isEventVisibleWith(OPEN, {
          permissions: new Set(),
          role_ids: [],
          user_id: null,
        }),
      ).toBe(true);
    });

    it.each(['*', SystemPermissions.EVENTS_UPDATE])(
      'shows a limited event to a holder of %s',
      (permission) => {
        expect(
          isEventVisibleWith(OFFICERS_ONLY, {
            permissions: new Set([permission]),
            role_ids: [],
            user_id: null,
          }),
        ).toBe(true);
      },
    );

    it('shows a limited event only to the members it invites', () => {
      const none = new Set<string>();
      expect(
        isEventVisibleWith(OFFICERS_ONLY, {
          permissions: none,
          role_ids: ['role-officer'],
          user_id: null,
        }),
      ).toBe(true);
      expect(
        isEventVisibleWith(OFFICERS_ONLY, {
          permissions: none,
          role_ids: [],
          user_id: null,
        }),
      ).toBe(false);
      expect(
        isEventVisibleWith(NOT_NEW_MEMBERS, {
          permissions: none,
          role_ids: ['role-new'],
          user_id: null,
        }),
      ).toBe(false);
    });
  });

  describe('isEventVisibleTo', () => {
    it('reads nothing for an event that invites everyone', async () => {
      const deps = lookups({});
      await expect(isEventVisibleTo(OPEN, 'c1', 'u1', deps)).resolves.toBe(
        true,
      );
      expect(deps.rbac.memberHasAnyPermission).not.toHaveBeenCalled();
      expect(deps.memberRepo.findByUserAndChapter).not.toHaveBeenCalled();
    });

    it('asks for events:update and skips the member read when held', async () => {
      const deps = lookups({ manages: true });
      await expect(
        isEventVisibleTo(OFFICERS_ONLY, 'c1', 'u1', deps),
      ).resolves.toBe(true);
      expect(deps.rbac.memberHasAnyPermission).toHaveBeenCalledWith(
        'c1',
        'u1',
        [SystemPermissions.EVENTS_UPDATE],
      );
      expect(deps.memberRepo.findByUserAndChapter).not.toHaveBeenCalled();
    });

    it('answers by the member roles otherwise', async () => {
      const officer = lookups({ member: { role_ids: ['role-officer'] } });
      await expect(
        isEventVisibleTo(OFFICERS_ONLY, 'c1', 'u1', officer),
      ).resolves.toBe(true);
      expect(officer.memberRepo.findByUserAndChapter).toHaveBeenCalledWith(
        'u1',
        'c1',
      );
      await expect(
        isEventVisibleTo(
          OFFICERS_ONLY,
          'c1',
          'u1',
          lookups({ member: { role_ids: [] } }),
        ),
      ).resolves.toBe(false);
    });

    it('shows a non-member no limited event, even one whose default invites', async () => {
      await expect(
        isEventVisibleTo(
          NOT_NEW_MEMBERS,
          'c1',
          'u1',
          lookups({ member: null }),
        ),
      ).resolves.toBe(false);
    });
  });

  describe('filterVisibleEvents', () => {
    it('reads nothing when no event limits its audience', async () => {
      const deps = lookups({});
      const events = [OPEN];
      await expect(filterVisibleEvents(events, 'c1', 'u1', deps)).resolves.toBe(
        events,
      );
      expect(deps.rbac.memberHasAnyPermission).not.toHaveBeenCalled();
      expect(deps.memberRepo.findByUserAndChapter).not.toHaveBeenCalled();
    });

    it('reads the permission and the member row once for the whole list', async () => {
      const deps = lookups({ member: { role_ids: ['role-new'] } });
      const visible = await filterVisibleEvents(EVENTS, 'c1', 'u1', deps);
      expect(visible.map((e) => e.id)).toEqual(['open']);
      expect(deps.rbac.memberHasAnyPermission).toHaveBeenCalledTimes(1);
      expect(deps.memberRepo.findByUserAndChapter).toHaveBeenCalledTimes(1);
    });

    it('keeps every event for a holder of events:update', async () => {
      const deps = lookups({ manages: true });
      const visible = await filterVisibleEvents(EVENTS, 'c1', 'u1', deps);
      expect(visible).toEqual(EVENTS);
      expect(deps.memberRepo.findByUserAndChapter).not.toHaveBeenCalled();
    });

    it('shows a caller with no member row only the events that invite everyone', async () => {
      const visible = await filterVisibleEvents(
        EVENTS,
        'c1',
        'u1',
        lookups({ member: null }),
      );
      expect(visible.map((e) => e.id)).toEqual(['open']);
    });

    // The list and the detail route answer one rule: for every member, the
    // batch keeps exactly the events the single-event form shows them.
    it.each([
      { manages: true, member: { role_ids: [] } },
      { member: { role_ids: ['role-officer'] } },
      { member: { role_ids: ['role-new'] } },
      { member: { role_ids: [] } },
      { member: null },
    ])('agrees with isEventVisibleTo for %j', async (viewer) => {
      const batch = await filterVisibleEvents(
        EVENTS,
        'c1',
        'u1',
        lookups(viewer),
      );
      const single: string[] = [];
      for (const event of EVENTS) {
        if (await isEventVisibleTo(event, 'c1', 'u1', lookups(viewer))) {
          single.push(event.id);
        }
      }
      expect(batch.map((e) => e.id)).toEqual(single);
    });
  });

  describe('visibleEventOrNotFound', () => {
    it('returns an event the caller may see', async () => {
      await expect(
        visibleEventOrNotFound(OPEN, 'c1', 'u1', lookups({})),
      ).resolves.toBe(OPEN);
    });

    it('404s a missing event and a hidden one alike', async () => {
      for (const event of [null, OFFICERS_ONLY]) {
        await expect(
          visibleEventOrNotFound(
            event,
            'c1',
            'u1',
            lookups({ member: { role_ids: [] } }),
          ),
        ).rejects.toThrow(new NotFoundError('Event not found'));
      }
    });
  });
});

describe('people one by one (#6304)', () => {
  const NAMED: EventAttendanceFields & { id: string } = {
    id: 'named',
    others_invited: false,
    optional_role_ids: ['role-officer'],
    required_user_ids: ['user-guest'],
    excluded_user_ids: ['user-left-out'],
  };

  it('shows the event to a guest named outside the invited roles', async () => {
    await expect(
      isEventVisibleTo(
        NAMED,
        'ch-1',
        'user-guest',
        lookups({ member: { role_ids: ['role-member'] } }),
      ),
    ).resolves.toBe(true);
  });

  it('hides it from a member of an invited role who is left out', async () => {
    await expect(
      isEventVisibleTo(
        NAMED,
        'ch-1',
        'user-left-out',
        lookups({ member: { role_ids: ['role-officer'] } }),
      ),
    ).resolves.toBe(false);
    // The rest of the role still see it.
    await expect(
      isEventVisibleTo(
        NAMED,
        'ch-1',
        'user-other',
        lookups({ member: { role_ids: ['role-officer'] } }),
      ),
    ).resolves.toBe(true);
  });

  it('admits a named guest to check-in, alumnus or not, and nobody left out', () => {
    const timed = { ...NAMED, timing: 'timed' as const, calendar_only: false };
    expect(checkInAdmits(timed, ['role-alumni'], 'user-guest')).toBe(true);
    expect(checkInAdmits(timed, ['role-officer'], 'user-left-out')).toBe(false);
  });

  it('holds a named person to the event even when the default is what requires', () => {
    expect(
      memberAttendance(
        {
          is_mandatory: true,
          required_user_ids: ['user-alum'],
          ...olderEventAudience(),
        },
        ['role-alumni'],
        'user-alum',
      ),
    ).toBe('required');
    expect(
      memberAttendance(
        { is_mandatory: true, ...olderEventAudience() },
        ['role-alumni'],
        'user-alum',
      ),
    ).toBe('optional');
  });
});

// The one gate behind every read of an event (the calendar, a direct link,
// search, minutes), for whoever the Events switches leave out (#8816).
describe('who an event for everyone leaves out (#8816)', () => {
  const NEW = { id: 'new', is_mandatory: true, ...newEventAudience() };
  const OLDER = { id: 'older', is_mandatory: true, ...olderEventAudience() };
  const timing = { timing: 'timed' as const, calendar_only: false };

  describe.each(LEFT_OUT_OF_EVENTS)('%s', (_who, role_ids) => {
    const me = () => lookups({ member: { role_ids } });

    it('opens a new event for everyone to a 404, and lists only the older one', async () => {
      await expect(
        visibleEventOrNotFound(NEW, 'c1', 'me', me()),
      ).rejects.toThrow(new NotFoundError('Event not found'));
      await expect(
        filterVisibleEvents([NEW, OLDER], 'c1', 'me', me()),
      ).resolves.toEqual([OLDER]);
    });

    it("is asked nothing by it and can't check in", () => {
      expect(memberAttendance(NEW, role_ids, 'me')).toBe('not_invited');
      expect(checkInAdmits({ ...NEW, ...timing }, role_ids, 'me')).toBe(false);
    });

    it('is reached when named, on the same event', async () => {
      const named = { ...NEW, optional_user_ids: ['me'] };
      await expect(
        visibleEventOrNotFound(named, 'c1', 'me', me()),
      ).resolves.toBe(named);
      expect(checkInAdmits({ ...named, ...timing }, role_ids, 'me')).toBe(true);
    });
  });

  it('keeps showing every event to an officer who can edit events', async () => {
    await expect(
      filterVisibleEvents(
        [NEW, OLDER],
        'c1',
        'officer',
        lookups({ manages: true, member: { role_ids: [] } }),
      ),
    ).resolves.toEqual([NEW, OLDER]);
  });

  it('reaches holders of a role it names, though the role is switched off', async () => {
    const homecoming = {
      ...NEW,
      id: 'homecoming',
      excluded_role_ids: [EVENTS_OFF_ROLE],
      optional_role_ids: [BASE_ROLE.alumni],
    };
    await expect(
      visibleEventOrNotFound(
        homecoming,
        'c1',
        'me',
        lookups({ member: { role_ids: [BASE_ROLE.alumni] } }),
      ),
    ).resolves.toBe(homecoming);
    expect(memberAttendance(homecoming, [BASE_ROLE.alumni], 'me')).toBe(
      'optional',
    );
  });

  // Events already made keep who they were for.
  it('leaves an older event as it was for alumni: seen, optional, no check-in', () => {
    for (const held of [
      [BASE_ROLE.alumni],
      [BASE_ROLE.alumni, BASE_ROLE.actives],
    ]) {
      expect(memberAttendance(OLDER, held, 'me')).toBe('optional');
      expect(checkInAdmits({ ...OLDER, ...timing }, held, 'me')).toBe(false);
    }
  });

  it('leaves an older event as it was for everyone else, and in a chapter with no Alumni role', () => {
    const noAlumni = { ...OLDER, ...olderEventAudience(null) };
    for (const [event, held] of [
      [OLDER, []],
      [OLDER, [OFFICE_ROLE]],
      [noAlumni, []],
      [noAlumni, [EVENTS_OFF_ROLE]],
    ] as const) {
      expect(memberAttendance(event, held, 'me')).toBe('required');
      expect(checkInAdmits({ ...event, ...timing }, held, 'me')).toBe(true);
    }
  });
});

describe('who organizes an event (#6449)', () => {
  const MINE = { ...OPEN, created_by: 'creator' };
  const MINE_OFFICERS_ONLY = { ...OFFICERS_ONLY, created_by: 'creator' };

  describe('actingCreatorOf', () => {
    it('is the creator while they are a member who can see the event', async () => {
      await expect(
        actingCreatorOf(MINE, 'ch-1', lookups({ member: { role_ids: [] } })),
      ).resolves.toBe('creator');
    });

    it('is nobody once the creator has left, or when none was recorded', async () => {
      await expect(
        actingCreatorOf(MINE, 'ch-1', lookups({ member: null })),
      ).resolves.toBeNull();
      await expect(
        actingCreatorOf(
          { ...OPEN, created_by: null },
          'ch-1',
          lookups({ member: { role_ids: [] } }),
        ),
      ).resolves.toBeNull();
    });

    it('is nobody when the creator can no longer see their own role-limited event', async () => {
      await expect(
        actingCreatorOf(
          MINE_OFFICERS_ONLY,
          'ch-1',
          lookups({ member: { role_ids: ['role-member'] } }),
        ),
      ).resolves.toBeNull();
    });
  });

  describe('eventOrganizerRole', () => {
    it('calls an events:update holder an officer, whoever made the event', async () => {
      const l = lookups({ manages: true, member: { role_ids: [] } });
      await expect(
        eventOrganizerRole(MINE, 'ch-1', 'someone-else', l),
      ).resolves.toBe('officer');
      expect(l.rbac.memberHasAnyPermission).toHaveBeenCalledWith(
        'ch-1',
        'someone-else',
        [SystemPermissions.EVENTS_UPDATE],
      );
    });

    it('calls the creator a creator, and anyone else nothing', async () => {
      const l = lookups({ member: { role_ids: [] } });
      await expect(
        eventOrganizerRole(MINE, 'ch-1', 'creator', l),
      ).resolves.toBe('creator');
      await expect(
        eventOrganizerRole(MINE, 'ch-1', 'member', l),
      ).resolves.toBeNull();
    });

    it('is nothing for a creator who has left the chapter', async () => {
      await expect(
        eventOrganizerRole(MINE, 'ch-1', 'creator', lookups({ member: null })),
      ).resolves.toBeNull();
    });
  });

  describe('visibleEventWithOrganizerRole', () => {
    it('answers the event and the role from one read of the caller', async () => {
      const l = lookups({ member: { role_ids: ['role-officer'] } });
      await expect(
        visibleEventWithOrganizerRole(MINE_OFFICERS_ONLY, 'ch-1', 'creator', l),
      ).resolves.toEqual({ event: MINE_OFFICERS_ONLY, role: 'creator' });
      expect(l.rbac.memberHasAnyPermission).toHaveBeenCalledTimes(1);
      expect(l.memberRepo.findByUserAndChapter).toHaveBeenCalledTimes(1);
    });

    it('calls an events:update holder an officer on an event that leaves them out', async () => {
      await expect(
        visibleEventWithOrganizerRole(
          MINE_OFFICERS_ONLY,
          'ch-1',
          'someone-else',
          lookups({ manages: true }),
        ),
      ).resolves.toMatchObject({ role: 'officer' });
    });

    it('answers no role, not a 404, for a member who can see the event but neither made it nor manages events', async () => {
      await expect(
        visibleEventWithOrganizerRole(
          MINE,
          'ch-1',
          'member',
          lookups({ member: { role_ids: [] } }),
        ),
      ).resolves.toEqual({ event: MINE, role: null });
    });

    it("is the same 404 for a missing event and for one the caller can't see, its own creator included", async () => {
      await expect(
        visibleEventWithOrganizerRole(null, 'ch-1', 'creator', lookups({})),
      ).rejects.toThrow(NotFoundError);
      await expect(
        visibleEventWithOrganizerRole(
          MINE_OFFICERS_ONLY,
          'ch-1',
          'creator',
          lookups({ member: { role_ids: ['role-member'] } }),
        ),
      ).rejects.toThrow(NotFoundError);
    });

    it('answers no role for someone who is not a member of the chapter', async () => {
      await expect(
        visibleEventWithOrganizerRole(
          MINE,
          'ch-1',
          'creator',
          lookups({ member: null }),
        ),
      ).resolves.toEqual({ event: MINE, role: null });
    });
  });
});
