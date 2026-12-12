import type { IInviteRepository } from '#domain/repositories/invite.repository.interface';
import type { Invite, InviteShare } from '#domain/entities/invite.entity';
import { resolveInviteToken } from './invite-token';

/** Either kind of invite token, resolved in one place (#6560). */
describe('resolveInviteToken', () => {
  const link = { id: 'inv-link', chapter_id: 'ch-1', reusable: true } as Invite;
  const copy: InviteShare = {
    id: 'share-1',
    invite_id: 'inv-link',
    chapter_id: 'ch-1',
    shared_by: 'member-7',
    token: 'share-token',
    created_at: '2026-12-01T00:00:00.000Z',
  };

  function repo({
    invite = null,
    share = null,
    parent = link,
  }: {
    invite?: Invite | null;
    share?: InviteShare | null;
    parent?: Invite | null;
  }) {
    return {
      findByToken: jest.fn().mockResolvedValue(invite),
      findShareByToken: jest.fn().mockResolvedValue(share),
      findById: jest.fn().mockResolvedValue(parent),
    } as unknown as jest.Mocked<IInviteRepository>;
  }

  it("answers an invite's own token without looking for a copy", async () => {
    const r = repo({ invite: link });
    await expect(resolveInviteToken(r, 'parent-token')).resolves.toEqual({
      invite: link,
      share: null,
    });
    expect(r.findShareByToken).not.toHaveBeenCalled();
  });

  it("opens a member's copy as its parent link", async () => {
    await expect(
      resolveInviteToken(repo({ share: copy }), 'share-token'),
    ).resolves.toEqual({ invite: link, share: copy });
  });

  it.each([
    ['an unknown token', { share: null }],
    ['a copy whose parent is gone', { share: copy, parent: null }],
    [
      'a copy whose parent is in another chapter',
      { share: copy, parent: { ...link, chapter_id: 'ch-2' } },
    ],
    [
      'a copy whose parent is not a chapter link',
      { share: copy, parent: { ...link, reusable: false } },
    ],
  ])('answers null for %s', async (_label, arranged) => {
    await expect(
      resolveInviteToken(repo(arranged), 'share-token'),
    ).resolves.toBeNull();
  });
});
