import { ChapterDirectoryService } from './chapter-directory.service';
import type {
  ChapterDirectorySearchResult,
  IChapterDirectoryRepository,
} from '#domain/repositories/chapter-directory.repository.interface';

function row(id: string): ChapterDirectorySearchResult {
  return {
    id,
    org_letters: 'ΦΓΔ',
    org_name: 'Phi Gamma Delta',
    archetype: 'ifc',
    chapter_designation: 'Tau Nu',
    university: 'State University',
    university_short: 'SU',
    founded_year: 1990,
    default_colors: {},
    website: null,
  };
}

describe('ChapterDirectoryService.search', () => {
  function serviceWith(rows: ChapterDirectorySearchResult[], linked: string[]) {
    const repo = {
      search: jest.fn().mockResolvedValue(rows),
      findLinkedIds: jest.fn().mockResolvedValue(new Set(linked)),
      findAtUniversity: jest.fn(),
      findByIds: jest.fn(),
      findLinkedChapters: jest.fn(),
      findOrgNameById: jest.fn(),
      createRequest: jest.fn(),
    } satisfies IChapterDirectoryRepository;
    return { repo, service: new ChapterDirectoryService(repo) };
  }

  it('says which rows a chapter on Frapp already links (#6562)', async () => {
    const { repo, service } = serviceWith(
      [row('dir-1'), row('dir-2')],
      ['dir-2'],
    );

    await expect(service.search('casey', 'northfield')).resolves.toEqual([
      { ...row('dir-1'), on_frapp: false },
      { ...row('dir-2'), on_frapp: true },
    ]);
    // Their own from the last day stays open to them (#8873).
    expect(repo.findLinkedIds).toHaveBeenCalledWith(['dir-1', 'dir-2'], {
      startedBy: 'casey',
      since: expect.any(Date),
    });
  });

  it('answers a boolean only, never the chapter that links the row', async () => {
    const { service } = serviceWith([row('dir-1')], ['dir-1']);

    const [result] = await service.search('casey', 'northfield');
    expect(Object.keys(result).sort()).toEqual(
      [...Object.keys(row('dir-1')), 'on_frapp'].sort(),
    );
  });

  it('reads no chapters when the search finds nothing', async () => {
    const { repo, service } = serviceWith([], []);

    await expect(service.search('casey', 'zzz')).resolves.toEqual([]);
    expect(repo.findLinkedIds).not.toHaveBeenCalled();
  });
});
