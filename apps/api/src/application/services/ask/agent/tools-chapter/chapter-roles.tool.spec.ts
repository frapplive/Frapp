import { NO_BASE_ROLE_ENTRY } from '@repo/validation';
import { askerContext, linesOf } from '#test/helpers/agent-tool.fixture';
import type { AgentToolResult } from '../agent-tool';
import type {
  ActAudienceResolver,
  AudienceOptions,
} from '../../../act/act-audience';
import type { EventService } from '../../../event.service';
import type { EventTypeService } from '../../../event-type.service';
import type { MemberService } from '../../../member.service';
import { ChapterRolesAgentTool } from './chapter-roles.tool';

const role = (id: string, name: string, holders: number) => ({
  id,
  name,
  holders,
});

/** Graduates switched off for both, the floor for tasks only (#8816). */
const LEFT_OUT = {
  events: ['role-grads', NO_BASE_ROLE_ENTRY],
  tasks: ['role-floor', 'role-grads', NO_BASE_ROLE_ENTRY],
};

function build({ leftOut = LEFT_OUT, held = ['role-floor'] } = {}) {
  const options = jest.fn().mockResolvedValue({
    tiers: [
      {
        id: 'tier-cabinet',
        name: 'Cabinet',
        roles: [
          role('role-president', 'President', 1),
          role('role-treasurer', 'Treasurer', 0),
        ],
      },
      {
        id: 'tier-alumni',
        name: 'Alumni',
        roles: [role('role-grads', 'Graduates', 4)],
      },
    ],
    untiered: [role('role-floor', 'Third Floor', 3)],
    groups: [{ id: 'group-1', name: 'Fall 2025', members: 6 }],
    leftOut,
  });
  const events = {
    findByChapter: jest.fn().mockResolvedValue([
      {
        id: 'event-retreat',
        name: 'Officer retreat',
        start_time: '2026-09-19T17:00:00.000Z',
        end_time: '2026-09-19T20:00:00.000Z',
        is_mandatory: false,
        required_role_ids: ['role-president', 'role-treasurer'],
        optional_role_ids: null,
        excluded_role_ids: null,
        others_invited: false,
      },
      {
        id: 'event-meeting',
        name: 'Chapter meeting',
        start_time: '2026-11-08T23:00:00.000Z',
        end_time: '2026-11-09T00:00:00.000Z',
        is_mandatory: true,
        required_role_ids: null,
        optional_role_ids: null,
        excluded_role_ids: null,
        others_invited: null,
      },
    ]),
  };
  const types = {
    list: jest
      .fn()
      .mockResolvedValue([
        { name: 'FSL', point_value: 5, is_mandatory: false },
      ]),
  };
  const members = {
    findByUserAndChapter: jest.fn().mockResolvedValue({ role_ids: held }),
  };
  const tool = new ChapterRolesAgentTool(
    { options } as unknown as ActAudienceResolver,
    types as unknown as EventTypeService,
    events as unknown as EventService,
    members as unknown as MemberService,
  );
  return { tool, options, events, types, members };
}

