import { desktopReleaseStore } from './desktop-update.module';

// Only production hands out installers (#6376). What decides it is the
// deployment's environment reaching the address the store asks Google for.
describe('desktopReleaseStore', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  async function listedBucket(env: {
    NODE_ENV?: string;
    SUPABASE_URL?: string;
  }): Promise<string | undefined> {
    const asked: string[] = [];
    global.fetch = jest.fn((input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : String(input);
      asked.push(url);
      return Promise.resolve(
        url.includes('/default/token')
          ? Response.json({ access_token: 't', expires_in: 3600 })
          : Response.json({}),
      );
    });
    await desktopReleaseStore(env).publishedObjects();
    return asked
      .map((url) => /\/storage\/v1\/b\/([^/]+)\/o/.exec(url)?.[1])
      .find(Boolean);
  }

  it("lists production's bucket on production", async () => {
    await expect(listedBucket({ NODE_ENV: 'production' })).resolves.toBe(
      'frapp-live-downloads',
    );
  });

  it('asks Google for nothing from a laptop or CI', async () => {
    for (const env of [{ NODE_ENV: 'test' }, {}]) {
      await expect(listedBucket(env)).rejects.toMatchObject({
        reason: 'not_production',
      });
      expect(global.fetch).not.toHaveBeenCalled();
    }
  });
});
