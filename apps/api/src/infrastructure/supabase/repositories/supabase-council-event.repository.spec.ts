import { SupabaseCouncilEventRepository } from './supabase-council-event.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for council events (#8909). `findById`, `findByScreenKey` and
 * `checkIn` serve a scan, which names no tenant by design: the code or the key
 * was checked first. `removeTyped`, `counts` and `sheet` are keyed by an event
 * the service read for its council.
 */
const event = (id: string, councilId: string) => ({
  id,
  council_id: councilId,
  name: 'Risk round table',
  starts_at: '2027-02-02T00:00:00Z',
  ends_at: '2027-02-02T01:00:00Z',
  chapter_ids: null,
  need_kind: 'number',
  need_value: 8,
  need_roles: [],
  check_in_until: LATER,
});

const COUNCIL = { council_events: 'council_id' };

function council() {
  const harness = createTenantHarness({
    tables: {
      council_events: [
        event('event-a', CHAPTER_A),
        event('event-b', CHAPTER_B),
      ],
    },
    tenantColumns: COUNCIL,
  });
  return {
    harness,
    repo: new SupabaseCouncilEventRepository(harness.client),
  };
}

const LATER = '2099-01-20T00:00:00Z';

const pick = (chapterId: string) => ({
  id: `pick-${chapterId}`,
  event_id: 'event-1',
  chapter_id: chapterId,
  user_id: 'user-1',
  picked_by: 'officer',
  cant: false,
  created_at: '2027-01-20T00:00:00Z',
});

function chapter() {
  const harness = createTenantHarness({
    tables: { council_event_going: [pick(CHAPTER_A), pick(CHAPTER_B)] },
    rpc: {
      chapter_council_events: { data: [] },
      council_role_holders: { data: [] },
      set_chapter_council_role: { data: null },
    },
    rpcChapterArg: 'p_chapter_id',
  });
  return {
    harness,
    repo: new SupabaseCouncilEventRepository(harness.client),
  };
}

describe("a council's events", () => {
  it('lists its own', async () => {
    const { harness, repo } = council();
    const found = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findByCouncil(CHAPTER_A),
    );
    expect(found.map((row) => row.id)).toEqual(['event-a']);
  });

  it.each<
    [
      string,
      (repo: SupabaseCouncilEventRepository, id: string) => Promise<boolean>,
    ]
  >([
    [
      'findForCouncil',
      async (repo, id) => !!(await repo.findForCouncil(CHAPTER_A, id)),
    ],
    [
      'update',
      async (repo, id) => !!(await repo.update(CHAPTER_A, id, { name: 'New' })),
    ],
    [
      'extendOpenCheckIn',
      async (repo, id) =>
        !!(await repo.extendOpenCheckIn(CHAPTER_A, id, LATER)),
    ],
    ['delete', (repo, id) => repo.delete(CHAPTER_A, id)],
  ])("%s takes its own event, never another council's", async (_, call) => {
    const { harness, repo } = council();
    const run = (id: string) =>
      harness.expectTenantScoped(CHAPTER_A, () => call(repo, id));
    await expect(run('event-b')).resolves.toBe(false);
    await expect(run('event-a')).resolves.toBe(true);
  });
});

describe("a chapter's side", () => {
  it('reads who it picked', async () => {
    const { harness, repo } = chapter();
    const found = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.going(CHAPTER_A, 'event-1'),
    );
    expect(found).toHaveLength(1);
  });

  it.each<[string, (repo: SupabaseCouncilEventRepository) => Promise<unknown>]>(
    [
      ['addGoing', (r) => r.addGoing(CHAPTER_A, 'event-1', ['user-2'], 'me')],
      ['removeGoing', (r) => r.removeGoing(CHAPTER_A, 'event-1', 'user-1')],
      ['setCant', (r) => r.setCant(CHAPTER_A, 'event-1', 'user-1', true)],
      ['findForChapter', (r) => r.findForChapter(CHAPTER_A, 'user-1')],
      ['roleHolders', (r) => r.roleHolders(CHAPTER_A, ['President'])],
      [
        'setRoleHolder',
        (r) => r.setRoleHolder(CHAPTER_A, 'Social chair', 'user-1', 'me'),
      ],
    ],
  )('%s stays in the chapter', async (_, call) => {
    const { harness, repo } = chapter();
    await harness.expectTenantScoped(CHAPTER_A, () => call(repo));
  });
});

describe('a typed name', () => {
  it('comes off the sheet, and a scan by someone on Frapp stays', async () => {
    const harness = createTenantHarness({
      tables: {
        council_event_check_ins: [
          { id: 'typed', chapter_id: CHAPTER_A, event_id: 'e', user_id: null },
          { id: 'scan', chapter_id: CHAPTER_B, event_id: 'e', user_id: 'u' },
        ],
      },
      collisionExempt: { council_event_check_ins: ['user_id'] },
    });
    const repo = new SupabaseCouncilEventRepository(harness.client);
    await expect(repo.removeTyped('e', 'scan')).resolves.toBe(false);
    await expect(repo.removeTyped('other', 'typed')).resolves.toBe(false);
    await expect(repo.removeTyped('e', 'typed')).resolves.toBe(true);
  });
});
