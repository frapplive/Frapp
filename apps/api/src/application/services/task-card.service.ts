import { Inject, Injectable, Logger } from '@nestjs/common';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { Task, TaskView } from '#domain/entities/task.entity';
import { memberLabel, type MentionPick } from '@repo/validation';
import { typedCardNote } from '#domain/utils/card-note';
import { ChatSendService } from './chat-send.service';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { type CreateTaskInput } from './task-inputs';

/** Posts a task's card into a chat channel, for `/task` and the + sheet. */
@Injectable()
export class TaskCardService {
  private readonly logger = new Logger(TaskCardService.name);

  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly chatSends: ChatSendService,
  ) {}

  /**
   * Returns whether the card posted, or `undefined` when no card was due
   * (no chat context) — the three-way distinction `card_posted` publishes.
   */
  async tryPostTaskCard(
    input: CreateTaskInput,
    task: Task,
  ): Promise<boolean | undefined> {
    if (!input.channel_id || !input.client_message_id) return undefined;

    try {
      await this.postTaskCard(input, task);
      return true;
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Failed to post task card to chat (task ${task.id}, channel ${input.channel_id}, chapter ${input.chapter_id})`,
        error,
      );
      return false;
    }
  }

  /**
   * Post the `kind:"task"` assignment card for a committed task. Names are
   * resolved here and embedded in the payload so the snapshot stays a correct
   * record even if a member later leaves the chapter. The card carries the
   * task id; the renderer reads live status back through the task query (the
   * chat message row is never mutated). Posts as the admin (the creator) into
   * the channel they ran the command from; channel access is re-checked by
   * `ChatSendService.sendMessage`.
   */
  private async postTaskCard(
    input: CreateTaskInput,
    task: Task,
  ): Promise<void> {
    await this.sendTaskCard(task, {
      chapter_id: input.chapter_id,
      channel_id: input.channel_id!,
      sender_id: input.created_by,
      client_message_id: input.client_message_id!,
      assigner_id: input.created_by,
      status: 'TODO',
      content: input.content,
      mention_picks: input.mention_picks,
    });
  }

  /**
   * Post an existing task's card into a channel (#5772): the + sheet's Task
   * row links a task the member can already read. The card is the same one
   * `/task` posts, so it reads the task's live status the same way; it is
   * sent as the member who linked it, and names the task's own creator as
   * the assigner. The caller has checked the member may read the task;
   * channel access is re-checked by `ChatSendService.sendMessage`. A note sent
   * with it (#8187) is the message's text, as on a create.
   */
  async shareToChat(
    task: TaskView,
    input: {
      chapter_id: string;
      channel_id: string;
      sender_id: string;
      client_message_id: string;
      content?: string | null;
      mention_picks?: readonly MentionPick[] | null;
    },
  ): Promise<void> {
    await this.sendTaskCard(task, {
      ...input,
      assigner_id: task.created_by,
      status: task.status,
      linked: true,
    });
  }

  private async sendTaskCard(
    task: Task,
    card: {
      chapter_id: string;
      channel_id: string;
      sender_id: string;
      client_message_id: string;
      assigner_id: string;
      status: string;
      /**
       * A link, not a create: the text the preview, search and a push read
       * names the task without saying the sender assigned it.
       */
      linked?: boolean;
      /** The member's note (#8187); blank or absent sends the card's line. */
      content?: string | null;
      mention_picks?: readonly MentionPick[] | null;
    },
  ): Promise<void> {
    const users = await this.userRepo.findByIds([
      card.assigner_id,
      task.assignee_id,
    ]);
    const nameOf = (id: string): string =>
      memberLabel(users.find((u) => u.id === id)?.display_name, id);
    const assignerName = nameOf(card.assigner_id);
    const assigneeName = nameOf(task.assignee_id);

    const payload = {
      task_id: task.id,
      title: task.title,
      assigner_user_id: card.assigner_id,
      assigner_name: assignerName,
      assignee_user_id: task.assignee_id,
      assignee_name: assigneeName,
      due_date: task.due_date,
      due_at: task.due_at,
      status: card.status,
      point_reward: task.point_reward,
      created_at: task.created_at,
    };

    // A task with no due date (#5761) names no day.
    const due = task.due_date === null ? '' : ` (due ${task.due_date})`;
    const label = card.linked
      ? `"${task.title}" for ${assigneeName}${due}`
      : `Assigned "${task.title}" to ${assigneeName}${due}`;
    // The note, when one was typed, is the text (#8187); otherwise the line
    // above, which a reader that draws the card knows not to show.
    const note = typedCardNote(card.content);

    await this.chatSends.sendMessage({
      chapter_id: card.chapter_id,
      channel_id: card.channel_id,
      sender_id: card.sender_id,
      content: note ?? label,
      kind: 'task',
      payload: { ...payload, content_is_label: note === null },
      client_message_id: card.client_message_id,
      mention_picks: note === null ? null : (card.mention_picks ?? null),
      system_originated: true,
    });
  }
}
