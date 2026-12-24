import {
  CHAPTER_MEMBER_VIEW_FIELDS,
  chatOnlyView,
  toChapterMemberView,
} from './chapter-member-view';
import type { Chapter } from '#domain/entities/chapter.entity';
import { chapterFixture } from '#test/helpers/entity-fixtures';

/**
 * A chapter row as `select('*')` actually returns it — every column populated,
 * including the ones a member must never see. The point of the fixture is that
 * it is *complete*: a projection test against a sparse row proves nothing,
 * because the fields it should drop would be absent anyway.
 */
function fullChapterRow(): Chapter {
  return chapterFixture({
    name: 'Alpha Beta',
    stripe_customer_id: 'cus_SENSITIVE',
    subscription_status: 'past_due',
    subscription_id: 'sub_SENSITIVE',
    past_due_since: '2026-08-01T00:00:00.000Z',
    last_stripe_webhook_at: '2026-08-02T00:00:00.000Z',
    accent_color: '#8B0000',
    logo_path: 'chapters/ch-1/branding/logo.png',
    donation_url: 'https://example.test/give',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-08-01T00:00:00.000Z',
    org_archetype: 'fraternity',
    kind: 'chapter',
    council_type: null,
    recruitment_model: null,
    enabled_modules: { chat: true, dues: false },
    vocabulary: { member: 'brother' },
    branding: { greek_letters: 'ΑΒ' },
    theme_palette: { 'accent-text': '#B00020' },
    theme_palette_engine_version: 1,
    directory_id: 'dir-1',
    beta_config: { enabled: true, style: 'loud' },
    legal_accepted_at: '2026-01-01T00:00:00.000Z',
    legal_policy_version: '2026-01-01',
    legal_accepted_by: 'user-legal-signer',
    analytics_opt_out: false,
    needs_president: false,
    nicknames_enabled: true,
  });
}

