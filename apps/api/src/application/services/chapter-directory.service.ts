import { Inject, Injectable } from '@nestjs/common';
import {
  CHAPTER_DIRECTORY_REPOSITORY,
  type ChapterDirectorySearchRow,
  type IChapterDirectoryRepository,
} from '#domain/repositories/chapter-directory.repository.interface';

const SEARCH_LIMIT = 20;

@Injectable()
export class ChapterDirectoryService {
  constructor(
    @Inject(CHAPTER_DIRECTORY_REPOSITORY)
    private readonly directoryRepo: IChapterDirectoryRepository,
  ) {}

  /**
   * The rows, each saying whether a chapter on Frapp already links it
   * (`on_frapp`, Cutover 4.4, #6562): Find your chapter marks those "Already
   * on Frapp" so nobody founds a second copy. A boolean only, so a search
   * learns nothing about the chapter that is there.
   */
  async search(
    q: string,
    university?: string,
  ): Promise<ChapterDirectorySearchRow[]> {
    const rows = await this.directoryRepo.search(q, university, SEARCH_LIMIT);
    if (rows.length === 0) return [];
    const linked = await this.directoryRepo.findLinkedIds(
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({ ...row, on_frapp: linked.has(row.id) }));
  }
}
