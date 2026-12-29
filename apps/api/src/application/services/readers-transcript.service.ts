import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AI_MODEL_CATALOG } from '#domain/constants/ai-model-catalog';
import type { ReadersTranscriptDue } from '#domain/entities/meeting.entity';
import {
  MEETING_REPOSITORY,
  type IMeetingRepository,
} from '#domain/repositories/meeting.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import { rosterLines } from '#domain/utils/minutes-draft';
import type { MinutesPrivateOutput } from '#domain/utils/minutes-private';
import { minutesRoster } from '#domain/utils/minutes-sources';
import {
  TRANSCRIPT_PRIVATE_PROMPT_VERSION,
  buildTranscriptPrivatePrompt,
  countedTranscript,
  missedIn,
  transcriptPieces,
  transcriptStretches,
} from '#domain/utils/transcript-private';
import { isAiEnabled } from '../../config/ai-config';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { AiConsentService } from './ai/ai-consent.service';
import { AiGatewayService, type AiObjectResult } from './ai/ai-gateway.service';
import {
  AiRunFailure,
  AiRunRegistry,
  type AiRunContext,
  type AiRunHandler,
} from './ai-run-registry';
import { AiRunService } from './ai-run.service';
import { MeetingService } from './meeting.service';
import {
  PRIVATE_NAMES_READ_MAX_MS,
  readPrivateNames,
} from './private-names-read';
import { RbacService } from './rbac.service';

const TASK = 'transcript.private';
const RUN_KIND = 'readers_transcript';
/**
 * One that failed, or had nobody to read it for, is asked for again after this:
 * a day, so one that can never be made costs cents a week.
 */
const RETRY_MS = 24 * 60 * 60 * 1000;
/**
 * Asked for per sweep: two rounds of the four runs the queue does at once. It
 * is oldest first with no other order, so a draft or a recording an officer is
 * waiting on starts after a couple of minutes of these at most.
 */
const SWEEP_LIMIT = 8;

/**
 * Makes the transcript that members and Frapp Intelligence read from the whole
 * one, once minutes are posted: "two members" wherever it said who owes the
 * chapter money (#9375, `spec/behavior/meetings.md` § Retention).
 *
 * Posting asks for it at once and it takes about a minute. Until it is there,
 * readers see no transcript, and the officers who can edit the minutes see the
 * whole one, as they always do. The sweep asks for what a failure left, and
 * for minutes posted before this existed.
 */
@Injectable()
export class ReadersTranscriptService implements AiRunHandler, OnModuleInit {
  private readonly logger = new Logger(ReadersTranscriptService.name);

  readonly kind = RUN_KIND;
  readonly label = 'Preparing the transcript';
  readonly actsForMember = true;
  // For everyone who reads the minutes, not the member it reads as.
  readonly chapterUpkeep = true;
  readonly timeoutMs = PRIVATE_NAMES_READ_MAX_MS + 60 * 1000;

  constructor(
    @Inject(MEETING_REPOSITORY) private readonly meetings: IMeetingRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    private readonly consent: AiConsentService,
    private readonly rbac: RbacService,
    private readonly gateway: AiGatewayService,
    private readonly runs: AiRunService,
    private readonly registry: AiRunRegistry,
    private readonly minutes: MeetingService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
    this.minutes.onPostedMinutesSaved(async (meeting, { reason }) => {
      if (reason === 'posted' && meeting.whole_transcript) {
        await this.ask([meeting]);
      }
    });
  }

  /** Asks for every readers' transcript that is due; how many. */
  async sweep(now = new Date()): Promise<number> {
    if (!isAiEnabled()) return 0;
    const due = await this.meetings.findReadersTranscriptsDue(
      new Date(now.getTime() - RETRY_MS).toISOString(),
      SWEEP_LIMIT,
    );
    return this.ask(due, now);
  }

