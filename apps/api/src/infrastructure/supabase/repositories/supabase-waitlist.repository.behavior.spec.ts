import { SupabaseWaitlistRepository } from './supabase-waitlist.repository';
import type { FrappSupabaseClient } from '../database.types';

/**
 * A stand-in for the few PostgREST chains the repository uses, over one
 * in-memory table. `email` is unique, as `waitlist_signups_email_key` makes
 * it, and a duplicate insert answers Postgres's 23505.
 */
type Row = {
  id: string;
  email: string;
  school: string | null;
  organization: string | null;
  site_version: string;
  edit_token_hash: string;
  rejoin_token_hash: string | null;
  confirmation_sent_at: string | null;
};

function fakeClient(rows: Row[]) {
  let next = rows.length + 1;
  const from = () => {
    let op: 'insert' | 'update' | 'select' = 'select';
    let values: Record<string, unknown> = {};
    const filters: ((row: Row) => boolean)[] = [];
    const run = () => {
      if (op === 'insert') {
        if (rows.some((r) => r.email === values.email)) {
          return { data: null, error: { code: '23505', message: 'dup' } };
        }
        const row = {
          id: `row-${next++}`,
          school: null,
          organization: null,
          rejoin_token_hash: null,
          confirmation_sent_at: null,
          ...values,
        } as Row;
        rows.push(row);
        return { data: [row], error: null };
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'update') for (const r of hit) Object.assign(r, values);
      return { data: hit, error: null };
    };
    const chain = {
      insert(v: Record<string, unknown>) {
        op = 'insert';
        values = v;
        return chain;
      },
      update(v: Record<string, unknown>) {
        op = 'update';
        values = v;
        return chain;
      },
      select() {
        return chain;
      },
      eq(column: keyof Row, value: unknown) {
        filters.push((r) => r[column] === value);
        return chain;
      },
      or(expression: string) {
        const wanted = expression
          .split(',')
          .map((part) => part.split('.eq.') as [keyof Row, string]);
        filters.push((r) => wanted.some(([c, v]) => r[c] === v));
        return chain;
      },
      single() {
        const { data, error } = run();
        return Promise.resolve(
          error ? { data: null, error } : { data: data[0], error: null },
        );
      },
      maybeSingle() {
        const { data } = run();
        return Promise.resolve({ data: data![0] ?? null, error: null });
      },
      then(resolve: (value: unknown) => unknown) {
        return Promise.resolve(run()).then(resolve);
      },
    };
    return chain;
  };
  return { from } as unknown as FrappSupabaseClient;
}

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

describe('SupabaseWaitlistRepository', () => {
  it('adds a new address with its token as the edit token', async () => {
    const rows: Row[] = [];
    const repo = new SupabaseWaitlistRepository(fakeClient(rows));
    await expect(
      repo.join({ email: 'a@example.com', siteVersion: 'v1', tokenHash: A }),
    ).resolves.toEqual({ id: 'row-1', created: true });
    expect(rows[0]).toMatchObject({
      email: 'a@example.com',
      site_version: 'v1',
      edit_token_hash: A,
      rejoin_token_hash: null,
    });
  });

  it('keeps the first join and stores a rejoin token for an address already on the list', async () => {
    const rows: Row[] = [];
    const repo = new SupabaseWaitlistRepository(fakeClient(rows));
    await repo.join({
      email: 'a@example.com',
      siteVersion: 'v1',
      tokenHash: A,
    });
    await expect(
      repo.join({ email: 'a@example.com', siteVersion: 'v2', tokenHash: B }),
    ).resolves.toEqual({ id: 'row-1', created: false });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      site_version: 'v1',
      edit_token_hash: A,
      rejoin_token_hash: B,
    });
  });

  it('lets the first token set and clear details, and leaves out what the patch leaves out', async () => {
    const rows: Row[] = [];
    const repo = new SupabaseWaitlistRepository(fakeClient(rows));
    await repo.join({
      email: 'a@example.com',
      siteVersion: 'v1',
      tokenHash: A,
    });
    await expect(repo.saveDetails(A, { school: 'Iowa' })).resolves.toBe(true);
    await repo.saveDetails(A, { organization: 'Example chapter' });
    expect(rows[0]).toMatchObject({
      school: 'Iowa',
      organization: 'Example chapter',
    });
    await repo.saveDetails(A, { school: null });
    expect(rows[0]).toMatchObject({
      school: null,
      organization: 'Example chapter',
    });
  });

  it('lets a rejoin token fill only empty details, never change or clear one', async () => {
    const rows: Row[] = [];
    const repo = new SupabaseWaitlistRepository(fakeClient(rows));
    await repo.join({
      email: 'a@example.com',
      siteVersion: 'v1',
      tokenHash: A,
    });
    await repo.saveDetails(A, { school: 'Iowa' });
    await repo.join({
      email: 'a@example.com',
      siteVersion: 'v1',
      tokenHash: B,
    });
    await expect(
      repo.saveDetails(B, { school: 'Elsewhere', organization: 'Example' }),
    ).resolves.toBe(true);
    expect(rows[0]).toMatchObject({ school: 'Iowa', organization: 'Example' });
    await repo.saveDetails(B, { organization: null });
    expect(rows[0].organization).toBe('Example');
    // The first visitor's token still works after a rejoin.
    await repo.saveDetails(A, { school: 'Iowa State' });
    expect(rows[0].school).toBe('Iowa State');
  });

  it('answers false for a token no row holds', async () => {
    const repo = new SupabaseWaitlistRepository(fakeClient([]));
    await expect(repo.saveDetails(C, { school: 'X' })).resolves.toBe(false);
  });
});
