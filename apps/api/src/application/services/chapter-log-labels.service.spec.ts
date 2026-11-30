import { ChapterLogLabelService } from './chapter-log-labels.service';
import type { ChapterAuditLog } from '#domain/entities/chapter-audit-log.entity';
import { memberFixture, roleFixture } from '#test/helpers/entity-fixtures';

const CHAPTER = 'c0000000-0000-4000-8000-000000000001';
const PAUL = 'a0000000-0000-4000-8000-000000000001';
const ETHAN = 'a0000000-0000-4000-8000-000000000002';
const GONE = 'a0000000-0000-4000-8000-000000000003';
const ETHAN_MEMBER = 'b0000000-0000-4000-8000-000000000002';
const LEFT_MEMBER = 'b0000000-0000-4000-8000-000000000009';
const SOCIAL = 'd0000000-0000-4000-8000-000000000001';
const DELETED_ROLE = 'd0000000-0000-4000-8000-000000000002';

function entry(over: Partial<ChapterAuditLog>): ChapterAuditLog {
  return {
    id: 'e1',
    chapter_id: CHAPTER,
    actor_user_id: PAUL,
    action: 'chapter_profile_updated',
    target_type: 'chapter',
    target_id: CHAPTER,
    scope: 'chapter',
    diff: {},
    member_visible: true,
    created_at: '2026-11-21T14:32:00.000Z',
    ...over,
  };
}

/**
 * Logs names who or what an entry was about (#5817), old id-only rows
 * included.
 */
