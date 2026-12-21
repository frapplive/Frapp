import { Inject, Injectable } from '@nestjs/common';
import { RUSH_CANDIDATE_REPOSITORY } from '#domain/repositories/rush-candidate.repository.interface';
import type { IRushCandidateRepository } from '#domain/repositories/rush-candidate.repository.interface';
import { ChatService } from './chat.service';
import { RushSettingsService } from './rush-settings.service';

/**
 * The interest-form card's payload: today's `kind: "rush"` card with
 * `from_interest_form`, and the name and stage only. No contact details, no
 * answers, and no adder (`spec/behavior/ifc-recruitment.md` § What a
 * submission does, 5).
 */
export interface InterestFormCardPayload {
  candidate_id: string;
  display_name: string;
  stage: string;
  bid_status: 'none';
  created_at: string;
  from_interest_form: true;
}

/** What became of one submission's card. */
export type InterestFormCardOutcome =
  /** Posted now, or already there for this prospect. */
  | { status: 'posted' }
  /** No channel is picked, it is gone, or no one is left to post as. */
  | { status: 'none' }
  /**
   * The channel stopped being private enough. `warn` is true for the one
   * submission that tells `rush:manage` holders, false after.
   */
  | { status: 'not_private'; channelName: string; warn: boolean };

/** The card's fallback text, for a build that doesn't know the payload. */
export function interestFormCardContent(displayName: string): string {
  return `${displayName} filled in the interest form`;
}

/**
 * One card per prospect: every submission asks, and chat's dedupe on
 * (channel, sender, `client_message_id`) keeps the first.
 */
export function interestFormCardKey(candidateId: string): string {
  return `interest-form:${candidateId}`;
}

/**
 * The optional card an interest-form submission posts in the chapter's card
 * channel (#5985). The channel's privacy rule is checked again here, at the
 * post, since roles and see lists change after the pick
 * (`RushSettingsService.cardChannelCheck`). Posted as the channel's reader
 * whose id sorts first, the same each time, so the dedupe holds. Throws only
 * what the caller catches: the submission never fails for it.
 */
@Injectable()
export class InterestFormCardService {
  constructor(
    @Inject(RUSH_CANDIDATE_REPOSITORY)
    private readonly candidates: IRushCandidateRepository,
    private readonly chatService: ChatService,
    private readonly settings: RushSettingsService,
  ) {}

  async post(
    chapterId: string,
    candidateId: string,
  ): Promise<InterestFormCardOutcome> {
    const check = await this.settings.cardChannelCheck(chapterId);
    if (check.status === 'none') return { status: 'none' };
    if (check.status === 'not_private') {
      const warn = await this.settings.claimCardChannelWarning(
        chapterId,
        check.channel.id,
      );
      return {
        status: 'not_private',
        channelName: check.channel.name,
        warn,
      };
    }
    const sender = [...check.readerIds].sort()[0];
    const candidate = await this.candidates.findById(candidateId, chapterId);
    if (!sender || !candidate) return { status: 'none' };
    const payload: InterestFormCardPayload = {
      candidate_id: candidate.id,
      display_name: candidate.display_name,
      stage: candidate.stage,
      bid_status: 'none',
      created_at: candidate.created_at,
      from_interest_form: true,
    };
    await this.chatService.sendMessage({
      chapter_id: chapterId,
      channel_id: check.channel.id,
      sender_id: sender,
      content: interestFormCardContent(candidate.display_name),
      kind: 'rush',
      payload: { ...payload },
      client_message_id: interestFormCardKey(candidate.id),
      system_originated: true,
    });
    return { status: 'posted' };
  }
}
