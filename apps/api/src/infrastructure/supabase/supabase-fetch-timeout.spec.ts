import { createServer, type Server, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';
import {
  SUPABASE_CALL_TIMEOUT_MS,
  createSupabaseDispatcher,
  createSupabaseFetch,
} from './supabase-fetch';
import { InFlightLookups } from './in-flight-lookups';

/**
 * A Supabase stand-in that never answers a path under `/stall/`-style
 * prefixes it is told to hold, and answers everything else after
 * `answerAfterMs` with an empty JSON array. Counts the requests it received,
 * so a test can see whether the client retried.
 */
function startServer(options: {
  stall: (path: string) => boolean;
  answerAfterMs?: number;
}): Promise<{ server: Server; url: string; requests: () => string[] }> {
  const requests: string[] = [];
  const server = createServer((req: IncomingMessage, res) => {
    requests.push(`${req.method} ${req.url}`);
    req.resume();
    if (options.stall(req.url ?? '')) return; // never answers
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('[]');
    }, options.answerAfterMs ?? 0);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        server,
        url: `http://127.0.0.1:${port}`,
        requests: () => requests,
      });
    });
  });
}

// Short, so a test of a call that never answers ends quickly. A test whose
// call is meant to answer takes PATIENT_MS instead: on a busy CI worker a
// 10 ms answer has come back after this bound (#8447).
const BOUND_MS = 150;
const PATIENT_MS = SUPABASE_CALL_TIMEOUT_MS;

describe('the Supabase client gives up on a stalled call (#3771)', () => {
  let stop: () => Promise<void> = () => Promise.resolve();
  afterEach(() => stop());

  async function setUp(
    stall: (path: string) => boolean,
    answerAfterMs?: number,
    boundMs: number = BOUND_MS,
  ) {
    const { server, url, requests } = await startServer({
      stall,
      answerAfterMs,
    });
    const dispatcher = createSupabaseDispatcher();
    stop = async () => {
      server.closeAllConnections();
      await dispatcher.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    };
    const boundedFetch = createSupabaseFetch(dispatcher, boundMs);
    const clientWith = (fetch: typeof boundedFetch) =>
      createClient(url, 'service-role-key', {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { fetch },
      });
    return {
      url,
      requests,
      boundedFetch,
      supabase: clientWith(boundedFetch),
      // The same server through a bound no answer here comes near.
      patient: clientWith(createSupabaseFetch(dispatcher, PATIENT_MS)),
    };
  }

  it('bounds a call far above real latency, below undici and Cloud Run', () => {
    // The provider passes this to its fetch (supabase.provider.spec.ts).
    expect(SUPABASE_CALL_TIMEOUT_MS).toBe(30_000);
  });

  it('rejects a PostgREST call that never answers with an AbortError at the bound', async () => {
    const { url, boundedFetch } = await setUp(() => true);
    const started = performance.now();
    // The message says whose abort it is: the bound's, and nothing later's.
    await expect(boundedFetch(`${url}/rest/v1/users`)).rejects.toMatchObject({
      name: 'AbortError',
      message: `Supabase call to /rest/v1/users gave up after ${BOUND_MS} ms`,
    });
    expect(performance.now() - started).toBeGreaterThanOrEqual(BOUND_MS - 20);
  });

  it('returns a stalled read as the query error once, without postgrest-js retrying it', async () => {
    const { supabase, requests } = await setUp(() => true);
    const { data, error } = await supabase.from('users').select('id');
    expect(data).toBeNull();
    expect(error?.message).toMatch(/^AbortError:/);
    // A TimeoutError would be retried three times, 1, 2 and 4 s apart, and
    // the server would have counted each try before the query answered.
    expect(requests()).toHaveLength(1);
  });

  it('turns a stalled Auth call into an outage, which the guards answer with a 503', async () => {
    const { supabase } = await setUp((path) => path.startsWith('/auth/v1/'));
    const { error } = await supabase.auth.getUser('a-token');
    expect(error).not.toBeNull();
    // `isAuthOutage` (interface/guards/guard-lookup.ts) counts this class
    // as an outage, so `SupabaseAuthGuard` answers 503, not 401.
    expect(isAuthRetryableFetchError(error)).toBe(true);
  });

  it('fails every request that joined a stalled guard lookup, and the next one reads afresh', async () => {
    let stalled = true;
    const { supabase, patient, requests } = await setUp(() => stalled);
    const lookups = new InFlightLookups<{ error: unknown }>({
      joinWindowMs: 10_000,
    });
    const readWith = (client: typeof supabase) => () =>
      client
        .from('chapters')
        .select('id')
        .then(({ error }) => ({ error }));
    const read = readWith(supabase);
    const joined = await Promise.all([
      lookups.run('chapter:1', read),
      lookups.run('chapter:1', read),
      lookups.run('chapter:1', read),
    ]);
    expect(requests()).toHaveLength(1);
    for (const result of joined) expect(result.error).not.toBeNull();

    stalled = false;
    const next = await lookups.run('chapter:1', readWith(patient));
    expect(next.error).toBeNull();
    expect(requests()).toHaveLength(2);
  });

  it("still ends at the caller's own signal when that comes first", async () => {
    const { url, boundedFetch } = await setUp(() => true);
    const caller = new AbortController();
    const call = boundedFetch(`${url}/rest/v1/users`, {
      signal: caller.signal,
    });
    caller.abort(new Error('caller gave up'));
    await expect(call).rejects.toThrow('caller gave up');
  });

  it('leaves Storage transfers unbounded: an upload or download takes as long as its bytes', async () => {
    const { url, boundedFetch } = await setUp(() => false, BOUND_MS * 3);
    const res = await boundedFetch(`${url}/storage/v1/object/chat/a.png`);
    expect(res.status).toBe(200);
    await res.text();
  });

  it('lets a PostgREST call that answers inside the bound through, and clears its timer', async () => {
    const { url, boundedFetch } = await setUp(() => false, 10, PATIENT_MS);
    const cleared = jest.spyOn(global, 'clearTimeout');
    const res = await boundedFetch(`${url}/rest/v1/users`);
    expect(cleared).toHaveBeenCalled();
    cleared.mockRestore();
    expect(await res.json()).toEqual([]);
  });
});
