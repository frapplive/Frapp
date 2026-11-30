import { ChapterGroupService, withMembers } from './chapter-group.service';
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
  let service: ChapterGroupService;

  beforeEach(() => {
    repo = createChapterGroupRepoMock();
    service = new ChapterGroupService(repo);
  });

  describe('list', () => {
    it('serves pledge classes, class years and majors with members, and never a manual group (#6293)', async () => {
      repo.findByChapter.mockResolvedValue([
        group('y', 'Class of 2027', { kind: 'class_year', class_year: 2027 }),
        group('p', 'Alpha', { kind: 'pledge_class', pledge_class_id: 'pc' }),
        group('e', 'Empty class', {
          kind: 'pledge_class',
          pledge_class_id: 'q',
        }),
        // Left by a database 20261130024358 hasn't reached yet.
        group('m', 'Third floor'),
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
        {
          chapter_id: CHAPTER,
          group_id: 'm',
          user_id: 'u1',
          kind: 'manual',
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
