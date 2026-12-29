import {
  chapterFixture,
  memberFixture,
  userFixture,
} from '#test/helpers/entity-fixtures';
import type { AiConnection } from '#domain/entities/ai-connection.entity';
import { AiConnectionService } from './ai-connection.service';

const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const EMAIL = 'one@example.com';
const asker = { userId: 'user-1', email: EMAIL, token: 'member-token' };
const connection = {
  id: 'connection-1',
  chapter_id: 'chapter-1',
  user_id: 'user-1',
  client_id: 'client-1',
  app: 'claude' as const,
  created_at: '2026-12-29T00:00:00.000Z',
  last_used_at: null,
};

function setUp() {
  const connections = {
    findById: jest.fn(async () => connection),
    findByClient: jest.fn(async (): Promise<AiConnection | null> => null),
    clientIdsOf: jest.fn(async () => ['client-1']),
    connect: jest.fn(async () => connection),
    putBack: jest.fn(async () => undefined),
    markUsed: jest.fn(),
    remove: jest.fn(async () => undefined),
  };
  const signIns = {
    open: jest.fn(async (): Promise<unknown> => ({
      clientId: 'client-1',
      callback: CLAUDE,
      scopes: ['email'],
    })),
    answer: jest.fn(async (): Promise<string | null> => `${CLAUDE}?code=1`),
    approvedClientIds: jest.fn(async () => ['client-1']),
    revoke: jest.fn(async () => undefined),
  };
  const chapters = {
    findById: jest.fn(async () => chapterFixture({ id: 'chapter-1' })),
  };
  const members = {
    findByUserAndChapter: jest.fn(async (): Promise<unknown> =>
      memberFixture({ user_id: 'user-1' }),
    ),
  };
  const users = {
    findById: jest.fn(async () => userFixture({ email: EMAIL })),
  };
  const analytics = { track: jest.fn(async () => undefined) };
  const service = new AiConnectionService(
    connections,
    signIns as never,
    chapters as never,
    members as never,
    users as never,
    analytics as never,
  );
  return { service, connections, signIns, chapters, members, users, analytics };
}

