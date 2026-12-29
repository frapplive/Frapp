import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { AiConnectionService } from '../src/application/services/connected-app/ai-connection.service';
import { ConnectedAppService } from '../src/application/services/connected-app/connected-app.service';
import { configureApp } from '../src/bootstrap';
import {
  InvalidInputError,
  NotFoundError,
} from '../src/domain/errors/domain-error';
import { SUPABASE_CLIENT } from '../src/infrastructure/supabase/supabase.provider';
import { forgetAllSessions } from '../src/infrastructure/supabase/session-alive';
import { McpController } from '../src/interface/controllers/mcp.controller';
import {
  CARD_VIEW_HTML,
  CARD_VIEW_MIME,
  CARD_VIEW_URI,
} from '../src/interface/mcp/card-view';
import { z } from 'zod';
import { listenForTests } from './helpers/listen-app';

/**
 * `/mcp` over HTTP (#8039), with the real guard, controller and server: only a
 * connected app's own token gets in, and what an app is told is what a member
 * may read. The signature is the throttler's to check, so the claims it would
 * have verified are put on the request here.
 */
const PROJECT = 'https://project-a.supabase.co';
const SUB = '0a000000-0000-4000-8000-000000008039';
const appClaims = () => ({
  iss: `${PROJECT}/auth/v1`,
  aud: 'frapp-mcp',
  role: 'ai_connection',
  sub: SUB,
  session_id: '0a000000-0000-4000-8000-00000000000a',
  exp: Math.floor(Date.now() / 1000) + 600,
});
const TOKEN = `${Buffer.from('{"alg":"ES256"}').toString('base64url')}.e30.sig`;
const METADATA = 'https://api.example/.well-known/oauth-protected-resource/mcp';

const answer = {
  title: '1 past due',
  detail: 'Northfield',
  groups: [],
  more: 0,
  note: null,
  open: { label: 'Open tasks', url: 'https://app.example/tasks' },
};
const tool = {
  name: 'past_due_tasks',
  title: "What's past due",
  description: 'Late tasks.',
  permission: 'tasks:manage',
  module: 'tasks',
  input: z.object({}),
};