  private async ask(
    due: readonly ReadersTranscriptDue[],
    now = new Date(),
  ): Promise<number> {
    if (!isAiEnabled()) return 0;
    let asked = 0;
    const tried: string[] = [];
    for (const meeting of due) {
      try {
        const actingUserId = await this.readerFor(meeting);
        if (actingUserId) {
          await this.runs.enqueue({
            chapterId: meeting.chapter_id,
            kind: RUN_KIND,
            // Posted again is another transcript, so another run. So is
            // another day: one that ended while the minutes were deleted
            // would otherwise stand for them once Undo brings them back.
            dedupeKey: `${meeting.id}:${Date.parse(meeting.posted_at ?? '')}:${now.toISOString().slice(0, 10)}`,
            requestedBy: null,
            actingUserId,
            input: { meeting_id: meeting.id },
          });
          asked += 1;
        }
        tried.push(meeting.id);
      } catch (error) {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'readers-transcript-ask',
          message: `Could not ask for the readers' transcript of meeting ${meeting.id}`,
          error,
        });
      }
    }
    await this.meetings.markReadersTranscriptsTried(tried, now.toISOString());
    return asked;
  }

  /**
   * Whose yes it is read under: whoever posted the minutes, else whoever last
   * changed or started them, if they are still in the chapter and the chapter
   * still has meeting notes on. Null leaves readers without a transcript.
   */
  private async readerFor(
    meeting: ReadersTranscriptDue,
  ): Promise<string | null> {
    const { family, provider, model } = AI_MODEL_CATALOG[TASK];
    const people = new Set([
      meeting.posted_by,
      meeting.updated_by,
      meeting.created_by,
    ]);
    for (const userId of people) {
      if (!userId) continue;
      const [member, { allowed }] = await Promise.all([
        this.members.findByUserAndChapter(userId, meeting.chapter_id),
        this.consent.check({
          chapterId: meeting.chapter_id,
          actingUserId: userId,
          task: TASK,
          family,
          provider,
          model,
          promptVersion: TRANSCRIPT_PRIVATE_PROMPT_VERSION,
        }),
      ]);
      if (member && allowed) return userId;
    }
    return null;
  }

  async run({ run, input, signal }: AiRunContext) {
    const chapterId = run.chapter_id;
    const meetingId = String(input.meeting_id);
    const meeting = await this.meetings.findById(chapterId, meetingId);
    // Deleted, or already written by another try.
    if (
      !meeting?.whole_transcript ||
      !meeting.posted_at ||
      meeting.status !== 'posted' ||
      meeting.transcript
    ) {
      return;
    }
    const [members, roles] = await Promise.all([
      this.members.findChapterMemberIdentities(chapterId),
      this.rbac.findByChapter(chapterId),
    ]);
    const roster = minutesRoster(members, roles);
    const pieces = transcriptPieces(meeting.whole_transcript);
    const answers = await Promise.all(
      transcriptStretches(pieces).map((stretch) =>
        readPrivateNames(
          this.gateway,
          TASK,
          buildTranscriptPrivatePrompt(stretch, rosterLines({ roster })),
          (answer) => missedIn(stretch, answer, roster),
          signal,
          {
            chapterId,
            // The queue refuses a member-reading run without one.
            actingUserId: run.acting_user_id as string,
            runId: run.id,
            chapterUpkeep: true,
          },
        ),
      ),
    );
    const { text, hidden, leftOut } = countedTranscript(
      pieces,
      answers.map(answered),
      roster,
    );
    await this.meetings.saveReadersTranscript(
      chapterId,
      meetingId,
      meeting.posted_at,
      text,
    );
    return {
      meeting_id: meetingId,
      private_line_count: hidden,
      left_out_count: leftOut,
    };
  }
}

/** One stretch's answer. Without every one of them there is nothing to show. */
function answered(
  read: AiObjectResult<MinutesPrivateOutput>,
): MinutesPrivateOutput {
  if (read.status === 'ok') return read.value;
  if (read.status === 'unavailable') {
    const reason =
      read.reason === 'consent'
        ? 'not_permitted'
        : read.reason === 'spend_cap'
          ? 'spend_limit'
          : 'ai_unavailable';
    throw new AiRunFailure(reason, `transcript read refused: ${read.reason}`);
  }
  throw new AiRunFailure(
    'handler_failed',
    `transcript read ended: ${read.status}`,
    read.status === 'invalid_output',
  );
}
