import { Inject, Injectable } from '@nestjs/common';
import { DAILY_LIMIT_WINDOW_MS } from '#domain/constants/daily-send-limits';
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
   * learns nothing about the chapter that is there. A founder's own chapter
   * from the last day isn't marked while they are alone in it: picking it
   * again is how they get to it when the first answer never arrived (#8873,
   * `ChapterOnboardingService`).
   */
  async search(
    userId: string,
    q: string,
    university?: string,
  ): Promise<ChapterDirectorySearchRow[]> {
    const rows = await this.directoryRepo.search(q, university, SEARCH_LIMIT);
    if (rows.length === 0) return [];
    const linked = await this.directoryRepo.findLinkedIds(
      rows.map((row) => row.id),
      {
        startedBy: userId,
        since: new Date(Date.now() - DAILY_LIMIT_WINDOW_MS),
      },
    );
    return rows.map((row) => ({ ...row, on_frapp: linked.has(row.id) }));
  }
}
