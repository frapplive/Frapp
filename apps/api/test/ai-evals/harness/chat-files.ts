import type {
  CatchUpFileMessageRow,
  CatchUpMessageRow,
  IChatCatchUpRepository,
} from '#domain/repositories/chat-catch-up.repository.interface';

/**
 * The two reads of files posted in chat, over messages held in memory: a
 * name is matched the way the database matches it, one of the words anywhere
 * in it, newest message first. Every match is given, so none is ever cut.
 */
export function chatFileReads(
  chapterId: string,
  rows: readonly (CatchUpMessageRow & {
    channel_id: string;
    files?: readonly string[];
  })[],
): Pick<IChatCatchUpRepository, 'findFileMessages' | 'fileNames'> {
  const filed = rows
    .map((row): CatchUpFileMessageRow => ({
      ...row,
      files: [...(row.files ?? [])],
    }))
    .filter((row) => row.files.length > 0);
  return {
    findFileMessages: (input) =>
      Promise.resolve({
        messages: filed
          .filter(
            (row) =>
              input.chapterId === chapterId &&
              input.channelIds.includes(row.channel_id),
          )
          .map((row) => ({
            ...row,
            files: row.files.filter(
              (name) =>
                input.words.length === 0 ||
                input.words.some((word) => name.toLowerCase().includes(word)),
            ),
          }))
          .filter((row) => row.files.length > 0)
          .sort((a, b) => b.created_at.localeCompare(a.created_at)),
        cut: false,
      }),
    fileNames: (input) =>
      Promise.resolve(
        new Map(
          filed
            .filter(
              (row) =>
                input.chapterId === chapterId &&
                input.messageIds.includes(row.id),
            )
            .map((row) => [row.id, row.files]),
        ),
      ),
  };
}