describe('ChapterLogLabelService', () => {
  const memberRepo = { findByChapter: jest.fn() };
  const roleRepo = { findByIds: jest.fn() };
  const userRepo = { findDisplayIdentitiesByIds: jest.fn() };
  const service = new ChapterLogLabelService(
    memberRepo as never,
    roleRepo as never,
    userRepo as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    memberRepo.findByChapter.mockResolvedValue([
      memberFixture({ id: ETHAN_MEMBER, user_id: ETHAN, chapter_id: CHAPTER }),
    ]);
    roleRepo.findByIds.mockResolvedValue([
      roleFixture({ id: SOCIAL, name: 'Social', chapter_id: CHAPTER }),
    ]);
    userRepo.findDisplayIdentitiesByIds.mockImplementation(
      async (ids: string[]) =>
        [
          { id: ETHAN, display_name: 'Ethan', avatar_url: null },
          { id: GONE, display_name: 'Former Brother', avatar_url: null },
        ].filter((u) => ids.includes(u.id)),
    );
  });

  it('names the member of an old profile edit that recorded only their member id', async () => {
    const [row] = await service.label(CHAPTER, [
      entry({
        action: 'member_profile_corrected',
        target_type: 'member',
        target_id: ETHAN_MEMBER,
        diff: { display_name: { from: 'Etan', to: 'Ethan' } },
      }),
    ]);
    expect(row.target_label).toBe('Ethan');
    expect(memberRepo.findByChapter).toHaveBeenCalledWith(CHAPTER);
  });

  it("names the member a row records by user id, without reading the chapter's members", async () => {
    const [row] = await service.label(CHAPTER, [
      entry({
        action: 'member_removed',
        target_type: 'member',
        target_id: LEFT_MEMBER,
        diff: { user_id: GONE },
      }),
    ]);
    // A removed member is off the roster, but their name is still theirs.
    expect(row.target_label).toBe('Former Brother');
    expect(memberRepo.findByChapter).not.toHaveBeenCalled();
  });

  it('names the incoming President of an old transfer from its member id', async () => {
    const [row] = await service.label(CHAPTER, [
      entry({
        action: 'presidency_transferred',
        diff: {
          president_member_id: {
            from: 'b0000000-0000-4000-8000-000000000001',
            to: ETHAN_MEMBER,
          },
        },
      }),
    ]);
    expect(row.target_label).toBe('Ethan');
  });

  it('names the role of an old join that recorded only its id, and a deleted one by its recorded name', async () => {
    const rows = await service.label(CHAPTER, [
      entry({
        action: 'role_self_joined',
        actor_user_id: ETHAN,
        target_type: 'role',
        target_id: SOCIAL,
        diff: { member_id: { from: null, to: ETHAN_MEMBER } },
      }),
      entry({
        action: 'role_self_left',
        actor_user_id: ETHAN,
        target_type: 'role',
        target_id: DELETED_ROLE,
        diff: {
          member_id: { from: ETHAN_MEMBER, to: null },
          role_name: 'Intramurals',
        },
      }),
    ]);
    expect(rows.map((r) => r.target_label)).toEqual(['Social', 'Intramurals']);
    // Only the row that recorded no name is looked up.
    expect(roleRepo.findByIds).toHaveBeenCalledWith([SOCIAL], CHAPTER);
    // A role row names no member, so no member is read.
    expect(memberRepo.findByChapter).not.toHaveBeenCalled();
  });

  it('leaves unnamed what it cannot resolve, a row about its own actor, and a settings change', async () => {
    const rows = await service.label(CHAPTER, [
      // A member who has since left: their member id resolves to no one.
      entry({
        action: 'member_profile_corrected',
        target_type: 'member',
        target_id: LEFT_MEMBER,
      }),
      // A self-rename: the phrase already says "their".
      entry({
        action: 'member_renamed',
        actor_user_id: ETHAN,
        target_type: 'member',
        target_id: ETHAN_MEMBER,
      }),
      entry({ action: 'chapter_config_updated' }),
    ]);
    expect(rows.map((r) => r.target_label)).toEqual([null, null, null]);
    expect(userRepo.findDisplayIdentitiesByIds).not.toHaveBeenCalled();
  });

  it('keeps the name a role had when the row was written, over its current one', async () => {
    // "Social" was "Intramurals" when Ethan joined it, and when it was made.
    const rows = await service.label(CHAPTER, [
      entry({
        action: 'role_self_joined',
        actor_user_id: ETHAN,
        target_type: 'role',
        target_id: SOCIAL,
        diff: {
          member_id: { from: null, to: ETHAN_MEMBER },
          role_name: 'Intramurals',
        },
      }),
      entry({
        action: 'role_created',
        target_type: 'role',
        target_id: SOCIAL,
        diff: { role: { from: null, to: { id: SOCIAL, name: 'Intramurals' } } },
      }),
    ]);
    expect(rows.map((r) => r.target_label)).toEqual([
      'Intramurals',
      'Intramurals',
    ]);
    expect(roleRepo.findByIds).not.toHaveBeenCalled();
  });

  it("doesn't read the chapter's members for a page whose member rows are about their actors", async () => {
    const rows = await service.label(CHAPTER, [
      entry({
        action: 'member_renamed',
        actor_user_id: ETHAN,
        target_type: 'member',
        target_id: ETHAN_MEMBER,
      }),
      entry({
        action: 'member_custom_fields_updated',
        actor_user_id: ETHAN,
        target_type: 'member',
        target_id: ETHAN_MEMBER,
      }),
    ]);
    expect(rows.map((r) => r.target_label)).toEqual([null, null]);
    expect(memberRepo.findByChapter).not.toHaveBeenCalled();
  });

  it('ignores a member or role of another chapter', async () => {
    memberRepo.findByChapter.mockResolvedValue([
      memberFixture({ id: ETHAN_MEMBER, user_id: ETHAN, chapter_id: 'other' }),
    ]);
    roleRepo.findByIds.mockResolvedValue([
      roleFixture({ id: SOCIAL, name: 'Social', chapter_id: 'other' }),
    ]);
    const rows = await service.label(CHAPTER, [
      entry({
        action: 'member_profile_corrected',
        target_type: 'member',
        target_id: ETHAN_MEMBER,
      }),
      entry({ action: 'role_updated', target_type: 'role', target_id: SOCIAL }),
    ]);
    expect(rows.map((r) => r.target_label)).toEqual([null, null]);
  });

  it('reads nothing for a page that names no member or role', async () => {
    const rows = await service.label(CHAPTER, [entry({})]);
    expect(rows).toEqual([expect.objectContaining({ target_label: null })]);
    expect(memberRepo.findByChapter).not.toHaveBeenCalled();
    expect(roleRepo.findByIds).not.toHaveBeenCalled();
    expect(userRepo.findDisplayIdentitiesByIds).not.toHaveBeenCalled();
  });
});
