import { GoneError } from '#domain/errors/domain-error';
import { ChatBookmarkController } from './chat-bookmark.controller';

const MESSAGE = '00000000-0000-4000-8000-000000000001';

/**
 * The retired `/v1/bookmarks` routes, kept only for the mobile builds already
 * in the stores (Paul, 2026-12-18, #8308).
 */
describe('ChatBookmarkController (retired)', () => {
  const controller = new ChatBookmarkController();

  it('lists nothing', () => {
    expect(controller.listBookmarks()).toEqual([]);
  });

  it('refuses a new save rather than pretending it was kept', () => {
    expect(() => controller.bookmarkMessage(MESSAGE)).toThrow(GoneError);
  });

  it('lets an old build clear a save', () => {
    expect(controller.unbookmarkMessage(MESSAGE)).toBeUndefined();
  });
});
