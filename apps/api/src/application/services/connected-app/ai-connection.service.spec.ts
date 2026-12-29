import { Logger } from '@nestjs/common';
import { chapterFixture, memberFixture } from '#test/helpers/entity-fixtures';
import type { AiConnection } from '#domain/entities/ai-connection.entity';
import { AiConnectionService } from './ai-connection.service';

const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const CHATGPT = 'https://chatgpt.com/connector_platform_oauth_redirect';
const asker = { userId: 'user-1', token: 'member-token' };
const connection: AiConnection = {
  id: 'connection-1',
  chapter_id: 'chapter-1',
  user_id: 'user-1',
  client_id: 'client-1',
  app: 'claude',
  created_at: '2026-12-29T00:00:00.000Z',
  last_used_at: null,
};

function setUp() {
  const connections = {
    findById: jest.fn(async () => connection),
    findByClient: jest.fn(async (): Promise<AiConnection | null> => null),
    findByMember: jest.fn(async (): Promise<AiConnection[]> => [connection]),
    findLive: jest.fn(async (): Promise<AiConnection[]> => [connection]),
    connect: jest.fn(async () => connection),
    releaseRequest: jest.fn(async () => true),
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
    findByIds: jest.fn(async (ids: string[]) =>
      ids.map((id) =>
        chapterFixture({
          id,
          kind: id === 'council-1' ? 'council' : 'chapter',
        }),
      ),
    ),
  };
  const members = {
    findByUserAndChapter: jest.fn(async (): Promise<unknown> =>
      memberFixture({ user_id: 'user-1' }),
    ),
    findByUser: jest.fn(async () =>
      ['chapter-1', 'chapter-2', 'council-1'].map((chapter_id) =>
        memberFixture({ user_id: 'user-1', chapter_id }),
      ),
    ),
  };
  // On in the first chapter and the council, off in the second.
  const rbac = {
    memberHasAnyPermission: jest.fn(
      async (chapterId: string, _user: string, _any: string[]) =>
        chapterId !== 'chapter-2',
    ),
  };
  const legal = {
    status: jest.fn(async () => ({ required: false })),
    requireOrAccept: jest.fn(async () => undefined),
  };
  const analytics = { track: jest.fn(async () => undefined) };
  const service = new AiConnectionService(
    connections,
    signIns as never,
    chapters as never,
    members as never,
    rbac as never,
    legal as never,
    analytics as never,
  );
  return {
    service,
    connections,
    signIns,
    chapters,
    members,
    rbac,
    legal,
    analytics,
  };
}

