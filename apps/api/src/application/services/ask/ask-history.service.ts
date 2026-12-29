import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  ASK_HISTORY_KEEP_DAYS,
  ASK_HISTORY_MADE,
  askHistoryMadeKind,
  askHistoryTitle,
  askSourceTarget,
  type AskHistoryMade,
  type AskAnswer,
  type AskConversation,
  type AskConversationCard,
  type AskConversationListItem,
  type AskConversationSummary,
  type AskConversationTurn,
  type AskAttachedShown,
} from '@repo/validation';
import type {
  AskConversationRow,
  AskConversationTurnRow,
} from '#domain/entities/ask-history.entity';
import {
  ASK_HISTORY_REPOSITORY,
  type AskConversationOwner,
  type IAskHistoryRepository,
} from '#domain/repositories/ask-history.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import { openAiText, sealAiText } from '#domain/utils/ai-text-cipher';
import { aiStoredTextKeyRing } from '../../../config/ai-stored-text-config';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { AiConsentService } from '../ai/ai-consent.service';
import {
  AskHistoryAccessService,
  type AskHistoryCheck,
} from './ask-history-access.service';
import { AskPhotosService } from './ask-photos.service';
import {
  readOfAttached,
  readsOfOldAnswer,
  type AskHistoryRead,
} from './ask-history-reads';
import { NotFoundError, ServerError } from '#domain/errors/domain-error';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Turns the consent sweep reads at a time. */
const SWEEP_PAGE = 500;

/** What one saved turn holds, before it is sealed. */
export interface AskHistoryTurnRecord {
  question: string;
  answer: AskAnswer | null;
  card: AskConversationCard | null;
  removed: boolean;
  /**
   * Everything the answer was given, cited or not (#7425): what each open
   * checks again as the owner. Absent on turns saved before it was kept,
   * which are checked by the sources they cite (`readsOfOldAnswer`).
   */
  reads?: AskHistoryRead[];
  /** The records attached to the question, as its chips named them. */
  attached?: AskAttachedShown[];
  /**
   * The photos attached to the question, by upload path (#8327). The
   * member's own, so they stay when the answer is taken out.
   */
  photos?: string[];
}

/** How a finished turn ended: an answer, or a card in its place. */
export type AskHistoryOutcome =
  { answer: AskAnswer } | { card: AskConversationCard };

/** The chat a turn was saved in, as the stream's `conversation` event says. */
export interface AskSavedConversation {
  id: string;
  title: string;
}

/**
 * The contexts a chat's sealed text is bound to: its owner, and which part
 * it is, so a name can't be opened as a turn or another member's text as
 * this member's.
 */
export function askHistoryTitleContext(userId: string): string {
  return `ask-history:${userId}:title`;
}
export function askHistoryTurnContext(userId: string): string {
  return `ask-history:${userId}:turn`;
}

/** Chats last opened at or before this are gone. */
function askHistoryCutoff(now: Date): Date {
  return new Date(now.getTime() - ASK_HISTORY_KEEP_DAYS * DAY_MS);
}

/**
 * The cards a turn ended in or came with, by suggestion id: the card in the
 * answer's place, or the cards under the answer (`AskAnswer.proposals`).
 */
function turnSuggestionIds(outcome: AskHistoryOutcome): string[] {
  if ('card' in outcome) {
    return outcome.card.suggestion_id ? [outcome.card.suggestion_id] : [];
  }
  return [...(outcome.answer.proposals ?? [])];
}

function notFound(): NotFoundError {
  return new NotFoundError({
    code: 'ai.ask.conversation.not_found',
    message: 'That thread is no longer here.',
  });
}

/**
 * The answer as it was shown, without what is live only: the report receipt
 * (a member reports from the live answer), contact cards (never kept, as
 * `AskAnswer.contacts` says), card notes ("a card read back later has
 * none") and the ask id (its thumbs belong to the live turn).
 */
function keptAnswer(answer: AskAnswer): AskAnswer {
  return {
    ...answer,
    saved: false,
    report_receipt: null,
    contacts: null,
    proposal_notes: null,
    ask_id: null,
  };
}

