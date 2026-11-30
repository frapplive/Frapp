import { desktopReleaseStore } from './desktop-update.module';

// Each API hands out its own environment's installers only (#6376): Frapp
// Staging's from staging, Frapp's from production. What decides it is the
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

  it("lists staging's bucket on staging", async () => {
    await expect(listedBucket({ NODE_ENV: 'staging' })).resolves.toBe(
      'frapp-live-downloads-staging',
    );
  });

  it("lists production's bucket on production", async () => {
    await expect(listedBucket({ NODE_ENV: 'production' })).resolves.toBe(
      'frapp-live-downloads',
    );
  });

  it("never lists production's bucket from a laptop or CI", async () => {
    await expect(listedBucket({ NODE_ENV: 'test' })).resolves.toBe(
      'frapp-live-downloads-staging',
    );
    await expect(listedBucket({})).resolves.toBe(
      'frapp-live-downloads-staging',
    );
  });
});
