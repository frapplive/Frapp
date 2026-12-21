import { Inject, Injectable } from '@nestjs/common';
import { RUSH_CANDIDATE_REPOSITORY } from '#domain/repositories/rush-candidate.repository.interface';
import type { IRushCandidateRepository } from '#domain/repositories/rush-candidate.repository.interface';
import { CHAT_MESSAGE_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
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
  /** No channel is picked, it is gone, or the candidate is. */
  | { status: 'none' }
  /** The channel stopped being private enough; nothing was posted. */
  | { status: 'not_private'; channelId: string; channelName: string };

/**
 * The PNM typed the name, so it can never form a mention: every `@` becomes
 * a full-width one (U+FF20), which reads the same and matches no mention
 * syntax, in the server's cards or a client's chips.
 */
function inert(text: string): string {
  return text.replace(/@/g, '\uFF20');
}

/** The card's fallback text, for a build that doesn't know the payload. */
export function interestFormCardContent(displayName: string): string {
  return `${inert(displayName)} filled in the interest form`;
}

/**
 * One card per prospect: every submission asks, and the dedupe on (channel,
 * sender, `client_message_id`) keeps the first. The sender is always the
 * system, and a namesake link rewrites the key with the card's candidate
 * (`interest_form_cards_follow_candidate`), so a repeat submission after a
 * link finds the card too.
 */
export function interestFormCardKey(candidateId: string): string {
  return `interest-form:${candidateId}`;
}

/**
 * The optional card an interest-form submission posts in the chapter's card
 * channel (#5985). The channel's privacy rule is checked again here, at the
 * post, since roles and see lists change after the pick
 * (`RushSettingsService.cardChannelCheck`).
 *
 * **Posted by the system, written straight to the table.** It comes from
 * the form, not from a member, so it is drawn as Frapp's (`SYSTEM_SENDER_ID`),
 * as the poll and Ask notices are. Written past `ChatService.sendMessage`, as
 * those are: that path refuses the system as a poster, would resolve
 * mentions in the PNM's own text with a member's authority, and refuses a
 * member a channel's post list or a mute keeps out. Throws only what the
 * caller catches: the submission never fails for it.
 */
@Injectable()
export class InterestFormCardService {
  constructor(
    @Inject(RUSH_CANDIDATE_REPOSITORY)
    private readonly candidates: IRushCandidateRepository,
    @Inject(CHAT_MESSAGE_REPOSITORY)
    private readonly messages: IChatMessageRepository,
    private readonly settings: RushSettingsService,
  ) {}

  async post(
    chapterId: string,
    candidateId: string,
  ): Promise<InterestFormCardOutcome> {
    const check = await this.settings.cardChannelCheck(chapterId);
    if (check.status === 'none') return { status: 'none' };
    if (check.status === 'not_private') {
      return {
        status: 'not_private',
        channelId: check.channel.id,
        channelName: check.channel.name,
      };
    }
    const candidate = await this.candidates.findById(candidateId, chapterId);
    if (!candidate) return { status: 'none' };
    const payload: InterestFormCardPayload = {
      candidate_id: candidate.id,
      display_name: candidate.display_name,
      stage: candidate.stage,
      bid_status: 'none',
      created_at: candidate.created_at,
      from_interest_form: true,
    };
    await this.messages.insertIdempotent({
      channel_id: check.channel.id,
      sender_id: SYSTEM_SENDER_ID,
      type: 'TEXT',
      kind: 'rush',
      content: interestFormCardContent(candidate.display_name),
      payload: { ...payload },
      client_message_id: interestFormCardKey(candidate.id),
    });
    return { status: 'posted' };
  }

  /**
   * Marks the "no longer private enough" notice as due for this channel.
   * True for the one caller that should send it; that caller releases the
   * mark when the notice doesn't go out ({@link releaseWarning}), so a
   * failed or unread notice is tried again on the next submission.
   */
  claimWarning(chapterId: string, channelId: string): Promise<boolean> {
    return this.settings.claimCardChannelWarning(chapterId, channelId);
  }

  releaseWarning(chapterId: string, channelId: string): Promise<void> {
    return this.settings.releaseCardChannelWarning(chapterId, channelId);
  }
}
