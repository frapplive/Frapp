import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';

/** Every method a jest mock; reads answer "no groups" until a test says otherwise. */
export type ChapterGroupRepoMock = {
  [K in keyof IChapterGroupRepository]: jest.Mock;
};

/** A group repository with no groups (#4076), for services that read them. */
export function createChapterGroupRepoMock(): ChapterGroupRepoMock {
  return {
    findByChapter: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockResolvedValue(null),
    findById: jest.fn().mockResolvedValue(null),
    findMemberships: jest.fn().mockResolvedValue([]),
    findMemberIds: jest.fn().mockResolvedValue([]),
    findGroupIdsForUser: jest.fn().mockResolvedValue([]),
    isNamedOnChannelList: jest.fn().mockResolvedValue(false),
  };
}