describe('chapter_roles (#5853)', () => {
  it('lists the tiers with their roles and holders, the untiered roles and whom an event for everyone leaves out', async () => {
    const { tool, events, types, members } = build();
    const lines = linesOf(await tool.run(tool.input.parse({}), askerContext()));
    expect(lines).toEqual(
      expect.arrayContaining([
        '- Tier "Cabinet": President (1 member), Treasurer (0 members)',
        'Roles in no tier: Third Floor (3 members)',
      ]),
    );
    expect(lines).toContain(
      'An event for everyone leaves out "Graduates" and members with no base role, unless a role, tier or person that names them is invited.',
    );
    expect(members.findByUserAndChapter).not.toHaveBeenCalled();
    // Nothing about events or groups unless asked.
    expect(lines.join('\n')).not.toContain('Event types');
    expect(lines.join('\n')).not.toContain('Fall 2025');
    expect(events.findByChapter).not.toHaveBeenCalled();
    expect(types.list).not.toHaveBeenCalled();
  });

  it('adds the event types and who recent events invited, for an event card', async () => {
    const { tool, events } = build();
    const context = askerContext();
    const result: AgentToolResult = await tool.run(
      tool.input.parse({ for_card: 'event' }),
      context,
    );
    const [roster, recent] = result.sources;
    expect(roster.text).toContain(
      'Event types: "FSL" (5 points, optional for everyone)',
    );
    expect(roster.audience).toEqual({ type: 'chapter' });
    expect(recent.text).toContain(
      '- "Officer retreat" on Saturday, September 19, 2026: President and Treasurer required, nobody else invited',
    );
    // An event that invites everyone the same way says nothing new.
    expect(recent.text).not.toContain('"Chapter meeting" on');
    // Read as the asker, so an event they can't see is never listed, and a
    // post to a channel is checked as the events tool's is.
    expect(events.findByChapter).toHaveBeenCalledWith(
      context.chapterId,
      context.userId,
      expect.any(Object),
    );
    expect(recent.audience).toEqual({
      type: 'events',
      limited: ['event-retreat'],
    });
  });

  it('says it needed the permission to edit events only for an invite list that leaves the asker out', async () => {
    const needed = async (held: string[]) =>
      (
        await build({ held }).tool.run(
          { for_card: 'event' },
          askerContext({
            permissions: new Set(['members:view', 'events:update']),
          }),
        )
      ).sources.map(({ permission }) => permission);
    // The officer retreat, from somebody it did not invite, then a guest.
    expect(await needed(['role-floor'])).toEqual([undefined, 'events:update']);
    expect(await needed(['role-treasurer'])).toEqual([undefined, undefined]);
  });

  it('says nothing about a chapter whose roles are all in everything', async () => {
    const { tool } = build({ leftOut: { events: [], tasks: [] } });
    const text = linesOf(
      await tool.run(tool.input.parse({}), askerContext()),
    ).join('\n');
    expect(text).not.toContain('leaves out');
  });

  it('does not list an event for everyone as setting apart the roles every event leaves out (#8816)', async () => {
    const { tool, events } = build();
    const everyone = {
      id: 'event-dinner',
      name: 'Chapter dinner',
      start_time: '2026-11-10T23:00:00.000Z',
      end_time: '2026-11-11T00:00:00.000Z',
      is_mandatory: true,
      required_role_ids: null,
      optional_role_ids: null,
      excluded_role_ids: ['role-grads'],
      others_invited: true,
      no_base_role: 'not_invited',
      base_role_ids: ['role-actives'],
      unheld_role_ids: [],
    };
    events.findByChapter.mockResolvedValue([
      everyone,
      {
        ...everyone,
        id: 'event-officers',
        name: 'Officer dinner',
        excluded_role_ids: ['role-grads', 'role-floor'],
      },
      {
        ...everyone,
        id: 'event-reunion',
        name: 'Reunion',
        is_mandatory: false,
        optional_role_ids: ['role-grads'],
        excluded_role_ids: [],
      },
    ]);
    const result = await tool.run(
      tool.input.parse({ for_card: 'event' }),
      askerContext(),
    );
    const recent = result.sources[1];
    expect(recent.text).not.toContain('"Chapter dinner"');
    expect(recent.text).toContain('"Officer dinner"');
    // Invited beside everyone, so the next one can invite them too.
    expect(recent.text).toMatch(
      /"Reunion" on .*: Optional for everyone and Graduates/,
    );
  });

  it('leaves events out when the chapter has them off', async () => {
    const { tool, events, types } = build();
    const result = await tool.run(
      tool.input.parse({ for_card: 'event' }),
      askerContext({ enabledModules: { events: false } }),
    );
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].text).not.toContain('Event types');
    expect(events.findByChapter).not.toHaveBeenCalled();
    expect(types.list).not.toHaveBeenCalled();
  });

  it('adds the groups for a task card', async () => {
    const { tool, options } = build();
    const text = linesOf(
      await tool.run(tool.input.parse({ for_card: 'task' }), askerContext()),
    ).join('\n');
    expect(text).toContain('Classes and class years: Fall 2025 (6 members)');
    // The tasks switch, not the events one.
    expect(text).toContain(
      'A task for everyone leaves out "Third Floor", "Graduates" and members with no base role, unless it is for a role or person that names them.',
    );
    expect(options).toHaveBeenCalledWith('chapter-a', {
      groups: true,
      holders: true,
    });
  });
});
