import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import {
  RECORDING_RULES_REPOSITORY,
  type IRecordingRulesRepository,
} from '#domain/repositories/recording-rules.repository.interface';
import { teamAccountEmails } from '../../config/frapp-team-config';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  setRecordingRules,
  type RecordingRules,
} from '../../infrastructure/observability/rows';
import { ReportedCron } from './reported-cron.decorator';

/**
 * Keeps who turned recording off, and who is on the team, in memory
 * (`rows.ts`), so no request pays a read to ask. A load that fails keeps the
 * last answer: a database outage is when rows matter.
 */
@Injectable()
export class RecordingRulesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RecordingRulesService.name);
  /** Loads begun, and the newest whose answer is in use. */
  private begun = 0;
  private inUse = 0;

  constructor(
    @Inject(RECORDING_RULES_REPOSITORY)
    private readonly repository: IRecordingRulesRepository,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const team = await this.load();
      if (team.size === 0) {
        this.logger.warn(
          'TEAM_ACCOUNT_EMAILS names no account, so no row says who it is about.',
        );
      }
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'recording-rules-load',
        message: 'Who turned recording off could not be read at boot',
        error,
      });
    }
  }

  @ReportedCron(CronExpression.EVERY_MINUTE, { keepWhenMoved: true })
  async handleRecordingRulesLoad(): Promise<void> {
    await this.load();
  }

  /**
   * After a chapter's own save, before it is answered, so the choice holds from
   * then on. When it can't be read, rows name no chapter and nobody until the
   * next load can. Never throws: the choice is already saved.
   */
  async reload(): Promise<void> {
    const load = ++this.begun;
    try {
      await this.load(load);
    } catch (error) {
      this.use(load, undefined);
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'recording-rules-reload',
        message: 'Who turned recording off could not be read after a save',
        error,
      });
    }
  }

  private async load(load = ++this.begun): Promise<ReadonlySet<string>> {
    const [off, team] = await Promise.all([
      this.repository.findOff(),
      this.repository.findUserIds(teamAccountEmails()),
    ]);
    this.use(load, { off, team });
    return team;
  }

  /** A load that began before the one in use read an older answer. */
  private use(load: number, rules: RecordingRules | undefined): void {
    if (load < this.inUse) return;
    this.inUse = load;
    setRecordingRules(rules);
  }
}