/**
 * An answer taken out: because it read channel messages whose author no
 * longer shares them with AI (`ai.md` § Chat as a source), or because its
 * owner can no longer open something it read (#7425). The question stays,
 * and so do the ids of any cards it came with. The answer's words, its
 * quotes, its names, its links and every source go: a private document's title is
 * itself content. What is left names nothing it read.
 */
function takenOut(record: AskHistoryTurnRecord): AskHistoryTurnRecord {
  return {
    question: record.question,
    answer:
      record.answer === null
        ? null
        : {
            ...record.answer,
            text: '',
            citations: [],
            sources: [],
            entities: null,
            own_words: null,
            links: null,
            link_task: null,
          },
    card: record.card,
    removed: true,
    reads: [],
    // A record's name is content too, and goes with the answer.
    ...(record.photos?.length ? { photos: record.photos } : {}),
  };
}

/**
 * A saved answer with each reply's thread on its source, so the reply opens
 * in its thread (`AskSourceTarget`). An answer saved before the thread was
 * kept gets it here, for this reading alone.
 */
function inThreads(
  record: AskHistoryTurnRecord,
  threadRoots: ReadonlyMap<string, string>,
): AskHistoryTurnRecord {
  if (!record.answer || threadRoots.size === 0) return record;
  const sources = record.answer.sources.map((source) => {
    const target = askSourceTarget(source);
    if (target?.type !== 'message') return source;
    const thread_root_id = threadRoots.get(target.message_id);
    return thread_root_id
      ? { ...source, target: { ...target, thread_root_id } }
      : source;
  });
  return { ...record, answer: { ...record.answer, sources } };
}

/** A card's turn without the names of what was attached to its question. */
function withoutChips(record: AskHistoryTurnRecord): AskHistoryTurnRecord {
  const kept = { ...record };
  delete kept.attached;
  return kept;
}

/**
 * Ask History (#7363, #7364; Paul's picks on #4704, 2026-11-22;
 * `spec/behavior/ai.md` § Threads and § Stored AI text).
 *
 * A member's chats with Frapp, kept so they can come back to them on any
 * device. Only that member reads them, through these routes: every read and
 * write is keyed by the owner, and the tables have no client policy.
 * Everything is sealed with `AI_STORED_TEXT_KEY`, bound to the owner;
 * without the key nothing is saved and nothing can be read.
 *
 * A chat goes:
 * - **90 days after it was last opened** (asking in it counts): reads stop
 *   serving it at once, and the hourly sweep deletes it.
 * - **when the member deletes it**, or all of them in the chapter;
 * - **when the member answers No on the AI sheet**: every chat, in every
 *   chapter (the listener below);
 * - **when the member leaves the chapter or deletes their account**: a
 *   cascade from their membership row.
 *
 * An answer that read another member's channel messages is taken out when
 * that author stops sharing with AI: at once on their No (the listener),
 * and within the hour for every other change (a new sheet version, a deleted
 * account, the chapter's chat switch), by the sweep, which checks each
 * turn's authors as the chat index's reconcile does.
 */
@Injectable()
export class AskHistoryService implements OnModuleInit {
  private readonly logger = new Logger(AskHistoryService.name);

  constructor(
    @Inject(ASK_HISTORY_REPOSITORY)
    private readonly store: IAskHistoryRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    private readonly consent: AiConsentService,
    private readonly access: AskHistoryAccessService,
    private readonly photos: AskPhotosService,
  ) {}

  onModuleInit(): void {
    // A No on the AI sheet takes the member's chats with it, and their words
    // out of everyone else's. Safe to run twice, as the consent service
    // requires.
    this.consent.onConsentWithdrawn(async (userId) => {
      await this.photos.removing({ userId }, () =>
        this.store.deleteConversationsByUser(userId),
      );
      await this.takeOutAuthor(userId);
    });
  }

