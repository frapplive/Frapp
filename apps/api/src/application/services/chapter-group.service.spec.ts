import { GoneException } from '@nestjs/common';
import {
  ChapterGroupService,
  GROUPS_GONE,
  withMembers,
} from './chapter-group.service';
import type { ChapterAuditLogService } from './chapter-audit-log.service';
import type { ChapterGroup } from '#domain/entities/chapter-group.entity';
import {
  createChapterGroupRepoMock,
  type ChapterGroupRepoMock,
} from '#test/helpers/chapter-group-repo.mock';

const CHAPTER = 'ch-1';

function group(
  id: string,
  name: string,
  extra: Partial<ChapterGroup> = {},
): ChapterGroup {
  return {
    id,
    chapter_id: CHAPTER,
    kind: 'manual',
    name,
    color: null,
    mentionable: true,
    pledge_class_id: null,
    class_year: null,
    major_key: null,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    ...extra,
  };
}

describe('ChapterGroupService (#4076)', () => {
  let repo: ChapterGroupRepoMock;
  let audit: { record: jest.Mock };
  let service: ChapterGroupService;

  beforeEach(() => {
    repo = createChapterGroupRepoMock();
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    service = new ChapterGroupService(
      repo,
      audit as unknown as ChapterAuditLogService,
    );
  });

  // #6317: the ping switch (and color) of a pledge class, class year or
  // major, which lost its screen with the Groups tab.
  describe('update', () => {
    const major = group('m', 'Economics', { kind: 'major', major_key: 'eco' });

    it('switches the ping, audits it, and answers with the members', async () => {
      repo.findById.mockResolvedValue(major);
      repo.update.mockResolvedValue({ ...major, mentionable: false });
      repo.findMemberIds.mockResolvedValue(['u1']);

      const saved = await service.update('m', CHAPTER, 'actor', {
        mentionable: false,
      });

      expect(repo.update).toHaveBeenCalledWith('m', CHAPTER, {
        mentionable: false,
      });
      expect(saved).toMatchObject({ mentionable: false, member_ids: ['u1'] });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'chapter_group_updated',
          targetId: 'm',
          diff: { mentionable: { from: true, to: false } },
        }),
      );
    });

    it('writes nothing for no change, the same name sent back included', async () => {
      repo.findById.mockResolvedValue(major);

      await service.update('m', CHAPTER, 'actor', {
        name: ' Economics ',
        mentionable: true,
      });

      expect(repo.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('answers 410 for a new name, and for a group it does not have (a manual one)', async () => {
      repo.findById.mockResolvedValue(major);
      await expect(
        service.update('m', CHAPTER, 'actor', { name: 'Econ' }),
      ).rejects.toThrow(GoneException);

      repo.findById.mockResolvedValue(null);
      await expect(
        service.update('x', CHAPTER, 'actor', { mentionable: false }),
      ).rejects.toThrow(GROUPS_GONE);
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('serves pledge classes, class years and majors with members, leaving out one nobody is in', async () => {
      repo.findByChapter.mockResolvedValue([
        group('y', 'Class of 2027', { kind: 'class_year', class_year: 2027 }),
        group('p', 'Alpha', { kind: 'pledge_class', pledge_class_id: 'pc' }),
        group('e', 'Empty class', {
          kind: 'pledge_class',
          pledge_class_id: 'q',
        }),
      ]);
      repo.findMemberships.mockResolvedValue([
        {
          chapter_id: CHAPTER,
          group_id: 'y',
          user_id: 'u2',
          kind: 'class_year',
        },
        {
          chapter_id: CHAPTER,
          group_id: 'p',
          user_id: 'u1',
          kind: 'pledge_class',
        },
      ]);

      const list = await service.list(CHAPTER);

      expect(list.map((g) => [g.id, g.member_ids])).toEqual([
        ['p', ['u1']],
        ['y', ['u2']],
      ]);
    });
  });
});

describe('withMembers', () => {
  it('orders class years by year', () => {
    const views = withMembers(
      [
        group('b', 'Class of 2028', { kind: 'class_year', class_year: 2028 }),
        group('a', 'Class of 2026', { kind: 'class_year', class_year: 2026 }),
      ],
      [],
    );
    expect(views.map((v) => v.id)).toEqual(['a', 'b']);
  });

  it('puts majors after class years, alphabetically (#5778)', () => {
    const views = withMembers(
      [
        group('m2', 'Music', { kind: 'major', major_key: 'music' }),
        group('m1', 'Computer Science', {
          kind: 'major',
          major_key: 'computer science',
        }),
        group('y', 'Class of 2027', { kind: 'class_year', class_year: 2027 }),
      ],
      [],
    );
    expect(views.map((v) => v.id)).toEqual(['y', 'm1', 'm2']);
  });
});