describe('toChapterMemberView', () => {
  describe('AC #2 — billing identifiers never reach a member-permissioned route', () => {
    it.each(['stripe_customer_id', 'subscription_id'])('omits %s', (field) => {
      const view = toChapterMemberView(fullChapterRow());

      expect(view).not.toHaveProperty(field);
    });

    it('leaves no trace of the identifiers anywhere in the payload', () => {
      // Guards against a future field that embeds them (a `billing` blob, a
      // debug echo). `toHaveProperty` would miss that; a serialized scan does
      // not.
      const serialized = JSON.stringify(toChapterMemberView(fullChapterRow()));

      expect(serialized).not.toContain('cus_SENSITIVE');
      expect(serialized).not.toContain('sub_SENSITIVE');
    });
  });

  describe('internal and legal columns', () => {
    it.each([
      'last_stripe_webhook_at',
      'legal_accepted_at',
      'legal_policy_version',
      'legal_accepted_by',
      'beta_config',
      'directory_id',
      'theme_palette_engine_version',
    ])('omits %s', (field) => {
      expect(toChapterMemberView(fullChapterRow())).not.toHaveProperty(field);
    });
  });

  describe('AC #3 — the entitlement mirror cannot be broken silently', () => {
    /*
     * These two assertions are the whole reason this file exists. Installed
     * builds work out the subscription gate from both fields, and fail OPEN
     * on a missing `past_due_since` — so dropping either one throws nothing,
     * breaks no type, and leaves them offering writes the server refuses.
     * If you are here because one of these failed: you removed a field the
     * client depends on, and the failure is the design working.
     */
    it('keeps subscription_status', () => {
      expect(toChapterMemberView(fullChapterRow()).subscription_status).toBe(
        'past_due',
      );
    });

    it('keeps past_due_since', () => {
      expect(toChapterMemberView(fullChapterRow()).past_due_since).toBe(
        '2026-08-01T00:00:00.000Z',
      );
    });

    it('preserves a null past_due_since rather than dropping the key', () => {
      // `'past_due_since' in view` is what distinguishes "not past due" from
      // "the server stopped sending it".
      const view = toChapterMemberView({
        ...fullChapterRow(),
        past_due_since: null,
      });

      expect(view).toHaveProperty('past_due_since');
      expect(view.past_due_since).toBeNull();
    });
  });

  describe('chat_only (#8877)', () => {
    const view = (overrides: Partial<Chapter>) =>
      toChapterMemberView({ ...fullChapterRow(), ...overrides });

    it('is off while everything works, a declined card included', () => {
      expect(view({ subscription_status: 'active' })).toMatchObject({
        chat_only: false,
        chat_only_since: null,
      });
      expect(
        view({
          subscription_status: 'past_due',
          past_due_since: new Date().toISOString(),
        }),
      ).toMatchObject({ chat_only: false, chat_only_since: null });
    });

    it('names the last day everything worked once it is on', () => {
      expect(
        view({
          subscription_status: 'canceled',
          past_due_since: null,
          subscription_ends_at: '2027-11-01T04:00:00.000Z',
        }),
      ).toMatchObject({ chat_only: true, chat_only_since: '2027-10-31' });
      // 30 days that ended with no card: the last whole one.
      const owes = {
        subscription_status: 'past_due' as const,
        first_charge_pending: true,
        past_due_since: '2026-11-10T11:00:00.000Z',
      };
      expect(view({ ...owes, billing_start: 'new' })).toMatchObject({
        chat_only: true,
        chat_only_since: '2026-11-09',
      });
      // Three more days: the day they ran out, as the notice said.
      expect(view({ ...owes, billing_start: 'founding' })).toMatchObject({
        chat_only: true,
        chat_only_since: '2026-11-13',
      });
    });

    it('says when a chapter on its summer off is back', () => {
      const june = new Date('2028-06-20T12:00:00.000Z');
      const off = {
        ...fullChapterRow(),
        subscription_status: 'active' as const,
        summer_off_from: '2028-06-01T10:00:00.000Z',
        subscription_ends_at: null,
      };
      expect(chatOnlyView(off, june)).toEqual({
        chat_only: true,
        chat_only_since: '2028-05-31',
        chat_only_until: '2028-08-01',
      });
      // Canceled meanwhile, it isn't.
      expect(
        chatOnlyView(
          { ...off, subscription_ends_at: '2028-08-01T10:00:00.000Z' },
          june,
        ).chat_only_until,
      ).toBeNull();
      expect(
        chatOnlyView(off, new Date('2028-08-01T10:00:00.000Z')).chat_only,
      ).toBe(false);
    });
  });

  describe('AC #4 — a new column is not exposed by default', () => {
    it('drops a column the projection has never heard of', () => {
      // Simulates the next migration adding a private column. The allowlist is
      // iterated, not subtracted from, so this passes without anyone editing
      // this file — which is the property under test.
      const withNewColumn = {
        ...fullChapterRow(),
        internal_risk_score: 'DO_NOT_SHIP',
      } as unknown as Chapter;

      const view = toChapterMemberView(withNewColumn);

      expect(view).not.toHaveProperty('internal_risk_score');
      expect(JSON.stringify(view)).not.toContain('DO_NOT_SHIP');
    });

    it('emits nothing outside the declared allowlist', () => {
      const view = toChapterMemberView(fullChapterRow());

      expect(Object.keys(view).sort()).toEqual(
        [
          ...CHAPTER_MEMBER_VIEW_FIELDS,
          'chat_only',
          'chat_only_since',
          'chat_only_until',
        ].sort(),
      );
    });
  });

  describe('member-facing fields the shell renders from', () => {
    it('keeps identity, branding and config columns', () => {
      const view = toChapterMemberView(fullChapterRow());

      expect(view).toMatchObject({
        id: 'ch-1',
        name: 'Alpha Beta',
        university: 'State U',
        accent_color: '#8B0000',
        donation_url: 'https://example.test/give',
        org_archetype: 'fraternity',
        enabled_modules: { chat: true, dues: false },
        vocabulary: { member: 'brother' },
        branding: { greek_letters: 'ΑΒ' },
        theme_palette: { 'accent-text': '#B00020' },
        analytics_opt_out: false,
      });
    });

    it('leaves an absent optional key absent instead of setting it undefined', () => {
      // Narrower repository projections select only some columns;
      // materialising `vocabulary: undefined` would flip `'vocabulary' in
      // chapter` for downstream readers.
      const sparse = chapterFixture({
        name: 'Alpha Beta',
        subscription_status: 'active',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      });

      const view = toChapterMemberView(sparse);

      expect(view).not.toHaveProperty('vocabulary');
      expect(view).not.toHaveProperty('enabled_modules');
      expect(view.subscription_status).toBe('active');
    });
  });
});
