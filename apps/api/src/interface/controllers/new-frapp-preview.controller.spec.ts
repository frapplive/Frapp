import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { NewFrappPreviewController } from './new-frapp-preview.controller';
import { NewFrappPreviewService } from '../../application/services/new-frapp-preview.service';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import type { NewFrappPreview } from '#domain/entities/new-frapp-preview.entity';
import type { INewFrappPreviewRepository } from '#domain/repositories/new-frapp-preview.repository.interface';

/**
 * The new Frapp preview switch (#6443): only an account on the allowlist can
 * see or set it. Everyone else reads it as off and not allowed, and a write is
 * refused with nothing stored, so a member can't turn the new app on for
 * themselves.
 */

const PAUL = 'user-on-allowlist';
const MEMBER = 'user-not-on-allowlist';

/** The table as the service role sees it: an update never adds a row. */
function memoryRepository(
  rows: NewFrappPreview[],
): INewFrappPreviewRepository & { rows: NewFrappPreview[] } {
  return {
    rows,
    findByUser: (userId) =>
      Promise.resolve(rows.find((row) => row.user_id === userId) ?? null),
    setSwitchedOn: (userId, switchedOn) => {
      const row = rows.find((r) => r.user_id === userId);
      if (!row) return Promise.resolve(null);
      row.switched_on = switchedOn;
      row.switched_at = '2026-12-01T12:00:00.000Z';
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
        user_id: PAUL,
        switched_on: false,
        added_at: '2026-12-01T10:00:00.000Z',
        switched_at: null,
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

  describe('an account on the allowlist', () => {
    it('sees the switch, off until it turns it on', async () => {
      await expect(controller.get(PAUL)).resolves.toEqual({
        allowed: true,
        on: false,
      });
    });

    it('turns it on and off', async () => {
      await expect(controller.set(PAUL, { on: true })).resolves.toEqual({
        allowed: true,
        on: true,
      });
      await expect(controller.get(PAUL)).resolves.toEqual({
        allowed: true,
        on: true,
      });
      await expect(controller.set(PAUL, { on: false })).resolves.toEqual({
        allowed: true,
        on: false,
      });
    });

    it('setting it to what it already is keeps when it last changed', async () => {
      await controller.set(PAUL, { on: true });
      repo.rows[0].switched_at = '2026-12-01T11:00:00.000Z';
      await expect(controller.set(PAUL, { on: true })).resolves.toEqual({
        allowed: true,
        on: true,
      });
      expect(repo.rows[0].switched_at).toBe('2026-12-01T11:00:00.000Z');
    });
  });

  describe('an account not on the allowlist', () => {
    it('can’t see the switch: it reads as not allowed and off', async () => {
      await expect(controller.get(MEMBER)).resolves.toEqual({
        allowed: false,
        on: false,
      });
    });

    it('can’t set it: the write is refused and nothing is stored', async () => {
      const refusal = controller.set(MEMBER, { on: true });
      await expect(refusal).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        controller
          .set(MEMBER, { on: true })
          .catch((error: ForbiddenException) => error.getResponse()),
      ).resolves.toEqual(
        expect.objectContaining({ code: 'new_frapp.not_allowed' }),
      );
      expect(repo.rows.map((row) => row.user_id)).toEqual([PAUL]);
      await expect(controller.get(MEMBER)).resolves.toEqual({
        allowed: false,
        on: false,
      });
    });
  });
});
