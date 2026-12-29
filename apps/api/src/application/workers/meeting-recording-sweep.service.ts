import { Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import { MeetingRecordingService } from '../services/meeting-recording.service';
import { MeetingService } from '../services/meeting.service';

/**
 * Keeps meeting audio from outliving its use (`spec/behavior/meetings.md`
 * § Uploading a recording). The transcription deletes its own file when it
 * ends; these are for everything that didn't end that way.
 *
 * The audio sweeps run whether or not the server has AI: audio and transcripts stored
 * while it was on still go after it is turned off. A failure is reported by
 * `@ReportedCron` and the next tick tries again.
 */
@Injectable()
export class MeetingRecordingSweepService {
  private readonly logger = new Logger(MeetingRecordingSweepService.name);

  constructor(
    private readonly recordings: MeetingRecordingService,
    private readonly meetings: MeetingService,
  ) {}

  /**
   * Minutes recorded with no meeting and linked to one since: the members it
   * invites are told once Undo has passed (`meetings.md` § Recording notice).
   * Not kept on a chapter's old copy, since it messages members.
   */
  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleLinkedMinutesNotices(): Promise<void> {
    await this.meetings.settleLinks();
  }

  /**
   * Deleted minutes whose Undo has passed: what was held of them goes, then
   * their stored files. Before the audio sweep, which leaves a recording Undo
   * could still bring back.
   */
  @ReportedCron(CronExpression.EVERY_10_MINUTES)
  async handleDeletedMinutesSettling(): Promise<void> {
    await this.meetings.settleDeleted();
  }

  /**
   * Abandoned uploads, transcriptions whose run died, and any file in the
   * bucket that no recording names any more (its minutes were posted or
   * deleted, or its uploader's account was).
   */
  @ReportedCron(CronExpression.EVERY_30_MINUTES)
  async handleMeetingAudioSweep(): Promise<void> {
    const deleted = await this.recordings.sweepAudio();
    if (deleted > 0) {
      this.logger.log(`Deleted ${deleted} leftover meeting audio files`);
    }
  }

  /** Recordings and transcripts 30 days after upload, like the notes. */
  @ReportedCron(CronExpression.EVERY_DAY_AT_4AM)
  async handleMeetingRecordingRetentionSweep(): Promise<void> {
    const deleted = await this.recordings.deleteExpired();
    if (deleted > 0) {
      this.logger.log(`Deleted ${deleted} expired meeting recordings`);
    }
  }
}
