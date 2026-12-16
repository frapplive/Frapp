import type { FrappSupabaseClient } from './database.types';
import {
  SESSION_ALIVE_FOR_MS,
  forgetAllSessions,
  forgetSession,
  sessionIsAlive,
} from './session-alive';

const SESSION = '0b6a3f2c-9d41-4e8a-b7c5-1f2e3d4c5b6a';

/** A client whose `member_session_alive` answers as the case says, counted. */
function client(answer: () => Promise<boolean>) {
  const rpc = jest.fn(async () => ({ data: await answer(), error: null }));
  return { supabase: { rpc } as unknown as FrappSupabaseClient, rpc };
}

describe('sessionIsAlive (#6564)', () => {
  let clock: number;
  const now = () => clock;

  beforeEach(() => {
    clock = 1_000_000;
    forgetAllSessions();
  });

  it('trusts a live answer for a while, then asks again', async () => {
    const { supabase, rpc } = client(async () => true);
    await expect(sessionIsAlive(supabase, SESSION, now)).resolves.toBe(true);
    clock += SESSION_ALIVE_FOR_MS - 1;
    await expect(sessionIsAlive(supabase, SESSION, now)).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    clock += 2;
    await sessionIsAlive(supabase, SESSION, now);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('asks again at once after this process signs the session out', async () => {
    let live = true;
    const { supabase, rpc } = client(async () => live);
    await sessionIsAlive(supabase, SESSION, now);
    live = false;
    forgetSession(SESSION, now);
    await expect(sessionIsAlive(supabase, SESSION, now)).resolves.toBe(false);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('does not let a lookup begun before the sign-out put the session back', async () => {
    let answer!: (live: boolean) => void;
    const { supabase } = client(
      () => new Promise<boolean>((resolve) => (answer = resolve)),
    );
    const pending = sessionIsAlive(supabase, SESSION, now);
    // Let the lookup start.
    await new Promise((resolve) => setImmediate(resolve));
    clock += 10;
    forgetSession(SESSION, now);
    // The lookup read the session before the delete landed.
    answer(true);
    await expect(pending).resolves.toBe(false);

    // And nothing was remembered: the next read asks again.
    const after = client(async () => false);
    await expect(sessionIsAlive(after.supabase, SESSION, now)).resolves.toBe(
      false,
    );
    expect(after.rpc).toHaveBeenCalledTimes(1);
  });
});
