import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { NewFrappPreviewController } from './new-frapp-preview.controller';
import { NewFrappPreviewService } from '../../application/services/new-frapp-preview.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import type { NewFrappPreview } from '#domain/entities/new-frapp-preview.entity';
import type { INewFrappPreviewRepository } from '#domain/repositories/new-frapp-preview.repository.interface';

/**
 * The new Frapp preview switch (#6443). Since 2026-12-10 every signed-in
 * account sees it and can go back and forth (Paul: gather feedback before the
 * flip). An account that never pressed it has no row and reads as off.
 */

const TESTER = 'user-with-a-row';
const MEMBER = 'user-without-a-row';

/** The table as the service role sees it: a write adds the row if missing. */
function memoryRepository(
  rows: NewFrappPreview[],
): INewFrappPreviewRepository & { rows: NewFrappPreview[] } {
  return {
    rows,
    findByUser: (userId) =>
      Promise.resolve(rows.find((row) => row.user_id === userId) ?? null),
    setSwitchedOn: (userId, switchedOn) => {
      let row = rows.find((r) => r.user_id === userId);
      if (!row) {
        row = {
          user_id: userId,
          switched_on: false,
          added_at: '2026-12-10T05:00:00.000Z',
          switched_at: null,
          notice_seen_at: null,
        };
        rows.push(row);
      }
      row.switched_on = switchedOn;
      row.switched_at = '2026-12-10T12:00:00.000Z';
      return Promise.resolve({ ...row });
    },
    markNoticeSeen: (userId) => {
      let row = rows.find((r) => r.user_id === userId);
      if (!row) {
        row = {
          user_id: userId,
          switched_on: false,
          added_at: '2026-12-10T05:00:00.000Z',
          switched_at: null,
          notice_seen_at: null,
        };
        rows.push(row);
      }
      row.notice_seen_at = '2026-12-10T13:00:00.000Z';
      return Promise.resolve({ ...row });
    },
  };
}

describe('NewFrappPreviewController (#6443)', () => {
  let repo: ReturnType<typeof memoryRepository>;
  let controller: NewFrappPreviewController;

  beforeEach(() => {
    repo = memoryRepository([
      {
        user_id: TESTER,
        switched_on: false,
        added_at: '2026-12-01T10:00:00.000Z',
        switched_at: null,
        notice_seen_at: null,
      },
    ]);
    controller = new NewFrappPreviewController(
      new NewFrappPreviewService(repo),
    );
  });

  it('needs a signed-in account on every route', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, NewFrappPreviewController),
    ).toContain(SupabaseAuthGuard);
  });

  describe('an account with a row', () => {
    it('sees the switch, off until it turns it on', async () => {
      await expect(controller.get(TESTER)).resolves.toEqual({
        allowed: true,
        on: false,
        notice_seen: false,
      });
    });

    it('turns it on and off', async () => {
      await expect(controller.set(TESTER, { on: true })).resolves.toEqual({
        allowed: true,
        on: true,
        notice_seen: false,
      });
      await expect(controller.get(TESTER)).resolves.toEqual({
        allowed: true,
        on: true,
        notice_seen: false,
      });
      await expect(controller.set(TESTER, { on: false })).resolves.toEqual({
        allowed: true,
        on: false,
        notice_seen: false,
      });
    });

    it('setting it to what it already is keeps when it last changed', async () => {
      await controller.set(TESTER, { on: true });
      repo.rows[0].switched_at = '2026-12-01T11:00:00.000Z';
      await expect(controller.set(TESTER, { on: true })).resolves.toEqual({
        allowed: true,
        on: true,
        notice_seen: false,
      });
      expect(repo.rows[0].switched_at).toBe('2026-12-01T11:00:00.000Z');
    });
  });

  describe('an account that never pressed it', () => {
    it('sees the switch, off', async () => {
      await expect(controller.get(MEMBER)).resolves.toEqual({
        allowed: true,
        on: false,
        notice_seen: false,
      });
    });

    it('turns it on: its row is added, and it can turn it back off', async () => {
      await expect(controller.set(MEMBER, { on: true })).resolves.toEqual({
        allowed: true,
        on: true,
        notice_seen: false,
      });
      expect(repo.rows.map((row) => row.user_id)).toEqual([TESTER, MEMBER]);
      await expect(controller.get(MEMBER)).resolves.toEqual({
        allowed: true,
        on: true,
        notice_seen: false,
      });
      await expect(controller.set(MEMBER, { on: false })).resolves.toEqual({
        allowed: true,
        on: false,
        notice_seen: false,
      });
    });

    it('turning it off writes nothing: no row is added', async () => {
      const setSwitchedOn = jest.spyOn(repo, 'setSwitchedOn');
      await expect(controller.set(MEMBER, { on: false })).resolves.toEqual({
        allowed: true,
        on: false,
        notice_seen: false,
      });
      expect(setSwitchedOn).not.toHaveBeenCalled();
      expect(repo.rows.map((row) => row.user_id)).toEqual([TESTER]);
    });
  });

  describe('the first-time notice (#6484)', () => {
    it('is unseen until marked, then seen, and marking never changes the switch', async () => {
      await controller.set(TESTER, { on: true });
      await expect(
        controller.set(TESTER, { notice_seen: true }),
      ).resolves.toEqual({ allowed: true, on: true, notice_seen: true });
      await expect(controller.get(TESTER)).resolves.toEqual({
        allowed: true,
        on: true,
        notice_seen: true,
      });
      expect(repo.rows[0].switched_on).toBe(true);
    });

    it('stays seen after the switch goes off and on again', async () => {
      await controller.set(TESTER, { on: true, notice_seen: true });
      await controller.set(TESTER, { on: false });
      await expect(controller.set(TESTER, { on: true })).resolves.toEqual({
        allowed: true,
        on: true,
        notice_seen: true,
      });
    });

    it('a second mark keeps the first one’s time', async () => {
      await controller.set(TESTER, { notice_seen: true });
      repo.rows[0].notice_seen_at = '2026-12-10T08:00:00.000Z';
      const markNoticeSeen = jest.spyOn(repo, 'markNoticeSeen');
      await controller.set(TESTER, { notice_seen: true });
      expect(markNoticeSeen).not.toHaveBeenCalled();
      expect(repo.rows[0].notice_seen_at).toBe('2026-12-10T08:00:00.000Z');
    });

    it('an account with no row reads it unseen; marking adds its row, switched off', async () => {
      await expect(controller.get(MEMBER)).resolves.toEqual({
        allowed: true,
        on: false,
        notice_seen: false,
      });
      await expect(
        controller.set(MEMBER, { notice_seen: true }),
      ).resolves.toEqual({ allowed: true, on: false, notice_seen: true });
    });
  });
});