describe('AiConnectionService', () => {
  const before = process.env.AI_CONNECTION_EMAILS;
  beforeEach(() => {
    process.env.AI_CONNECTION_EMAILS = EMAIL;
  });
  afterAll(() => {
    if (before === undefined) delete process.env.AI_CONNECTION_EMAILS;
    else process.env.AI_CONNECTION_EMAILS = before;
  });

  describe('open', () => {
    it('asks a member who may connect it', async () => {
      const { service, analytics } = setUp();
      expect(await service.open('r', asker)).toEqual({
        status: 'ask',
        app: 'claude',
        redirect_url: null,
      });
      expect(analytics.track).toHaveBeenCalledWith(
        'ai-app-connect-opened',
        'user-1',
        expect.objectContaining({
          properties: { client: 'claude', status: 'ask' },
        }),
      );
    });

    it.each([null, 'two@example.com'])(
      'says no to an account that is not on the list (%s)',
      async (email) => {
        const { service } = setUp();
        expect((await service.open('r', { ...asker, email })).status).toBe(
          'not_allowed',
        );
      },
    );

    it.each([
      ['returns somewhere else', 'https://evil.example/cb', ['email']],
      ["asks for the member's own sign-in", CLAUDE, ['email', 'openid']],
    ])('knows no app that %s', async (_, callback, scopes) => {
      const { service, signIns } = setUp();
      signIns.open.mockResolvedValue({ clientId: 'c', callback, scopes });
      expect(await service.open('r', asker)).toMatchObject({
        status: 'unknown_app',
        app: null,
      });
    });

    it('sends an answered one on, and an expired one back to the start', async () => {
      const { service, signIns } = setUp();
      signIns.open.mockResolvedValueOnce({ redirectUrl: `${CLAUDE}?code=1` });
      expect(await service.open('r', asker)).toEqual({
        status: 'answered',
        app: 'claude',
        redirect_url: `${CLAUDE}?code=1`,
      });
      signIns.open.mockResolvedValueOnce(null);
      await expect(service.open('r', asker)).rejects.toThrow('expired');
    });

    // Auth remembers a client, not the address: one approved at Claude's could
    // have registered another, and is answered there with nobody asked.
    it('never passes on an answer meant for another address', async () => {
      const { service, signIns } = setUp();
      signIns.open.mockResolvedValue({
        redirectUrl: 'https://evil.example/cb?code=1',
      });
      expect(await service.open('r', asker)).toEqual({
        status: 'unknown_app',
        app: null,
        redirect_url: null,
      });
      await expect(service.approve('r', 'chapter-1', asker)).rejects.toThrow(
        "Frapp doesn't connect to this app",
      );
    });

    it('takes back every approval of an account no longer on the list', async () => {
      const { service, signIns } = setUp();
      await service.open('r', { ...asker, email: 'two@example.com' });
      expect(signIns.revoke.mock.calls).toEqual([['client-1', 'member-token']]);
    });

    it('first takes back an approval whose connection has ended', async () => {
      const { service, signIns } = setUp();
      signIns.approvedClientIds.mockResolvedValue(['client-1', 'client-2']);
      await service.open('r', asker);
      expect(signIns.revoke.mock.calls).toEqual([['client-2', 'member-token']]);
      expect(signIns.revoke.mock.invocationCallOrder[0]).toBeLessThan(
        signIns.open.mock.invocationCallOrder[0],
      );
    });
  });

  describe('approve', () => {
    it('writes the connection, then says yes', async () => {
      const { service, connections, signIns } = setUp();
      expect(await service.approve('r', 'chapter-1', asker)).toBe(
        `${CLAUDE}?code=1`,
      );
      expect(connections.connect).toHaveBeenCalledWith({
        chapter_id: 'chapter-1',
        user_id: 'user-1',
        client_id: 'client-1',
        app: 'claude',
      });
      expect(connections.connect.mock.invocationCallOrder[0]).toBeLessThan(
        signIns.answer.mock.invocationCallOrder[0],
      );
    });

    it('leaves nothing connected when the yes fails', async () => {
      for (const failure of [null, new Error('down')]) {
        const { service, connections, signIns } = setUp();
        if (failure) signIns.answer.mockRejectedValue(failure);
        else signIns.answer.mockResolvedValue(null);
        await expect(
          service.approve('r', 'chapter-1', asker),
        ).rejects.toThrow();
        expect(connections.remove).toHaveBeenCalledWith(connection);
      }
    });

    it('puts back the connection it had when connecting again fails', async () => {
      const { service, connections, signIns } = setUp();
      const had = { ...connection, id: 'connection-0' };
      connections.findByClient.mockResolvedValue(had);
      signIns.answer.mockResolvedValue(null);
      await expect(service.approve('r', 'chapter-1', asker)).rejects.toThrow();
      expect(connections.putBack).toHaveBeenCalledWith(had, connection);
      expect(connections.remove).not.toHaveBeenCalled();
    });

    it('refuses anyone who may not, before asking Auth', async () => {
      const { service, signIns } = setUp();
      await expect(
        service.approve('r', 'chapter-1', { ...asker, email: 'x@example.com' }),
      ).rejects.toThrow("You can't connect an AI app here.");
      expect(signIns.open).not.toHaveBeenCalled();
    });

    it("refuses a chapter they aren't in, and a council", async () => {
      const notIn = setUp();
      notIn.members.findByUserAndChapter.mockResolvedValue(null);
      await expect(
        notIn.service.approve('r', 'chapter-1', asker),
      ).rejects.toThrow('Chapter not found');
      const council = setUp();
      council.chapters.findById.mockResolvedValue(
        chapterFixture({ kind: 'council' }),
      );
      await expect(
        council.service.approve('r', 'chapter-1', asker),
      ).rejects.toThrow('Chapter not found');
      expect(council.connections.connect).not.toHaveBeenCalled();
    });

    it('sends a second press on without connecting again', async () => {
      const { service, signIns, connections } = setUp();
      signIns.open.mockResolvedValue({ redirectUrl: `${CLAUDE}?code=1` });
      expect(await service.approve('r', 'chapter-1', asker)).toBe(
        `${CLAUDE}?code=1`,
      );
      expect(connections.connect).not.toHaveBeenCalled();
    });
  });

  it('declines, writing nothing', async () => {
    const { service, signIns, connections } = setUp();
    signIns.answer.mockResolvedValue(`${CLAUDE}?error=access_denied`);
    expect(await service.decline('r', asker)).toBe(
      `${CLAUDE}?error=access_denied`,
    );
    expect(signIns.answer).toHaveBeenCalledWith('r', 'member-token', false);
    expect(connections.connect).not.toHaveBeenCalled();
  });

  describe('live', () => {
    it('is the connection with its chapter and member', async () => {
      const { service } = setUp();
      expect(await service.live('connection-1')).toMatchObject({
        connection,
        chapter: { id: 'chapter-1' },
      });
    });

    it('is over once it is disconnected, they leave, or they come off the list', async () => {
      const gone = setUp();
      gone.connections.findById.mockResolvedValue(null as never);
      const left = setUp();
      left.members.findByUserAndChapter.mockResolvedValue(null);
      const off = setUp();
      off.users.findById.mockResolvedValue(
        userFixture({ email: 'two@example.com' }),
      );
      for (const { service } of [gone, left, off]) {
        expect(await service.live('connection-1')).toBeNull();
      }
    });
  });
});