describe('AiConnectionService', () => {
  describe('open', () => {
    it('asks a member who may connect it', async () => {
      const { service, analytics } = setUp();
      expect(await service.open('r', asker)).toEqual({
        status: 'ask',
        app: 'claude',
        redirect_url: null,
        chapter_ids: ['chapter-1'],
        terms_due: false,
      });
      expect(analytics.track).toHaveBeenCalledWith(
        'ai-app-connect-opened',
        'user-1',
        expect.objectContaining({
          properties: { client: 'claude', status: 'ask' },
        }),
      );
    });

    it('asks for ai:connect, and says no when no chapter gives it', async () => {
      const { service, rbac } = setUp();
      rbac.memberHasAnyPermission.mockResolvedValue(false);
      expect(await service.open('r', asker)).toMatchObject({
        status: 'not_allowed',
        chapter_ids: [],
      });
      expect(rbac.memberHasAnyPermission).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
        ['ai:connect'],
      );
    });

    it('says no to an app Frapp knows and does not offer', async () => {
      const { service, signIns } = setUp();
      signIns.open.mockResolvedValue({
        clientId: 'c',
        callback: CHATGPT,
        scopes: ['email'],
      });
      expect(await service.open('r', asker)).toMatchObject({
        status: 'not_allowed',
        app: 'chatgpt',
      });
    });

    it('says when connecting agrees to the Terms', async () => {
      const { service, legal } = setUp();
      legal.status.mockResolvedValue({ required: true });
      expect((await service.open('r', asker)).terms_due).toBe(true);
    });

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
        chapter_ids: [],
        terms_due: false,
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
      expect(await service.open('r', asker)).toMatchObject({
        status: 'unknown_app',
        app: null,
        redirect_url: null,
      });
      await expect(
        service.approve('r', 'chapter-1', false, asker),
      ).rejects.toThrow("Frapp doesn't connect to this app");
    });

    // Turned back on, it works again without connecting again (#9371).
    it('keeps the approval of one whose chapter has turned it off', async () => {
      const { service, signIns, rbac } = setUp();
      rbac.memberHasAnyPermission.mockResolvedValue(false);
      await service.open('r', asker);
      expect(signIns.revoke).not.toHaveBeenCalled();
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
      expect(await service.approve('r', 'chapter-1', false, asker)).toBe(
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
          service.approve('r', 'chapter-1', false, asker),
        ).rejects.toThrow();
        expect(connections.remove).toHaveBeenCalledWith(connection);
      }
    });

    it('puts back the connection it had when connecting again fails', async () => {
      const { service, connections, signIns } = setUp();
      const had = { ...connection, id: 'connection-0' };
      connections.findByClient.mockResolvedValue(had);
      signIns.answer.mockResolvedValue(null);
      await expect(
        service.approve('r', 'chapter-1', false, asker),
      ).rejects.toThrow();
      expect(connections.putBack).toHaveBeenCalledWith(had, connection);
      expect(connections.remove).not.toHaveBeenCalled();
    });

    it('refuses anyone who may not, before asking Auth', async () => {
      const { service, signIns } = setUp();
      await expect(
        service.approve('r', 'chapter-2', false, asker),
      ).rejects.toThrow("You can't connect an AI app here.");
      expect(signIns.open).not.toHaveBeenCalled();
    });

    it('refuses an app Frapp does not offer', async () => {
      const { service, signIns, connections } = setUp();
      signIns.open.mockResolvedValue({
        clientId: 'c',
        callback: CHATGPT,
        scopes: ['email'],
      });
      await expect(
        service.approve('r', 'chapter-1', false, asker),
      ).rejects.toThrow("You can't connect an AI app here.");
      expect(connections.connect).not.toHaveBeenCalled();
    });

    it('takes the Terms first, and connects nothing without them', async () => {
      const agreed = setUp();
      await agreed.service.approve('r', 'chapter-1', true, asker);
      expect(agreed.legal.requireOrAccept).toHaveBeenCalledWith('user-1', true);
      const due = setUp();
      due.legal.requireOrAccept.mockRejectedValue(new Error('Terms first'));
      await expect(
        due.service.approve('r', 'chapter-1', false, asker),
      ).rejects.toThrow('Terms first');
      expect(due.connections.connect).not.toHaveBeenCalled();
    });

    it("refuses a chapter they aren't in, and a council", async () => {
      const notIn = setUp();
      notIn.members.findByUserAndChapter.mockResolvedValue(null);
      await expect(
        notIn.service.approve('r', 'chapter-1', false, asker),
      ).rejects.toThrow('Chapter not found');
      const council = setUp();
      council.chapters.findById.mockResolvedValue(
        chapterFixture({ kind: 'council' }),
      );
      await expect(
        council.service.approve('r', 'chapter-1', false, asker),
      ).rejects.toThrow('Chapter not found');
      expect(council.connections.connect).not.toHaveBeenCalled();
    });

    it('sends a second press on without connecting again', async () => {
      const { service, signIns, connections } = setUp();
      signIns.open.mockResolvedValue({ redirectUrl: `${CLAUDE}?code=1` });
      expect(await service.approve('r', 'chapter-1', false, asker)).toBe(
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
    // Tied to this account again, in case it was let go of and they stayed.
    expect(signIns.open.mock.invocationCallOrder[0]).toBeLessThan(
      signIns.answer.mock.invocationCallOrder[0],
    );
    expect(connections.connect).not.toHaveBeenCalled();
  });

  it('declines nothing that was answered already', async () => {
    const { service, signIns } = setUp();
    signIns.open.mockResolvedValue({ redirectUrl: `${CLAUDE}?code=c` });
    await expect(service.decline('r', asker)).rejects.toThrow('expired');
    expect(signIns.answer).not.toHaveBeenCalled();
  });

  it('lets go of a request for another account, and says so when it is over', async () => {
    const { service, connections, signIns, analytics } = setUp();
    await service.release('r', 'user-1');
    expect(connections.releaseRequest).toHaveBeenCalledWith('user-1', 'r');
    // Opening it would tie it to this account again.
    expect(signIns.open).not.toHaveBeenCalled();
    expect(analytics.track).toHaveBeenCalledWith(
      'ai-app-connect-released',
      'user-1',
      expect.objectContaining({ properties: { outcome: 'released' } }),
    );
    analytics.track.mockClear();
    connections.releaseRequest.mockResolvedValue(false);
    await expect(service.release('r', 'user-1')).rejects.toThrow('expired');
    expect(analytics.track).toHaveBeenCalledWith(
      'ai-app-connect-released',
      'user-1',
      expect.objectContaining({ properties: { outcome: 'expired' } }),
    );
  });

  it('lists each connected app once, since its first connection', async () => {
    const { service, connections } = setUp();
    connections.findLive.mockResolvedValue([
      { ...connection, id: 'connection-2', created_at: '2026-12-30T00:00:00Z' },
      connection,
      { ...connection, id: 'elsewhere', chapter_id: 'chapter-2' },
    ]);
    expect(await service.connected('chapter-1', 'user-1')).toEqual([
      { app: 'claude', connected_at: connection.created_at },
    ]);
    expect(await service.connected('chapter-3', 'user-1')).toEqual([]);
  });

  it("doesn't call an app connected once its sign-in has ended", async () => {
    const { service, connections, signIns } = setUp();
    connections.findLive.mockResolvedValue([]);
    expect(await service.connected('chapter-1', 'user-1')).toEqual([]);
    // And its approval goes, so connecting again asks which chapter.
    await service.open('r', asker);
    expect(signIns.revoke.mock.calls).toEqual([['client-1', 'member-token']]);
  });

  describe('disconnect', () => {
    it("ends every connection of that app in that chapter, then Auth's yes", async () => {
      const { service, connections, signIns, analytics } = setUp();
      const again = {
        ...connection,
        id: 'connection-2',
        client_id: 'client-2',
      };
      connections.findByMember.mockResolvedValue([
        connection,
        again,
        { ...connection, id: 'connection-3', app: 'chatgpt' },
      ]);
      await service.disconnect('chapter-1', 'claude', asker);
      expect(connections.findByMember).toHaveBeenCalledWith(
        'chapter-1',
        'user-1',
      );
      expect(connections.remove.mock.calls).toEqual([[connection], [again]]);
      expect(signIns.revoke.mock.calls).toEqual([
        ['client-1', 'member-token'],
        ['client-2', 'member-token'],
      ]);
      expect(analytics.track).toHaveBeenCalledWith(
        'ai-app-disconnected',
        'user-1',
        expect.objectContaining({
          chapterId: 'chapter-1',
          properties: { client: 'claude' },
        }),
      );
    });

    it('stands when Auth is away, and does nothing twice', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
      const away = setUp();
      away.signIns.revoke.mockRejectedValue(new Error('down'));
      await away.service.disconnect('chapter-1', 'claude', asker);
      expect(away.connections.remove).toHaveBeenCalled();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
      const none = setUp();
      none.connections.findByMember.mockResolvedValue([]);
      await none.service.disconnect('chapter-1', 'claude', asker);
      expect(none.analytics.track).not.toHaveBeenCalled();
    });
  });

  describe('live', () => {
    it('is the connection with its chapter and member', async () => {
      const { service } = setUp();
      expect(await service.live('connection-1')).toMatchObject({
        connection,
        chapter: { id: 'chapter-1' },
      });
    });

    it('is over once it is disconnected or they leave', async () => {
      const gone = setUp();
      gone.connections.findById.mockResolvedValue(null as never);
      const left = setUp();
      left.members.findByUserAndChapter.mockResolvedValue(null);
      // An app Frapp doesn't offer reads nothing, whatever row it has.
      const unoffered = setUp();
      unoffered.connections.findById.mockResolvedValue({
        ...connection,
        app: 'chatgpt',
      });
      for (const { service } of [gone, left, unoffered]) {
        expect(await service.live('connection-1')).toBeNull();
      }
    });
  });
});