  /**
   * Saves one finished turn in the member's chat: `conversationId`'s when it
   * is still theirs, otherwise a new one named from the question. Returns the
   * chat, or null when nothing was saved. Never throws: a turn that could not
   * be saved still reaches the member. A failure is reported without any of
   * the text.
   */
  async save(input: {
    owner: AskConversationOwner;
    conversationId: string | null;
    question: string;
    outcome: AskHistoryOutcome;
    chatAuthorIds: readonly string[];
    /** What the answer read (`AskSourcesRead.reads`). */
    reads: readonly AskHistoryRead[];
    /** The records attached to the question (`AskSourcesRead.attached`). */
    attached?: readonly AskAttachedShown[];
    /** The question's photos, by upload path, kept with the chat (#8327). */
    photos?: readonly string[];
    /**
     * The question was sent with earlier answers' words (`history`), so its
     * answer may restate them. It is then kept as having read what those
     * answers read, and is taken out with them when the member loses it.
     */
    leansOn?: boolean;
    now: Date;
  }): Promise<AskSavedConversation | null> {
    try {
      const ring = aiStoredTextKeyRing();
      if (ring === null) return null;
      const { owner, now } = input;
      let conversation =
        input.conversationId === null
          ? null
          : await this.store.findConversation(
              input.conversationId,
              owner,
              askHistoryCutoff(now),
            );
      let title: string | null = conversation
        ? this.openTitle(conversation)
        : null;
      if (conversation && title === null) {
        // A chat whose name no longer opens (its key retired) no longer
        // lists or opens either: the turn starts a new one, as for a chat
        // that is gone.
        conversation = null;
      }
      if (!conversation || title === null) {
        // Asked in a chat deleted or swept since (on another device, say):
        // the turn starts a new one.
        const member = await this.members.findByUserAndChapter(
          owner.userId,
          owner.chapterId,
        );
        if (!member) return null;
        title = askHistoryTitle(input.question);
        conversation = await this.store.createConversation({
          owner,
          memberId: member.id,
          sealedTitle: sealAiText(
            ring,
            title,
            askHistoryTitleContext(owner.userId),
          ),
          now,
        });
        if (!conversation) return null;
      }
      const inherited =
        input.leansOn === true && 'answer' in input.outcome
          ? await this.readsOfCarried(conversation.id)
          : [];
      const record: AskHistoryTurnRecord = {
        question: input.question,
        answer:
          'answer' in input.outcome ? keptAnswer(input.outcome.answer) : null,
        card: 'card' in input.outcome ? input.outcome.card : null,
        removed: false,
        reads: [...input.reads, ...inherited],
        ...(input.attached?.length ? { attached: [...input.attached] } : {}),
        ...(input.photos?.length ? { photos: [...input.photos] } : {}),
      };
      const saved = await this.store.appendTurn({
        conversation,
        sealed: sealAiText(
          ring,
          JSON.stringify(record),
          askHistoryTurnContext(owner.userId),
        ),
        chatAuthorIds: input.chatAuthorIds,
        suggestionIds: turnSuggestionIds(input.outcome),
        now,
      });
      if (!saved) return null;
      if (input.photos?.length) {
        await this.photos.keep(owner, conversation.id, input.photos);
      }
      // A No on the AI sheet while the answer was being written has already
      // deleted this member's chats; this turn landed after. Read their
      // answer again and take it back out.
      if (!(await this.stillAgrees(owner.userId))) {
        await this.store.deleteConversationsByUser(owner.userId);
        return null;
      }
      // Likewise an author whose messages it read and who said No while it
      // was written: their listener ran before this turn existed.
      if (input.chatAuthorIds.length > 0) {
        const yes = await this.consent.chatAuthorsWhoSaidYes(
          owner.chapterId,
          input.chatAuthorIds,
        );
        for (const author of input.chatAuthorIds) {
          if (!yes.has(author)) await this.takeOutAuthor(author);
        }
      }
      return { id: conversation.id, title };
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-history-save',
        message: 'Ask History: a turn could not be saved',
        // A database or cipher error; neither carries the text.
        error,
      });
      return null;
    }
  }

  /**
   * What the chat's earlier answers read, for those a client carries forward
   * as `history` (`askHistory`: answered, and not from chat; an answer taken
   * out is carried as nothing). A follow-up that may restate them is kept
   * with these reads too, so the check on open takes it out with them
   * (#7369). Chat is never carried, so no author is added.
   */
  private async readsOfCarried(
    conversationId: string,
  ): Promise<AskHistoryRead[]> {
    const reads: AskHistoryRead[] = [];
    for (const row of await this.store.listTurns(conversationId)) {
      const record = this.openTurn(row);
      const answer = record?.answer;
      if (!record || record.removed || !answer) continue;
      if (answer.status !== 'answered' || answer.read_chat === true) continue;
      if (answer.sources.some((source) => source.kind === 'chat')) continue;
      reads.push(...(record.reads ?? readsOfOldAnswer(answer, false)));
    }
    return reads;
  }

  /** The member's chats in this chapter, newest opened first. */
  async list(
    owner: AskConversationOwner,
    now: Date,
  ): Promise<AskConversationListItem[]> {
    const ring = aiStoredTextKeyRing();
    if (ring === null) return [];
    const rows = await this.store.listConversations(
      owner,
      askHistoryCutoff(now),
    );
    const opened = rows.flatMap((row) => {
      const summary = this.summary(row);
      return summary ? [summary] : [];
    });
    if (opened.length === 0) return [];
    const tallies = await this.store.tallyConversations(
      opened.map((summary) => summary.id),
    );
    const made = await this.madeKinds(
      owner.chapterId,
      [...tallies.values()].flatMap((tally) => tally.suggestionIds),
    );
    return opened.map((summary) => {
      const tally = tallies.get(summary.id);
      const kinds = new Set<AskHistoryMade>();
      for (const id of tally?.suggestionIds ?? []) {
        const kind = made.get(id);
        if (kind) kinds.add(kind);
      }
      return {
        ...summary,
        questions: tally?.questions ?? 0,
        made: ASK_HISTORY_MADE.filter((kind) => kinds.has(kind)),
      };
    });
  }

  /**
   * Which of these cards became a real record, by kind (#7369): read live,
   * so a card dismissed, expired or still waiting makes nothing.
   */
  private async madeKinds(
    chapterId: string,
    suggestionIds: readonly string[],
  ): Promise<Map<string, AskHistoryMade>> {
    const made = new Map<string, AskHistoryMade>();
    if (suggestionIds.length === 0) return made;
    const outcomes = await this.store.findSuggestionOutcomes(
      chapterId,
      suggestionIds,
    );
    for (const outcome of outcomes) {
      if (outcome.status !== 'accepted') continue;
      const kind = askHistoryMadeKind(outcome.kind);
      if (kind) made.set(outcome.id, kind);
    }
    return made;
  }

  /**
   * One chat with its turns. Opening it restarts its 90 days.
   *
   * Each answer is checked again first, as its owner now (#7425,
   * `AskHistoryAccessService`): one that read something they can no longer
   * open is taken out for good, as a consent take-out is. One whose check
   * could not be read is withheld from this response only, and saved as it
   * was, so a broken check neither serves the words nor erases them. A turn
   * that ended in a card has no answer to take out, so only the names of the
   * records attached to it are checked, and go the same way (#8548).
   * `enabledModules` is the chapter's, as `ChapterGuard` read them.
   */
  async read(
    id: string,
    owner: AskConversationOwner,
    now: Date,
    enabledModules: Record<string, boolean> | null,
  ): Promise<AskConversation> {
    const ring = aiStoredTextKeyRing();
    if (ring === null) throw notFound();
    const row = await this.store.findConversation(
      id,
      owner,
      askHistoryCutoff(now),
    );
    const summary = row ? this.summary(row) : null;
    if (!row || !summary) throw notFound();
    const [turns] = await Promise.all([
      this.store.listTurns(row.id),
      this.store.markOpened(row.id, now),
    ]);
    const opened = turns.flatMap((row) => {
      const record = this.openTurn(row);
      return record === null ? [] : [{ row, record }];
    });
    const checked = opened.flatMap(({ row, record }) => {
      if (record.removed) return [];
      const { answer } = record;
      if (answer === null) {
        return record.attached?.length
          ? [
              {
                row,
                out: withoutChips(record),
                asks: {
                  reads: record.attached.map(readOfAttached),
                  authorIds: [],
                },
              },
            ]
          : [];
      }
      return [
        {
          row,
          out: takenOut(record),
          asks: {
            reads:
              record.reads ??
              readsOfOldAnswer(
                answer,
                answer.read_chat === true || row.chat_author_ids.length > 0,
              ),
            authorIds: row.chat_author_ids,
          },
        },
      ];
    });
    const { verdicts, threadRoots } = await this.verdicts(
      owner,
      enabledModules,
      checked.map(({ asks }) => asks),
    );
    const shown = new Map<string, AskHistoryTurnRecord>();
    await Promise.all([
      ...checked.map(async ({ row, out }, index) => {
        const verdict = verdicts[index];
        if (verdict === 'keep') return;
        shown.set(row.id, out);
        if (verdict === 'remove') await this.saveTakenOut(row, out);
      }),
      // A turn taken out before every source went with it (a consent
      // take-out before #7425 kept its document chips) loses them now.
      ...opened.map(async ({ row, record }) => {
        if (!record.removed || (record.answer?.sources.length ?? 0) === 0) {
          return;
        }
        const out = takenOut(record);
        shown.set(row.id, out);
        await this.saveTakenOut(row, out);
      }),
    ]);
    const records = opened.map(({ row, record }) => ({
      row,
      record: shown.get(row.id) ?? inThreads(record, threadRoots),
    }));
    const links = await this.photos.links(
      records.flatMap(({ record }) => record.photos ?? []),
    );
    return {
      ...summary,
      last_opened_at: now.toISOString(),
      turns: records.map(({ row, record }) => this.turn(row, record, links)),
    };
  }

  /** The access check's verdicts, or `withhold` for all when it throws. */
  private async verdicts(
    owner: AskConversationOwner,
    enabledModules: Record<string, boolean> | null,
    turns: Parameters<AskHistoryAccessService['check']>[2],
  ): Promise<AskHistoryCheck> {
    if (turns.length === 0) return { verdicts: [], threadRoots: new Map() };
    try {
      return await this.access.check(owner, enabledModules, turns);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-history-access',
        message:
          'Ask History: a chat could not be checked; its answers are withheld',
        error,
      });
      return {
        verdicts: turns.map(() => 'withhold'),
        threadRoots: new Map(),
      };
    }
  }

  /**
   * Saves a turn the check took out. A save that fails is reported; the
   * member is still shown it taken out, and the next open checks again.
   */
  private async saveTakenOut(
    row: AskConversationTurnRow,
    record: AskHistoryTurnRecord,
  ): Promise<void> {
    try {
      const ring = aiStoredTextKeyRing();
      if (ring === null) return;
      await this.replaceTakenOut(ring, row, record);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-history-access-save',
        message: 'Ask History: an answer taken out on open could not be saved',
        error,
      });
    }
  }

  /**
   * Renames one of the member's chats. Its place in their list, by when it
   * was last asked in (`updated_at`), stays.
   */
  async rename(
    id: string,
    owner: AskConversationOwner,
    title: string,
    now: Date,
  ): Promise<AskConversationSummary> {
    const ring = aiStoredTextKeyRing();
    if (ring === null) throw notFound();
    const row = await this.store.findConversation(
      id,
      owner,
      askHistoryCutoff(now),
    );
    if (!row) throw notFound();
    const name = title.replace(/\s+/g, ' ').trim();
    const renamed = await this.store.rename(
      id,
      owner,
      sealAiText(ring, name, askHistoryTitleContext(owner.userId)),
    );
    if (!renamed) throw notFound();
    return {
      id: row.id,
      title: name,
      created_at: row.created_at,
      updated_at: row.updated_at,
      last_opened_at: row.last_opened_at,
    };
  }

  /** Deletes one of the member's chats. */
  async remove(id: string, owner: AskConversationOwner): Promise<void> {
    const removed = await this.photos.removing(
      { conversationId: id, owner },
      () => this.store.deleteConversation(id, owner),
    );
    if (!removed) throw notFound();
  }

  /** Deletes all of the member's chats in this chapter. Returns how many. */
  removeAll(owner: AskConversationOwner): Promise<number> {
    return this.photos.removing({ owner }, () =>
      this.store.deleteConversations(owner),
    );
  }

  /**
   * One tick of the sweep: deletes chats unopened for 90 days, then takes
   * out answers whose chat authors no longer share with AI. Returns how many
   * chats went and how many answers were taken out.
   */
  async sweep(now: Date): Promise<{ deleted: number; takenOut: number }> {
    const deleted = await this.store.deleteConversationsOpenedBefore(
      askHistoryCutoff(now),
    );
    const takenOut = await this.reconcileAuthors();
    // The photos those chats kept, and any never saved, a day on (#8327).
    // Its own failure is reported, and costs the rest of the sweep nothing.
    await this.photos.sweep(now).catch((error: unknown) => {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-photos-sweep',
        message: 'Ask photos: the sweep stopped early',
        error,
      });
    });
    return { deleted, takenOut };
  }

  /**
   * Every turn whose answer read someone who no longer shares chat with AI
   * in that turn's chapter, taken out. Pages through the turns that read
   * any chat; the checks carry no text.
   */
  private async reconcileAuthors(): Promise<number> {
    let takenOutCount = 0;
    let failed = 0;
    let after: string | null = null;
    for (;;) {
      const page = await this.store.listTurnsReadingChat(after, SWEEP_PAGE);
      if (page.length === 0) break;
      after = page[page.length - 1].id;
      const byChapter = new Map<string, typeof page>();
      for (const turn of page) {
        const turns = byChapter.get(turn.chapter_id) ?? [];
        turns.push(turn);
        byChapter.set(turn.chapter_id, turns);
      }
      for (const [chapterId, turns] of byChapter) {
        try {
          const yes = await this.consent.chatAuthorsWhoSaidYes(chapterId, [
            ...new Set(turns.flatMap((turn) => turn.chat_author_ids)),
          ]);
          for (const turn of turns) {
            if (turn.chat_author_ids.every((author) => yes.has(author))) {
              continue;
            }
            const full = await this.store.findTurn(turn.id);
            if (full && (await this.takeOut(full))) takenOutCount += 1;
          }
        } catch (error) {
          // One chapter's failure must not stop the others' take-out; the
          // sweep says so once every chapter has had its turn.
          failed += 1;
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'ask-history-reconcile',
            message: 'Ask History: a chapter could not be reconciled',
            error,
          });
        }
      }
      if (page.length < SWEEP_PAGE) break;
    }
    if (failed > 0) {
      throw new ServerError(
        `Ask History reconcile failed for ${failed} chapter page(s); ${takenOutCount} answers taken out`,
      );
    }
    return takenOutCount;
  }

  /** Takes this author's words out of every turn that read them. */
  private async takeOutAuthor(authorId: string): Promise<void> {
    // Each pass takes out what it read, which clears those turns' authors,
    // so the next pass reads the next page. A pass that changed nothing
    // (every turn left as it was) stops, so a fault can't loop forever.
    for (;;) {
      const turns = await this.store.findTurnsReadingAuthor(
        authorId,
        SWEEP_PAGE,
      );
      if (turns.length === 0) return;
      let changed = 0;
      for (const turn of turns) {
        if (await this.takeOut(turn)) changed += 1;
      }
      if (changed === 0 || turns.length < SWEEP_PAGE) return;
    }
  }

  /**
   * Replaces a turn's answer with the taken-out form and clears its authors:
   * with the answer's words gone, nobody's messages are left in it. A turn
   * whose text can no longer be opened (its key retired) is deleted, since
   * it can't be edited.
   */
  private async takeOut(turn: AskConversationTurnRow): Promise<boolean> {
    const ring = aiStoredTextKeyRing();
    if (ring === null) {
      // This server holds no key, so it can't edit the turn. Leave it for one
      // that does (reads here can't open it either) and say so.
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-history-take-out',
        message:
          'Ask History: an answer to take out was left, with no key to edit it',
        error: new Error('AI_STORED_TEXT_KEY is not set'),
      });
      return false;
    }
    const context = askHistoryTurnContext(turn.user_id);
    let record: AskHistoryTurnRecord;
    try {
      record = JSON.parse(
        openAiText(ring, turn.sealed, context),
      ) as AskHistoryTurnRecord;
    } catch (error) {
      // Sealed with a key this server no longer holds: it can't be edited,
      // and its owner can't open it either, so it goes.
      this.cannotOpen(error);
      await this.store.deleteTurn(turn.id);
      return true;
    }
    await this.replaceTakenOut(ring, turn, takenOut(record));
    return true;
  }

  /**
   * Saves a turn in its taken-out form and clears its authors: with the
   * answer's words gone, nobody's messages are left in it. The one way both
   * take-outs (consent, and the check on open) are saved.
   */
  private replaceTakenOut(
    ring: NonNullable<ReturnType<typeof aiStoredTextKeyRing>>,
    row: AskConversationTurnRow,
    record: AskHistoryTurnRecord,
  ): Promise<void> {
    return this.store.replaceTurn(
      row.id,
      sealAiText(
        ring,
        JSON.stringify(record),
        askHistoryTurnContext(row.user_id),
      ),
      [],
    );
  }

  /** A chat's name, or null when it no longer opens. */
  private openTitle(row: AskConversationRow): string | null {
    try {
      return openAiText(
        aiStoredTextKeyRing(),
        row.sealed_title,
        askHistoryTitleContext(row.user_id),
      );
    } catch (error) {
      this.cannotOpen(error);
      return null;
    }
  }

  private summary(row: AskConversationRow): AskConversationSummary | null {
    const title = this.openTitle(row);
    return title === null
      ? null
      : {
          id: row.id,
          title,
          created_at: row.created_at,
          updated_at: row.updated_at,
          last_opened_at: row.last_opened_at,
        };
  }

  /** A turn's record, or null when it no longer opens. */
  private openTurn(row: AskConversationTurnRow): AskHistoryTurnRecord | null {
    try {
      return JSON.parse(
        openAiText(
          aiStoredTextKeyRing(),
          row.sealed,
          askHistoryTurnContext(row.user_id),
        ),
      ) as AskHistoryTurnRecord;
    } catch (error) {
      this.cannotOpen(error);
      return null;
    }
  }

  /** What the client is sent of a turn: never its reads. */
  private turn(
    row: AskConversationTurnRow,
    record: AskHistoryTurnRecord,
    links: Readonly<Record<string, string>>,
  ): AskConversationTurn {
    const photos = (record.photos ?? []).flatMap((path) =>
      links[path] ? [{ url: links[path] }] : [],
    );
    return {
      position: row.position,
      question: record.question,
      answer: record.answer,
      card: record.card,
      removed: record.removed,
      ...(record.attached?.length && !record.removed
        ? { attached: record.attached }
        : {}),
      ...(photos.length ? { photos } : {}),
      created_at: row.created_at,
    };
  }

  /** A chat or turn sealed with a key the server no longer holds. */
  private cannotOpen(error: unknown): void {
    reportCaughtFailure(this.logger, {
      level: 'warning',
      site: 'ask-history-open',
      message: 'Ask History: a saved chat could not be opened',
      // A cipher error names its kind only, never the text or the key.
      error,
    });
  }

  private async stillAgrees(userId: string): Promise<boolean> {
    const state = await this.consent.getConsentState(userId);
    return state.answer === 'yes';
  }
}
