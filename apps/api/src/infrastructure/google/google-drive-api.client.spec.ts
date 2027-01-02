import { createVerify, generateKeyPairSync } from 'node:crypto';
import {
  GoogleDriveApiError,
  isNoGoogleAccount,
} from '#domain/adapters/google-drive.interface';
import { GoogleDriveApiClient, signJwt } from './google-drive-api.client';
import {
  googleDriveServiceAccount,
  validateGoogleDriveEnv,
} from '../../config/google-drive-config';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const ACCOUNT = {
  clientEmail: 'frapp-docs@signet-frapp.iam.gserviceaccount.com',
  privateKey: PEM,
  proofSecret: PEM,
};
/** The keyless account (#5434): acts as the Drive account from Cloud Run. */
const KEYLESS = {
  clientEmail: 'frapp-docs@cs-project-6vw9f5xp.iam.gserviceaccount.com',
  privateKey: null,
  proofSecret: 'p'.repeat(64),
};

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('GoogleDriveApiClient', () => {
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  const withToken = () =>
    fetchMock.mockResolvedValueOnce(
      json(200, { access_token: 'token-1', expires_in: 3600 }),
    );

  it('signs an RS256 assertion Google can verify with the account’s key', () => {
    const jwt = signJwt(ACCOUNT, { iss: ACCOUNT.clientEmail, aud: 'x' });
    const [header, payload, signature] = jwt.split('.');
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${header}.${payload}`);
    expect(verifier.verify(publicKey, signature, 'base64url')).toBe(true);
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
      alg: 'RS256',
      typ: 'JWT',
    });
  });

  it('trades an assertion for one token, reused across calls', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    withToken();
    fetchMock.mockResolvedValueOnce(
      json(200, {
        id: 'f',
        name: 'Folder',
        mimeType: 'application/vnd.google-apps.folder',
      }),
    );
    fetchMock.mockResolvedValueOnce(json(200, { files: [] }));

    await client.getItem('f');
    await client.listChildren('f');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const tokenBody = String(fetchMock.mock.calls[0][1].body);
    expect(tokenBody).toContain(
      'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer',
    );
    expect(fetchMock.mock.calls[2][1].headers).toEqual({
      Authorization: 'Bearer token-1',
    });
  });

  // #5583: calls made with the officer's own token from the picker.
  describe('as the member who picked the folder', () => {
    it('asks Google what the token is for by POST, never in a URL', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      fetchMock.mockResolvedValueOnce(
        json(200, {
          azp: 'c.apps.googleusercontent.com',
          aud: 'c.apps.googleusercontent.com',
          scope: 'https://www.googleapis.com/auth/drive.file openid',
        }),
      );

      const info = await client.userTokenInfo('member-token');

      expect(info).toEqual({
        clientId: 'c.apps.googleusercontent.com',
        scopes: ['https://www.googleapis.com/auth/drive.file', 'openid'],
      });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://oauth2.googleapis.com/tokeninfo');
      expect(init.method).toBe('POST');
      expect(String(init.body)).toBe('access_token=member-token');
    });

    it('answers null for a token Google says is dead', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      fetchMock.mockResolvedValueOnce(json(400, { error: 'invalid_token' }));
      expect(await client.userTokenInfo('expired')).toBeNull();
    });

    it('reads the folder with the member’s token and whether they can edit it', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      fetchMock.mockResolvedValueOnce(
        json(200, {
          id: 'f',
          name: 'Folder',
          mimeType: 'application/vnd.google-apps.folder',
          driveId: 'shared-drive-1',
          capabilities: { canEdit: true, canShare: false },
        }),
      );

      const item = await client.getItemAs('member-token', 'f');

      expect(item.canEdit).toBe(true);
      expect(item.canShare).toBe(false);
      expect(item.driveId).toBe('shared-drive-1');
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toContain('capabilities%2FcanEdit');
      expect(String(url)).toContain('capabilities%2FcanShare');
      expect(String(url)).toContain('driveId');
      expect(init.headers.Authorization).toBe('Bearer member-token');
    });

    // Google not saying isn't a no: the share is still tried.
    it('leaves canShare and driveId unset when Google doesn’t send them', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      fetchMock.mockResolvedValueOnce(
        json(200, {
          id: 'f',
          name: 'Folder',
          mimeType: 'application/vnd.google-apps.folder',
          capabilities: { canEdit: true },
        }),
      );

      const item = await client.getItemAs('member-token', 'f');

      expect(item).not.toHaveProperty('canShare');
      expect(item).not.toHaveProperty('driveId');
    });

    it('shares with the service account as an Editor, with no email from Google', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      fetchMock.mockResolvedValueOnce(json(200, { id: 'perm-9' }));

      expect(await client.shareWithServiceAccount('member-token', 'f')).toBe(
        'perm-9',
      );
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toContain('/files/f/permissions?');
      expect(String(url)).toContain('sendNotificationEmail=false');
      expect(String(url)).toContain('supportsAllDrives=true');
      expect(init.method).toBe('POST');
      expect(init.headers.Authorization).toBe('Bearer member-token');
      expect(JSON.parse(init.body)).toEqual({
        type: 'user',
        role: 'writer',
        emailAddress: ACCOUNT.clientEmail,
      });
    });

    it('takes a share back with a DELETE as the member', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

      await client.unshare('member-token', 'f', 'perm-9');

      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe(
        'https://www.googleapis.com/drive/v3/files/f/permissions/perm-9?supportsAllDrives=true',
      );
      expect(init.method).toBe('DELETE');
      expect(init.headers.Authorization).toBe('Bearer member-token');
    });

    it('reports a share Google wouldn’t take back', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      fetchMock.mockResolvedValueOnce(
        json(403, {
          error: { errors: [{ reason: 'insufficientFilePermissions' }] },
        }),
      );
      await expect(
        client.unshare('member-token', 'f', 'perm-9'),
      ).rejects.toMatchObject({ kind: 'forbidden' });
    });

    it('carries Google’s reason when sharing is refused', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      fetchMock.mockResolvedValueOnce(
        json(403, { error: { errors: [{ reason: 'shareOutNotPermitted' }] } }),
      );
      await expect(
        client.shareWithServiceAccount('member-token', 'f'),
      ).rejects.toMatchObject({
        kind: 'forbidden',
        reason: 'shareOutNotPermitted',
      });
    });
  });

  describe('who can open a folder (#6598)', () => {
    const DRIVE = 'https://www.googleapis.com/drive/v3';
    const scopeOf = (call: unknown[]) => {
      const sent = (call[1] as RequestInit).body as string;
      const body = new URLSearchParams(sent);
      const claims = body.get('assertion')!.split('.')[1];
      return JSON.parse(Buffer.from(claims, 'base64url').toString()).scope;
    };

    it('reads the folder’s own people apart from those from above, page by page', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      withToken();
      fetchMock.mockResolvedValueOnce(
        json(200, {
          mimeType: 'application/vnd.google-apps.folder',
          trashed: false,
          inheritedPermissionsDisabled: true,
          capabilities: {
            canShare: true,
            canEnableInheritedPermissions: true,
            canDisableInheritedPermissions: false,
          },
        }),
      );
      fetchMock.mockResolvedValueOnce(
        json(200, {
          nextPageToken: 'p2',
          permissions: [
            {
              id: '1',
              type: 'user',
              role: 'writer',
              emailAddress: 'ann@x.test',
              permissionDetails: [
                { role: 'reader', inherited: true },
                { role: 'writer', inherited: false },
              ],
            },
            // On the folder above only: listed here, and opens nothing.
            {
              id: '2',
              type: 'user',
              role: 'reader',
              view: 'metadata',
              emailAddress: 'ben@x.test',
            },
            { id: '3', type: 'user', role: 'reader', deleted: true },
          ],
        }),
      );
      fetchMock.mockResolvedValueOnce(
        json(200, {
          permissions: [
            { id: 'anyoneWithLink', type: 'anyone', role: 'reader' },
            { id: 'd', type: 'domain', role: 'reader', domain: 'x.test' },
          ],
        }),
      );

      expect(await client.readAccess('f')).toEqual({
        limited: true,
        canShare: true,
        canLimit: true,
        inSharedDrive: false,
        trashed: false,
        entries: [
          entry('1', 'user', 'reader', 'ann@x.test', true),
          entry('1', 'user', 'writer', 'ann@x.test', false),
          entry('2', 'user', 'reader', 'ben@x.test', true),
          entry('anyoneWithLink', 'anyone', 'reader', null, false),
          entry('d', 'domain', 'reader', 'x.test', false),
        ],
      });
      expect(String(fetchMock.mock.calls[3][0])).toContain('pageToken=p2');
    });

    const entry = (
      id: string,
      type: string,
      role: string,
      address: string | null,
      inherited: boolean,
    ) => ({ id, type, role, address, inherited });

    it('doesn’t ask a Viewer’s folder who is on it', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      withToken();
      fetchMock.mockResolvedValueOnce(
        json(200, { capabilities: { canShare: false }, driveId: 'sd' }),
      );
      expect(await client.readAccess('f')).toMatchObject({
        canShare: false,
        inSharedDrive: true,
        entries: [],
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('asks for more than reading only when it changes who can open something', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      withToken();
      fetchMock.mockResolvedValueOnce(json(200, { files: [] }));
      fetchMock.mockResolvedValueOnce(
        json(200, { access_token: 'token-2', expires_in: 3600 }),
      );
      fetchMock.mockResolvedValueOnce(json(200, { id: '77' }));
      fetchMock.mockResolvedValueOnce(json(200, { files: [] }));

      await client.listChildren('f');
      expect(await client.giveAccess('f', 'ann@x.test', 'reader')).toBe('77');
      await client.listChildren('f');

      const { calls } = fetchMock.mock;
      expect(scopeOf(calls[0])).toBe(
        'https://www.googleapis.com/auth/drive.readonly',
      );
      expect(scopeOf(calls[2])).toBe('https://www.googleapis.com/auth/drive');
      expect(calls[3][1].headers.Authorization).toBe('Bearer token-2');
      expect(calls[4][1].headers.Authorization).toBe('Bearer token-1');
      expect(String(calls[3][0])).toContain('sendNotificationEmail=false');
      expect(JSON.parse(calls[3][1].body)).toEqual({
        type: 'user',
        role: 'reader',
        emailAddress: 'ann@x.test',
      });
    });

    it('changes, takes off and limits with one call each', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      withToken();
      fetchMock.mockResolvedValueOnce(json(200, { id: '1' }));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      fetchMock.mockResolvedValueOnce(json(200, { id: 'f' }));

      await client.changeAccess('f', '1', 'reader');
      await client.takeAccess('f', '1');
      await client.setLimited('f', true);

      expect(
        fetchMock.mock.calls
          .slice(1)
          .map(([url, init]) => [
            init.method,
            String(url).replace(DRIVE, '').split('?')[0],
            init.body ? JSON.parse(init.body) : null,
          ]),
      ).toEqual([
        ['PATCH', '/files/f/permissions/1', { role: 'reader' }],
        ['DELETE', '/files/f/permissions/1', null],
        ['PATCH', '/files/f', { inheritedPermissionsDisabled: true }],
      ]);
    });

    it('tells an address with no Google account from a limit on sharing', async () => {
      const client = new GoogleDriveApiClient(ACCOUNT);
      withToken();
      const refuse = (reason: string) =>
        fetchMock.mockResolvedValueOnce(
          json(403, { error: { errors: [{ reason }] } }),
        );
      refuse('cannotInviteNonGoogleUser');
      const give = () => client.giveAccess('f', 'ann@x.test', 'reader');
      expect(isNoGoogleAccount(await give().catch((e: unknown) => e))).toBe(
        true,
      );
      refuse('sharingRateLimitExceeded');
      await expect(give()).rejects.toMatchObject({ kind: 'rate_limited' });
    });
  });

  it('reads one item with its Description and parents', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    withToken();
    fetchMock.mockResolvedValueOnce(
      json(200, {
        id: 'f',
        name: 'Folder',
        mimeType: 'application/vnd.google-apps.folder',
        description: 'frapp-k3x9qm2p',
        parents: ['p1'],
      }),
    );

    const item = await client.getItem('f');

    expect(item).toMatchObject({
      description: 'frapp-k3x9qm2p',
      parents: ['p1'],
    });
    expect(
      new URL(String(fetchMock.mock.calls[1][0])).searchParams.get('fields'),
    ).toContain('description,parents');
  });

  // #5434: what a file link is judged by, asked for and read.
  it('reads who can open an item, whether it is trashed, and its resource key', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    withToken();
    fetchMock.mockResolvedValueOnce(
      json(200, {
        id: 'f',
        name: 'Bylaws',
        mimeType: 'application/vnd.google-apps.document',
        permissionIds: ['anyoneWithLink', '0123'],
        trashed: true,
        resourceKey: '0-key',
      }),
    );

    const item = await client.getItem('f', '0-key');

    expect(item).toMatchObject({
      permissionIds: ['anyoneWithLink', '0123'],
      trashed: true,
      resourceKey: '0-key',
    });
    const [url, init] = fetchMock.mock.calls[1];
    expect(new URL(String(url)).searchParams.get('fields')).toContain(
      'permissionIds,trashed,resourceKey',
    );
    expect(init.headers['X-Goog-Drive-Resource-Keys']).toBe('f/0-key');
    expect(init.headers.Authorization).toBe('Bearer token-1');
  });

  it('sends the resource key on a download and an export, and no header without one', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    withToken();
    fetchMock
      .mockResolvedValueOnce(new Response(new Uint8Array([1])))
      .mockResolvedValueOnce(new Response(new Uint8Array([2])))
      .mockResolvedValueOnce(new Response(new Uint8Array([3])));

    await client.download('f', 10, '0-key');
    await client.exportAs('g', 'application/pdf', 10, '0-key');
    await client.download('h', 10);

    expect(
      fetchMock.mock.calls[1][1].headers['X-Goog-Drive-Resource-Keys'],
    ).toBe('f/0-key');
    expect(
      fetchMock.mock.calls[2][1].headers['X-Goog-Drive-Resource-Keys'],
    ).toBe('g/0-key');
    expect(fetchMock.mock.calls[3][1].headers).not.toHaveProperty(
      'X-Goog-Drive-Resource-Keys',
    );
  });

  // #5185: a code only this server can make, the same each time for one
  // chapter and folder, different for another, and none without a key.
  it('makes a stable connect code keyed by the account’s proof secret', () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    const code = client.proofCode('ch-1:folder');
    expect(code).toMatch(/^frapp-[0-9a-hjkmnp-tv-z]{8}$/);
    expect(client.proofCode('ch-1:folder')).toBe(code);
    expect(client.proofCode('ch-2:folder')).not.toBe(code);
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    expect(
      new GoogleDriveApiClient({ ...ACCOUNT, proofSecret: other }).proofCode(
        'ch-1:folder',
      ),
    ).not.toBe(code);
    expect(new GoogleDriveApiClient(null).proofCode('ch-1:folder')).toBeNull();
  });

  it('reads every page of a folder, sizes as numbers', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    withToken();
    fetchMock.mockResolvedValueOnce(
      json(200, {
        files: [
          { id: 'a', name: 'A.pdf', mimeType: 'application/pdf', size: '12' },
        ],
        nextPageToken: 'p2',
      }),
    );
    fetchMock.mockResolvedValueOnce(
      json(200, {
        files: [
          {
            id: 'b',
            name: 'B',
            mimeType: 'application/vnd.google-apps.document',
          },
        ],
      }),
    );

    const items = await client.listChildren('folder_1');

    expect(items.map((i) => [i.id, i.size])).toEqual([
      ['a', 12],
      ['b', null],
    ]);
    expect(String(fetchMock.mock.calls[2][0])).toContain('pageToken=p2');
    expect(
      new URL(String(fetchMock.mock.calls[1][0])).searchParams.get('q'),
    ).toContain("'folder_1' in parents and trashed = false");
  });

  // What a listing leaves out looks deleted in Drive, and its copies go.
  it('reads a folder of any size to its end, an empty page in the middle included', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    Object.assign(client, { listTurn: () => Promise.resolve() });
    withToken();
    const pages = 25;
    for (let page = 1; page <= pages; page += 1) {
      fetchMock.mockResolvedValueOnce(
        json(200, {
          files: page === 12 ? [] : [{ id: `f${page}`, name: 'F' }],
          ...(page < pages ? { nextPageToken: `p${page + 1}` } : {}),
        }),
      );
    }

    await expect(client.listChildren('folder_1')).resolves.toHaveLength(
      pages - 1,
    );
  });

  it('fails a listing that never ends rather than answer with part of it', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    Object.assign(client, { listTurn: () => Promise.resolve() });
    withToken();
    fetchMock.mockImplementation(() =>
      Promise.resolve(json(200, { files: [], nextPageToken: 'same' })),
    );

    await expect(client.listChildren('folder_1')).rejects.toMatchObject({
      kind: 'failed',
      reason: 'endless_list',
    });
  });

  it('starts listings a twentieth of a second apart, whoever asks', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    withToken();
    await client.getItem('warm-up').catch(() => {});
    jest.useFakeTimers({ now: 0 });
    try {
      const at: number[] = [];
      fetchMock.mockImplementation(() => {
        at.push(Date.now());
        return Promise.resolve(json(200, { files: [] }));
      });
      const all = Promise.all(
        ['a', 'b', 'c', 'd'].map((id) => client.listChildren(id)),
      );
      await jest.advanceTimersByTimeAsync(1000);
      await all;
      expect(at).toEqual([0, 50, 100, 150]);
      // A listing after a pause waits for nobody.
      await client.listChildren('e');
      expect(at[4]).toBe(1000);
    } finally {
      jest.useRealTimers();
    }
  });

  it('refuses a folder id that could change the query', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    await expect(client.listChildren("x' or '1'='1")).rejects.toThrow(
      GoogleDriveApiError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [404, { error: { errors: [{ reason: 'notFound' }] } }, 'not_found'],
    [
      403,
      { error: { errors: [{ reason: 'insufficientFilePermissions' }] } },
      'forbidden',
    ],
    [
      403,
      { error: { errors: [{ reason: 'userRateLimitExceeded' }] } },
      'rate_limited',
    ],
    [429, {}, 'rate_limited'],
    [
      403,
      { error: { errors: [{ reason: 'exportSizeLimitExceeded' }] } },
      'too_large',
    ],
    [403, { error: { errors: [{ reason: 'accessNotConfigured' }] } }, 'failed'],
    [500, {}, 'failed'],
  ])('maps a %i with %j to %s', async (status, body, kind) => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    withToken();
    fetchMock.mockResolvedValueOnce(json(status, body));

    await expect(client.getItem('f')).rejects.toMatchObject({ kind });
  });

  it('stops a download past the limit', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    withToken();
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array(20)));

    await expect(client.download('f', 10)).rejects.toMatchObject({
      kind: 'too_large',
    });
  });

  it('returns a download’s bytes within the limit', async () => {
    const client = new GoogleDriveApiClient(ACCOUNT);
    withToken();
    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3])));

    await expect(client.download('f', 10)).resolves.toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  it('without a key file, trades the runtime identity’s token for one acting as the Drive account', async () => {
    const client = new GoogleDriveApiClient(KEYLESS);
    fetchMock
      .mockResolvedValueOnce(
        json(200, { access_token: 'runtime-token', expires_in: 3599 }),
      )
      .mockResolvedValueOnce(
        json(200, {
          accessToken: 'drive-token',
          expireTime: new Date(Date.now() + 3600_000).toISOString(),
        }),
      )
      .mockResolvedValueOnce(json(200, { id: 'f', name: 'F', mimeType: 'x' }))
      .mockResolvedValueOnce(json(200, { id: 'g', name: 'G', mimeType: 'x' }));

    await client.getItem('f');
    await client.getItem('g');

    expect(fetchMock).toHaveBeenCalledTimes(4);
    const [metadataUrl, metadataInit] = fetchMock.mock.calls[0];
    expect(metadataUrl).toBe(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
    );
    expect(metadataInit.headers).toEqual({ 'Metadata-Flavor': 'Google' });
    const [iamUrl, iamInit] = fetchMock.mock.calls[1];
    expect(iamUrl).toBe(
      'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/frapp-docs%40cs-project-6vw9f5xp.iam.gserviceaccount.com:generateAccessToken',
    );
    expect(iamInit.headers.Authorization).toBe('Bearer runtime-token');
    expect(JSON.parse(iamInit.body)).toEqual({
      scope: ['https://www.googleapis.com/auth/drive.readonly'],
      lifetime: '3600s',
    });
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe(
      'Bearer drive-token',
    );
    expect(fetchMock.mock.calls[3][1].headers.Authorization).toBe(
      'Bearer drive-token',
    );
  });

  it('reports a refused act-as as a setup fault, not a file Frapp can’t see', async () => {
    const client = new GoogleDriveApiClient(KEYLESS);
    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'runtime-token' }))
      .mockResolvedValueOnce(
        // IAM Credentials' own error shape: `status`, no `errors` list.
        json(403, {
          error: {
            code: 403,
            message: 'Permission iam.serviceAccounts.getAccessToken denied',
            status: 'PERMISSION_DENIED',
          },
        }),
      );

    await expect(client.getItem('f')).rejects.toMatchObject({
      kind: 'failed',
      status: 403,
      reason: 'act_as_PERMISSION_DENIED',
    });
  });

  it('names a missing runtime token, so the logs point at the platform, not Drive', async () => {
    const client = new GoogleDriveApiClient(KEYLESS);
    fetchMock.mockResolvedValueOnce(new Response('Not Found', { status: 404 }));

    await expect(client.getItem('f')).rejects.toMatchObject({
      kind: 'failed',
      status: 404,
      reason: 'no_runtime_token',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps a quota on acting as the account a rate limit, so the sync backs off', async () => {
    const client = new GoogleDriveApiClient(KEYLESS);
    fetchMock
      .mockResolvedValueOnce(json(200, { access_token: 'runtime-token' }))
      .mockResolvedValueOnce(
        json(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }),
      );

    await expect(client.getItem('f')).rejects.toMatchObject({
      kind: 'rate_limited',
      reason: 'act_as_RESOURCE_EXHAUSTED',
    });
  });

  it('keys connect codes with the proof secret, not the key', () => {
    const keyless = new GoogleDriveApiClient(KEYLESS);
    const other = new GoogleDriveApiClient({
      ...KEYLESS,
      proofSecret: 'q'.repeat(64),
    });
    const code = keyless.proofCode('chapter:folder');
    expect(code).toMatch(/^frapp-[0-9a-z]{8}$/);
    expect(keyless.proofCode('chapter:folder')).toBe(code);
    expect(other.proofCode('chapter:folder')).not.toBe(code);
  });

  it('is off without a key', () => {
    const client = new GoogleDriveApiClient(null);
    expect(client.isConfigured()).toBe(false);
    expect(client.serviceAccountEmail()).toBeNull();
  });
});

describe('google-drive-config', () => {
  const keyFile = JSON.stringify({
    type: 'service_account',
    client_email: ACCOUNT.clientEmail,
    private_key: ACCOUNT.privateKey,
  });

  it('reads a service account key file', () => {
    expect(
      googleDriveServiceAccount({ GOOGLE_DRIVE_CREDENTIALS_JSON: keyFile }),
    ).toEqual(ACCOUNT);
    expect(googleDriveServiceAccount({})).toBeNull();
  });

  const keyless = {
    GOOGLE_DRIVE_SERVICE_ACCOUNT: KEYLESS.clientEmail,
    GOOGLE_DRIVE_PROOF_SECRET: KEYLESS.proofSecret,
  };

  it('acts as the named account without a key file on Cloud Run only', () => {
    expect(
      googleDriveServiceAccount({ ...keyless, K_SERVICE: 'frapp-api' }),
    ).toEqual(KEYLESS);
    expect(googleDriveServiceAccount(keyless)).toBeNull();
    expect(
      googleDriveServiceAccount({
        GOOGLE_DRIVE_SERVICE_ACCOUNT: KEYLESS.clientEmail,
        K_SERVICE: 'frapp-api',
      }),
    ).toBeNull();
  });

  const onCloudRun = { ...keyless, K_SERVICE: 'frapp-api' };

  it('checks the keyless settings at boot', () => {
    expect(validateGoogleDriveEnv(onCloudRun)).toEqual([]);
    expect(
      validateGoogleDriveEnv({
        GOOGLE_DRIVE_SERVICE_ACCOUNT: KEYLESS.clientEmail,
        K_SERVICE: 'frapp-api',
      }),
    ).toEqual([expect.stringContaining('needs GOOGLE_DRIVE_PROOF_SECRET')]);
    expect(
      validateGoogleDriveEnv({
        ...onCloudRun,
        GOOGLE_DRIVE_SERVICE_ACCOUNT: 'me@gmail.com',
      }),
    ).toEqual([expect.stringContaining('must be a service account address')]);
    expect(
      validateGoogleDriveEnv({
        ...onCloudRun,
        GOOGLE_DRIVE_PROOF_SECRET: 'short',
      }),
    ).toEqual([expect.stringContaining('at least 32 characters')]);
    expect(
      validateGoogleDriveEnv({
        ...onCloudRun,
        GOOGLE_DRIVE_CREDENTIALS_JSON: keyFile,
      }),
    ).toEqual([expect.stringContaining('not both')]);
  });

  it('fails boot on the keyless pair off Cloud Run, as Vertex AI does', () => {
    expect(validateGoogleDriveEnv(onCloudRun)).toEqual([]);
    expect(validateGoogleDriveEnv(keyless)).toEqual([
      expect.stringContaining('Only Cloud Run'),
    ]);
  });

  it('never keys codes with an empty private key', () => {
    const empty = JSON.stringify({
      type: 'service_account',
      client_email: ACCOUNT.clientEmail,
      private_key: '',
    });
    expect(
      googleDriveServiceAccount({ GOOGLE_DRIVE_CREDENTIALS_JSON: empty }),
    ).toBeNull();
    expect(
      validateGoogleDriveEnv({ GOOGLE_DRIVE_CREDENTIALS_JSON: empty }),
    ).toEqual([expect.stringContaining('must be a service account key file')]);
  });

  it('fails boot on anything that isn’t one, without echoing it', () => {
    const problems = validateGoogleDriveEnv({
      GOOGLE_DRIVE_CREDENTIALS_JSON: '{"secret":"value"}',
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).not.toContain('value');
    expect(validateGoogleDriveEnv({})).toEqual([]);
    expect(
      validateGoogleDriveEnv({ GOOGLE_DRIVE_CREDENTIALS_JSON: keyFile }),
    ).toEqual([]);
  });
});
