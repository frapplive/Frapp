import { Injectable } from '@nestjs/common';
import { ASK_STREAM_VERSION } from '@repo/validation';
import {
  AskHistoryService,
  type AskHistoryOutcome,
} from './ask-history.service';
import type { AskSourcesRead } from './ask-history-reads';
import { AskService, type AskInput, type AskTurnEvent } from './ask.service';

export interface AskConversationInput extends AskInput {
  /**
   * The client can show a proposal card, so a request to do something may
   * end in one. False for every build that only knows answers.
   */
  actions: boolean;
  /**
   * The client also draws the cards an answer comes with
   * (`AskAnswer.proposals`). Read with `actions`, by the tool loop only.
   */
  answerCards?: boolean;
  /**
   * The client draws ten cards and the event shapes of #6099
   * (`card_shapes`). Read with `answerCards`.
   */
  cardShapes?: boolean;
  /** The client draws edits to an existing event (`card_edits`, #7997). */
  cardEdits?: boolean;
  /**
   * Save the turn to the member's History (#7363): `conversationId` is the
   * chat to add it to, or null to start one. Left out, nothing is saved,
   * which is every build from before History.
   */
  save?: { conversationId: string | null };
}

/**
 * What one turn of the conversation yields: Ask's own stream events, or, in
 * place of an answer, the proposal the member's words asked for.
 */
export type AskConversationEvent = AskTurnEvent;

/**
 * What a turn's last event saves to History: an answer that was shown, or
 * the card in its place. Null for every other event, and for an answer that
 * could not be given (`unavailable`).
 */
function historyOutcome(event: AskConversationEvent): AskHistoryOutcome | null {
  if (event.type === 'act') {
    return {
      card: {
        status: event.outcome.status,
        suggestion_id:
          event.outcome.status === 'proposed'
            ? event.outcome.suggestion.id
            : null,
      },
    };
  }
  if (event.type === 'done' && event.answer.status !== 'unavailable') {
    return { answer: event.answer };
  }
  return null;
}

/**
 * One conversation (`spec/behavior/ai.md` § Threads): the member
 * types one thing in one place, and Frapp either answers it or proposes a
 * card, without the member choosing a mode first.
 *
 * One model does both, through Ask's tool loop (#4899): beside its reads it
 * is offered the cards this member may have Frapp propose, so a request can
 * rest on what it read ("a task for each action item in the minutes"). That
 * is the change to C5 Paul approved on 2026-11-13: the model that reads may
 * also propose. What holds in its place is in `AgentProposeTool`: a card
 * changes nothing, only the asker can open it, and Confirm checks their
 * permission again. A client that did not send `actions` is offered no card
 * at all.
 */
@Injectable()
export class AskConversationService {
  constructor(
    private readonly askService: AskService,
    private readonly history: AskHistoryService,
  ) {}

  /**
   * One turn. For a request that asked to save, a turn that ends in an
   * answer or a card is saved to the member's History before that last
   * event goes out, and a `conversation` event naming the chat goes just
   * ahead of it. A turn that failed or was unavailable is not saved, and a
   * turn that could not be saved still ends as it would have.
   */
  async *converse(
    input: AskConversationInput,
    now: Date = new Date(),
  ): AsyncGenerator<AskConversationEvent, void, void> {
    const keep = input.save;
    if (!keep) {
      yield* this.turn(input, now);
      return;
    }
    let read: AskSourcesRead = { authorIds: [], reads: [] };
    const turn = this.turn(
      {
        ...input,
        onSourcesRead: (heard) => {
          read = heard;
          input.onSourcesRead?.(heard);
        },
      },
      now,
    );
    for await (const event of turn) {
      const outcome = historyOutcome(event);
      if (outcome !== null) {
        const saved = await this.history.save({
          owner: { userId: input.userId, chapterId: input.chapterId },
          conversationId: keep.conversationId,
          question: input.question,
          outcome,
          // A card holds no answer to take out when an author stops sharing
          // chat, so its turn names none.
          chatAuthorIds: 'card' in outcome ? [] : read.authorIds,
          reads: read.reads,
          ...(read.attached ? { attached: read.attached } : {}),
          ...(input.photoPaths?.length ? { photos: input.photoPaths } : {}),
          // Earlier answers' words went with the question (#7369).
          leansOn: (input.history ?? []).some(
            (turn) => turn.answer.trim() !== '',
          ),
          now,
        });
        if (saved) {
          yield {
            v: ASK_STREAM_VERSION,
            type: 'conversation',
            id: saved.id,
            title: saved.title,
          };
        }
      }
      yield event;
    }
  }

  /**
   * The turn itself. A client that draws cards (`actions`) is offered them,
   * in the shapes it says it can draw; any other client only ever gets an
   * answer.
   */
  private turn(
    input: AskConversationInput,
    now: Date,
  ): AsyncGenerator<AskConversationEvent, void, void> {
    if (!input.actions) return this.askService.ask(input, now);
    return this.askService.ask(
      {
        ...input,
        cards: input.answerCards === true ? 'many' : 'one',
        cardShapes: input.answerCards === true && input.cardShapes === true,
        cardEdits:
          input.answerCards === true &&
          input.cardShapes === true &&
          input.cardEdits === true,
      },
      now,
    );
  }
}
