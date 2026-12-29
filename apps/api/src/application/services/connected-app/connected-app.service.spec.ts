import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { chapterFixture, memberFixture } from '#test/helpers/entity-fixtures';
import type { LiveConnection } from './ai-connection.service';
import { item } from './app-answer';
import type { AppTool, AppToolContext } from './app-tool';
import { ConnectedAppService } from './connected-app.service';

const live: LiveConnection = {
  connection: {
    id: 'connection-1',
    chapter_id: 'chapter-1',
    user_id: 'user-1',
    client_id: 'client-1',
    app: 'claude',
    created_at: '2026-12-29T00:00:00.000Z',
    last_used_at: null,
  },
  chapter: chapterFixture({ id: 'chapter-1' }),
  member: memberFixture({ user_id: 'user-1' }),
};

function setUp() {
  const run = jest.fn(async (_args: unknown, _context: AppToolContext) => ({
    title: 'This week',
    detail: null,
    groups: [{ heading: null, items: [item('event', 'Cabinet')] }],
    more: 0,
    note: null,
    open: { label: 'Open in Frapp', url: '/events' },
  }));
  const tool = (name: string, permission: string, module: string | null) =>
    ({
      name,
      title: name,
      description: name,
      permission,
      module,
      input: z.object({
        on: z
          .string()
          .regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Use YYYY-MM-DD.')
          .default(''),
      }),
      run,
    }) as unknown as AppTool;
  const tools = [
    tool('your_week', 'members:view', null),
    tool('tasks', 'members:view', 'tasks'),
    tool('event', 'members:view', 'events'),
    tool('calendar', 'members:view', 'events'),
    tool('meeting_minutes', 'members:view', 'meetings'),
    tool('search_minutes', 'members:view', 'meetings'),
    tool('role_holders', 'members:view', null),
  ];
  const rbac = {
    getEffectivePermissions: jest.fn(async () => [
      'members:view',
      'ai:connect',
    ]),
  };
  const analytics = { track: jest.fn(async () => undefined) };
  const connections = { markUsed: jest.fn(async () => undefined) };
  const service = new ConnectedAppService(
    tools[0] as never,
    tools[1] as never,
    tools[2] as never,
    tools[3] as never,
    tools[4] as never,
    tools[5] as never,
    tools[6] as never,
    rbac as never,
    analytics as never,
    { findByUser: async () => null } as never,
    connections as never,
    new ConfigService({ APP_URL: 'https://app.example' }),
  );
  const ask = async (args: unknown, on = live) =>
    (await service.serve(on)).ask(tools[2], args);
  return { service, ask, run, rbac, analytics, connections };
}

describe('ConnectedAppService', () => {
  const log = jest.spyOn(Logger.prototype, 'log').mockReturnValue(undefined);
  beforeEach(() => log.mockClear());
  afterAll(() => log.mockRestore());

  it("lists what this member's roles and the chapter's modules allow", async () => {
    const { service, rbac } = setUp();
    const listed = async (over = {}) =>
      (await service.serve({ ...live, ...over })).tools.map(({ name }) => name);
    expect(await listed()).toEqual([
      'your_week',
      'tasks',
      'event',
      'calendar',
      'meeting_minutes',
      'search_minutes',
      'role_holders',
    ]);
    expect(rbac.getEffectivePermissions).toHaveBeenCalledWith(
      'chapter-1',
      'user-1',
    );
    expect(
      await listed({
        chapter: chapterFixture({
          id: 'chapter-1',
          enabled_modules: { events: false },
        }),
      }),
    ).toEqual([
      'your_week',
      'tasks',
      'meeting_minutes',
      'search_minutes',
      'role_holders',
    ]);
  });

  it('answers as the member in the chapter the connection is for', async () => {
    const { ask, run } = setUp();
    const { answer, text } = await ask({});
    // Nothing else says which chapter: not the app, nor the one open in Frapp.
    expect(run).toHaveBeenCalledWith(
      { on: '' },
      expect.objectContaining({
        chapterId: 'chapter-1',
        userId: 'user-1',
        permissions: new Set(['members:view', 'ai:connect']),
      }),
    );
    expect(answer.open.url).toBe('https://app.example/events?space=chapter-1');
    expect(text).toContain('Cabinet');
  });

  it.each([
    ['answered', {}],
    ['failed', { on: 'Sunday' }],
  ])(
    'records a question as %s, never what was in it',
    async (outcome, args) => {
      const { ask, run, analytics, connections } = setUp();
      const asked = ask(args);
      if (outcome === 'answered') await asked;
      else {
        await expect(asked).rejects.toThrow('on: Use YYYY-MM-DD.');
        expect(run).not.toHaveBeenCalled();
      }
      expect(analytics.track).toHaveBeenCalledWith(
        'ai-app-tool-called',
        'user-1',
        {
          chapterId: 'chapter-1',
          app: 'api',
          properties: {
            client: 'claude',
            tool: 'event',
            outcome,
            latency_ms: expect.any(Number),
          },
        },
      );
      const line = String(log.mock.calls[0][0]);
      for (const part of ['event', 'user-1', 'chapter-1', 'connection-1']) {
        expect(line).toContain(part);
      }
      expect(line).not.toContain('Sunday');
      expect(connections.markUsed).toHaveBeenCalled();
    },
  );

  it("says why, and reads nothing, while the member's roles can't use it", async () => {
    const { service, ask, run, rbac, analytics } = setUp();
    rbac.getEffectivePermissions.mockResolvedValue(['members:view']);
    expect((await service.serve(live)).tools).not.toHaveLength(0);
    await expect(ask({})).rejects.toThrow("can't use connected AI apps");
    expect(run).not.toHaveBeenCalled();
    expect(analytics.track).toHaveBeenCalledWith(
      'ai-app-tool-called',
      'user-1',
      expect.objectContaining({
        properties: expect.objectContaining({ outcome: 'switched_off' }),
      }),
    );
    rbac.getEffectivePermissions.mockResolvedValue(['*']);
    await ask({});
    expect(run).toHaveBeenCalled();
  });

  it('records one that broke, and writes the last use once a minute', async () => {
    const { ask, run, analytics, connections } = setUp();
    run.mockRejectedValue(new Error('down'));
    const justUsed = {
      ...live,
      connection: {
        ...live.connection,
        last_used_at: new Date().toISOString(),
      },
    };
    await expect(ask({}, justUsed)).rejects.toThrow('down');
    expect(analytics.track).toHaveBeenCalledWith(
      'ai-app-tool-called',
      'user-1',
      expect.objectContaining({
        properties: expect.objectContaining({ outcome: 'failed' }),
      }),
    );
    expect(connections.markUsed).not.toHaveBeenCalled();
  });
});
