import { Inject, Injectable } from '@nestjs/common';
import { addIsoDays } from '@repo/formatting';
import { ServerError } from '#domain/errors/domain-error';
import {
  LAKE_STATE_REPOSITORY,
  type ILakeStateRepository,
} from '#domain/repositories/lake-state.repository.interface';
import {
  RECORDING_RULES_REPOSITORY,
  type IRecordingRulesRepository,
} from '#domain/repositories/recording-rules.repository.interface';
import { teamAccountEmails } from '../../config/frapp-team-config';
import {
  pseudonymizeChapterId,
  pseudonymizeUserId,
} from '../../infrastructure/observability/pseudonyms';
import {
  writeNightRow,
  type NightRow,
} from '../../infrastructure/observability/rows';
import { ReportedCron } from './reported-cron.decorator';

/** Every night counts this many past weeks again, because what is deleted or taken back stops counting. */
const WEEKS_BACK = 8;

/** Without the salt nothing has a code, and an id never leaves in its place. */
function made(code: string | undefined): string {
  if (code) return code;
  throw new ServerError('ANALYTICS_HMAC_SALT is not set');
}

async function writeAll(rows: NightRow[]): Promise<void> {
  for (const row of rows) await writeNightRow(row);
}

/**
 * Every night, writes how each chapter stands, what its people did week by
 * week, and the code of every account deleted since, as rows for the lake
 * (`lake/README.md`). A row's id says only its night and what it is about, and
 * the lake keeps the first it gets. So copies of the API that tick together,
 * and a night's later runs, add only the rows that aren't there yet, and a
 * night can hold rows of two counts.
 */
@Injectable()
export class LakeStateService {
  constructor(
    @Inject(LAKE_STATE_REPOSITORY) private readonly lake: ILakeStateRepository,
    @Inject(RECORDING_RULES_REPOSITORY)
    private readonly rules: IRecordingRulesRepository,
  ) {}

  /**
   * After midnight in New York all year, and the same day there as in UTC,
   * which the lake files rows under. The nightly backup (06:30) comes first,
   * and of the other jobs here only those of every minute start at this one.
   * A deploy that cuts a run off reports nothing, so two more follow, and add
   * whatever that one didn't write.
   */
  @ReportedCron('22 8-10 * * *')
  async handleLakeState(): Promise<void> {
    const at = new Date().toISOString();
    const night = at.slice(0, 10);
    const team = await this.rules.findUserIds(teamAccountEmails());
    const state = await this.lake.readState([...team]);
    // Before the weeks are asked for: a count that fails must not keep the rows
    // of someone who deleted their account.
    await writeAll(
      state.deleted.map((userId) => {
        const person = made(pseudonymizeUserId(userId));
        const id = `forget:${night}:${person}`;
        return { id, at, kind: 'forget', name: 'account', person };
      }),
    );

    const weeks = await this.lake.readWeeks(
      addIsoDays(night, -7 * WEEKS_BACK),
      [...team],
    );
    const chapters = state.chapters.map(
      ({ id: chapterId, ...facts }): NightRow => {
        const chapter = made(pseudonymizeChapterId(chapterId));
        const id = `state:${night}:${chapter}`;
        return { id, at, kind: 'state', name: 'chapter', chapter, facts };
      },
    );
    const chapterWeeks = weeks.map(({ chapter_id, week, kinds }): NightRow => {
      const chapter = made(pseudonymizeChapterId(chapter_id));
      const id = `state:${night}:${chapter}:${week}`;
      const facts = {
        week,
        kinds: Object.entries(kinds).map(([kind, acts]) => ({ kind, ...acts })),
      };
      return { id, at, kind: 'state', name: 'chapter-week', chapter, facts };
    });
    // Written last: the lake uses a night only when it holds this many `state`
    // rows. It keeps no `forget` row, so those aren't counted.
    const last: NightRow = {
      id: `state:${night}:whole`,
      at,
      kind: 'state',
      name: 'night',
      facts: {
        rows: chapters.length + chapterWeeks.length,
        team_left_out: team.size > 0,
      },
    };
    await writeAll([...chapters, ...chapterWeeks, last]);
  }
}