describe('/mcp (e2e, #8039)', () => {
  let app: INestApplication;
  let claims: Record<string, unknown> | undefined;
  let keysAway = false;
  const connections = { live: jest.fn() };
  const apps = { serve: jest.fn() };
  const ask = jest.fn();
  const rpc = jest.fn();

  /** The one message in the answer, which a 2025-era app gets as an event. */
  const messageOf = (response: { text: string }) =>
    JSON.parse(/^data: (.+)$/m.exec(response.text)?.[1] ?? response.text);

  const post = (method: string, params: unknown = {}, token = TOKEN) => {
    const call = request(app.getHttpServer())
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('MCP-Protocol-Version', '2025-11-25');
    if (token) call.set('Authorization', `Bearer ${token}`);
    return call.send({ jsonrpc: '2.0', id: 1, method, params });
  };

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      controllers: [McpController],
      providers: [
        { provide: AiConnectionService, useValue: connections },
        { provide: ConnectedAppService, useValue: apps },
        { provide: SUPABASE_CLIENT, useValue: { rpc } },
        {
          provide: ConfigService,
          useValue: new ConfigService({
            SUPABASE_URL: PROJECT,
            API_URL: 'https://api.example',
          }),
        },
      ],
    }).compile();
    app = fixture.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (claims) Object.assign(req, { throttlerVerifiedClaims: claims });
      if (keysAway) Object.assign(req, { throttlerCouldNotVerify: true });
      next();
    });
    configureApp(app);
    await listenForTests(app);
  });
  afterAll(() => app.close());

  beforeEach(() => {
    jest.resetAllMocks();
    forgetAllSessions();
    claims = appClaims();
    keysAway = false;
    rpc.mockResolvedValue({ data: true, error: null });
    connections.live.mockResolvedValue({
      connection: { id: SUB },
      chapter: { name: 'Northfield' },
      member: {},
    });
    apps.serve.mockResolvedValue({ tools: [tool], ask });
    ask.mockResolvedValue({ answer, text: 'One is late.' });
  });

  it('says where to sign in, at both addresses an app looks', async () => {
    for (const path of ['', '/mcp']) {
      const { body } = await request(app.getHttpServer())
        .get(`/.well-known/oauth-protected-resource${path}`)
        .expect(200);
      expect(body).toMatchObject({
        resource: 'https://api.example/mcp',
        authorization_servers: [`${PROJECT}/auth/v1`],
        scopes_supported: ['email'],
      });
    }
  });

  describe('refuses with where to sign in', () => {
    const refused = async (token = TOKEN) => {
      const response = await post('tools/list', {}, token).expect(401);
      expect(response.headers['www-authenticate']).toBe(
        `Bearer resource_metadata="${METADATA}", scope="email"`,
      );
      expect(apps.serve).not.toHaveBeenCalled();
    };

    it('no token', () => refused(''));

    it('a token nobody verified', async () => {
      claims = undefined;
      await refused();
    });

    it.each([
      [
        "a member's own sign-in",
        { aud: 'authenticated', role: 'authenticated' },
      ],
      ['another audience', { aud: 'authenticated' }],
      ['another role', { role: 'service_role' }],
      ["another project's", { iss: 'https://b.supabase.co/auth/v1' }],
      ['an expired one', { exp: 1 }],
      ['one with no session', { session_id: undefined }],
    ])('%s', async (_label, over) => {
      claims = { ...appClaims(), ...over };
      await refused();
    });

    it('one whose sign-in was ended', async () => {
      rpc.mockResolvedValue({ data: false, error: null });
      await refused();
    });

    it('one whose connection was ended', async () => {
      connections.live.mockResolvedValue(null);
      await refused();
      expect(connections.live).toHaveBeenCalledWith(SUB);
    });
  });

  it('lets nobody in when it can’t check', async () => {
    connections.live.mockRejectedValue(new Error('database is away'));
    await post('tools/list').expect(503);
    // Told 401, an app would sign the member out for our own trouble.
    claims = undefined;
    keysAway = true;
    await post('tools/list').expect(503);
    expect(apps.serve).not.toHaveBeenCalled();
  });

  it('lists only what this member may ask, as reading, with its card', async () => {
    const body = messageOf(await post('tools/list').expect(200));
    expect(body.result.tools).toEqual([
      expect.objectContaining({
        name: 'past_due_tasks',
        title: "What's past due",
        annotations: expect.objectContaining({
          readOnlyHint: true,
          destructiveHint: false,
        }),
        _meta: expect.objectContaining({
          ui: { resourceUri: CARD_VIEW_URI },
        }),
      }),
    ]);
  });

  it('answers with the facts and the words', async () => {
    const body = messageOf(
      await post('tools/call', {
        name: 'past_due_tasks',
        arguments: {},
      }).expect(200),
    );
    expect(body.result).toMatchObject({
      content: [{ type: 'text', text: 'One is late.' }],
      structuredContent: answer,
    });
  });

  it('says what a question takes, and leaves the checking to the answer', async () => {
    const input = z.object({ on: z.string().max(3).default('') });
    apps.serve.mockResolvedValue({ tools: [{ ...tool, input }], ask });
    const { result } = messageOf(await post('tools/list'));
    expect(result.tools[0].inputSchema.properties.on).toMatchObject({
      type: 'string',
      maxLength: 3,
    });
    ask.mockRejectedValue(new InvalidInputError('on: Use YYYY-MM-DD.'));
    const args = { on: 'Sunday' };
    const wrong = messageOf(
      await post('tools/call', { name: 'past_due_tasks', arguments: args }),
    );
    expect(wrong.result).toMatchObject({
      isError: true,
      content: [{ text: 'on: Use YYYY-MM-DD.' }],
    });
    expect(ask.mock.calls[0][1]).toEqual(args);
  });

  it('keeps no line open', async () => {
    const response = await post('subscriptions/listen', {});
    expect(messageOf(response).error).toBeDefined();
  });

  it("passes on words written for a member, and never an error's own", async () => {
    const call = () =>
      post('tools/call', { name: 'past_due_tasks', arguments: {} });
    ask.mockRejectedValueOnce(new NotFoundError('Meeting not found'));
    expect(messageOf(await call()).result).toMatchObject({
      isError: true,
      content: [{ text: 'Meeting not found' }],
    });
    const said = jest.spyOn(process.stdout, 'write');
    ask.mockRejectedValueOnce(new Error('relation "tasks" is missing'));
    const { result } = messageOf(await call());
    // Reported under a name the report takes, though the app got an answer.
    expect(said.mock.calls.join()).toContain(
      'connected-app-tool:past-due-tasks',
    );
    said.mockRestore();
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain('relation');
  });

  it('serves one card that reaches nothing outside itself', async () => {
    const body = messageOf(
      await post('resources/read', {
        uri: CARD_VIEW_URI,
      }).expect(200),
    );
    expect(body.result.contents).toEqual([
      {
        uri: CARD_VIEW_URI,
        mimeType: CARD_VIEW_MIME,
        text: CARD_VIEW_HTML,
        _meta: { ui: { csp: {}, prefersBorder: false } },
      },
    ]);
    // The one address in it names the SVG vocabulary; nothing loads it.
    expect(CARD_VIEW_HTML.match(/https?:\/\/[^'"\s]+/g)).toEqual([
      'http://www.w3.org/2000/svg',
      'http://www.w3.org/2000/svg',
    ]);
    // Members' words go in as text.
    expect(CARD_VIEW_HTML).not.toMatch(/innerHTML|insertAdjacentHTML|eval\(/);
  });
});
