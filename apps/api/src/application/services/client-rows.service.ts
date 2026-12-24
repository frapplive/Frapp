import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { clientRow, type Row } from '@repo/observability';
import { UnavailableError } from '#domain/errors/domain-error';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import { writeRows } from '../../infrastructure/observability/rows';

/** The oldest a row can be: the seven days a device keeps one, and a day over. */
const OLDEST_MS = 8 * 24 * 60 * 60 * 1000;
/** How far off a device's clock looks when only the post was slow to arrive. */
const TRAVEL_MS = 60_000;

/**
 * Rows the web and the phone recorded, checked and written beside the API's
 * own. The person is the session's; a chapter counts only when they are in it;
 * a row that can't be read is dropped alone, so one bad row never costs the
 * rest (`spec/behavior/observability.md` § Records).
 */
@Injectable()
export class ClientRowsService {
  constructor(
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
  ) {}

  /**
   * Writes them, or asks for them again later. `sentAt` is the device's clock
   * as they left it: a clock that is wrong is put right by its difference to
   * ours.
   */
  async take(
    userId: string,
    sent: readonly unknown[],
    sentAt: string,
    seen: Pick<Row, 'app' | 'platform'>,
  ): Promise<void> {
    const now = Date.now();
    const off = now - Date.parse(sentAt);
    const behind = off >= 0 && off <= TRAVEL_MS ? 0 : off;
    const memberships = await this.members.findByUser(userId);
    const chapters = new Set(memberships.map((member) => member.chapter_id));
    const entries = sent.flatMap((raw) => {
      const row = clientRow(raw);
      if (!row) return [];
      const { chapter, quiet, ...said } = row;
      const chapterId = chapter?.toLowerCase();
      if (chapterId && !chapters.has(chapterId)) return [];
      const at = Date.parse(said.at) + behind;
      const possible = at <= now && at > now - OLDEST_MS;
      return [
        {
          row: {
            ...said,
            // One sent twice counts once, and nobody can take another's place.
            id: createHash('sha256')
              .update(`${userId}|${said.id}`)
              .digest('hex')
              .slice(0, 32),
            at: new Date(possible ? at : now).toISOString(),
            ...seen,
          },
          who: { userId, chapterId, quiet },
        },
      ];
    });
    if (!(await writeRows(entries))) {
      throw new UnavailableError('Not recorded yet. Send it again.');
    }
  }
}
