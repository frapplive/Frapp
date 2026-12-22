import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import {
  isModuleEnabled,
  readMeetingContent,
  TASK_TITLE_MAX_LENGTH,
  taskTitleFrom,
  type MeetingActionItemAudience,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type { AiSuggestion } from '#domain/entities/ai-suggestion.entity';
import type { MeetingActionItemTaskLink } from '#domain/entities/meeting-action-item-task.entity';
import type {
  Meeting,
  MeetingWithoutTranscript,
} from '#domain/entities/meeting.entity';
import {
  MEETING_ACTION_ITEM_TASK_REPOSITORY,
  type IMeetingActionItemTaskRepository,
} from '#domain/repositories/meeting-action-item-task.repository.interface';
import {
  AI_SUGGESTION_REPOSITORY,
  type IAiSuggestionRepository,
} from '#domain/repositories/ai-suggestion.repository.interface';
import { isAiEnabled } from '../../config/ai-config';
import { namedActionItems } from '#domain/utils/minutes-action-item-who';
import {
  actionItemKey,
  actionItemsText,
  actionItemTaskWords,
  descriptionFrom,
  taskProposalsFromMinutes,
} from '#domain/utils/minutes-task-proposals';
import { AiConsentService } from './ai/ai-consent.service';
import { MinutesMessagesService } from './minutes-messages.service';
import {
  AiSuggestionService,
  type ReconcileAiSuggestionsResult,
} from './ai-suggestion.service';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { MeetingService } from './meeting.service';
import { EventService } from './event.service';
import { assertModuleEnabled, type EnabledModules } from './module-gate';
import { RbacService } from './rbac.service';
import {
  TaskReadService,
  type PostingFollow,
  type TaskDoneMark,
} from './task-read.service';
import { TaskEditService } from './task-edit.service';
import { TaskCreateService } from './task-create.service';
import { TaskAudienceService } from './task-audience.service';
import { isRefusal } from '#domain/errors/domain-error';

/**
 * What an action item's box follows: its task, an unclaimed posting's mark,
 * or the event its suggestion became (#8159).
 */
type ItemTarget = PostingFollow | { eventId: string };

/**
 * How long a claim on an item may stand empty before another officer takes
 * it over: far longer than making a task takes, so only a claim whose API
 * died between the two writes, or whose single task was deleted, is.
 */
const CLAIM_STALE_MS = 2 * 60 * 1000;

/** What an officer sends to make an action item a task (#6062). */
export interface MakeActionItemTaskInput {
  /** The item's text as the officer saw it. */
  text: string;
  assignee_ids: string[];
  title?: string;
  due_date?: string | null;
}

/**
 * Where an action item of posted minutes stands as a task: the minutes'
 * checkbox (Paul, 2026-11-18: "action items should be like checkboxes that
 * show updates as the tasks are actually checked off").
 */
export interface ActionItemTask {
  /** The action item's place in the minutes' list, from 0. */
  index: number;
  /** Marked done: by its member, or every copy of a task for everyone. */
  done: boolean;
  /** A task for everyone: how many of its copies are done. */
  group: { done: number; total: number } | null;
  /**
   * Who the task went to, for the item's owner line, and where it stands:
   * told to everyone who may read the minutes (Paul, #6179, 2026-11-28).
   */
  who: TaskDoneMark['who'];
  status: ActionItemTaskStatus;
  /**
   * The task itself, for an officer who manages tasks and so may read it
   * (#6051), and for the one member a task for one member went to (#6062):
   * its id, for Open task. Null for everyone else. `who` repeats the field
   * above for builds that read it here.
   */
  task: { id: string; who: TaskDoneMark['who'] } | null;
  /**
   * The event the item's suggestion became (#8159: Create event, or Same
   * event), for a viewer who may see that event; null otherwise, and for
   * every item that became a task. An item that became an event is done
   * for every reader, whether or not they may see the event: it asked for
   * the event, and the event is on the calendar.
   */
  event: ActionItemEvent | null;
}

/** An action item's event (#8159), as its chip names it. */
export interface ActionItemEvent {
  id: string;
  name: string;
  start_time: string;
  /** A dated event's first day (`YYYY-MM-DD`), to show in place of `start_time`. */
  start_date: string | null;
}

/** Who an event mark names: nobody, since an event is not given to anyone. */
const NOBODY_HAS_IT: TaskDoneMark['who'] = {
  audience: null,
  audience_name: null,
  assignee_ids: [],
};

/**
 * Whether a mark's task is the viewer's own: a task for one member, and that
 * member is the viewer. A copy of a task for several is not the task the
 * mark names (#6062).
 */
function taskIsTheViewers(mark: ActionItemTask, viewerId: string): boolean {
  const ids = mark.task?.who.assignee_ids ?? [];
  return (
    !mark.group &&
    !mark.task?.who.audience &&
    ids.length === 1 &&
    ids[0] === viewerId
  );
}

/** Where an action item's task stands, as the minutes say it (#6245). */
export const ACTION_ITEM_TASK_STATUSES = ['todo', 'overdue', 'done'] as const;
export type ActionItemTaskStatus = (typeof ACTION_ITEM_TASK_STATUSES)[number];

function statusOf(mark: TaskDoneMark): ActionItemTaskStatus {
  return mark.done ? 'done' : mark.overdue ? 'overdue' : 'todo';
}

/** One posted minutes' open action items (`seriesOpenActionItems`). */
export interface SeriesOpenActionItems {
  meeting_id: string;
  event_start_time: string;
  items: {
    /** The item's place in its minutes' list, from 0. */
    index: number;
    text: string;
    owner_user_id: string | null;
    /** Several members named for it, or null (#6449). */
    assignee_ids: string[] | null;
    /** `invited` when it is for everyone the meeting invites (#6449). */
    audience: MeetingActionItemAudience | null;
    due_date: string | null;
    group: ActionItemTask['group'];
  }[];
}

/**
 * Suggested tasks from minutes (#4313, `spec/behavior/meetings.md`
 * § Suggested tasks). When minutes are posted, each action item becomes a
 * suggested task an officer accepts, changes or dismisses; nothing is a task
 * until they do (ADR-28 decision 11).
 *
 * - **Posted minutes only.** A draft is its author's, and its action items
 *   are still being written.
 * - **No model call** (`minutes-task-proposals.ts` says why), so hand-written
 *   minutes get suggestions exactly as drafted ones do, and there is no
 *   member's Yes to ask for: nothing leaves Frapp.
 * - **Off unless** the server has AI on and the president has meeting notes
 *   on, like every other AI entry point on the minutes.
 * - **Follows edits.** Saving posted minutes again takes back a waiting
 *   suggestion whose action item was removed, replaces one whose owner or
 *   day changed, and proposes an item that is new. An item already accepted
 *   or dismissed is never proposed again.
 * - **One push**, when the minutes post, to the officer who posted them, and
 *   only if they could accept one. Edits afterwards tell nobody, as they tell
 *   nobody about the minutes.
 */
@Injectable()
export class MeetingTaskSuggestionsService implements OnModuleInit {
  private readonly logger = new Logger(MeetingTaskSuggestionsService.name);

  constructor(
    private readonly meetings: MeetingService,
    private readonly suggestions: AiSuggestionService,
    private readonly consent: AiConsentService,
    private readonly taskReads: TaskReadService,
    private readonly taskEdits: TaskEditService,
    private readonly taskCreates: TaskCreateService,
    private readonly taskAudiences: TaskAudienceService,
    @Inject(AI_SUGGESTION_REPOSITORY)
    private readonly suggestionRepo: IAiSuggestionRepository,
    @Inject(MEETING_ACTION_ITEM_TASK_REPOSITORY)
    private readonly itemTasks: IMeetingActionItemTaskRepository,
    private readonly rbac: RbacService,
    private readonly messages: MinutesMessagesService,
    private readonly events: EventService,
  ) {}

  /**
   * The tasks the action items of these minutes became: one entry per item
   * an officer created as a task that still exists, with whether it is done,
   * and one per item posted up for grabs that nobody has claimed yet, a box
   * not ticked with no task to open (#5508).
   * An item matches its suggestion by the same fingerprint that keeps it
   * from being suggested twice, so an item whose case, punctuation or
   * spacing is tidied after posting keeps its task; one reworded is a new
   * item to Frapp and loses its box. Every minutes reader is told who each
   * task went to and whether it is to do, overdue or done (Paul's decision
   * on #6179, 2026-11-28), never the task's other fields, because a member
   * may read the minutes without being able to read the task (`tasks.md`
   * § Visibility records this exception). An officer who manages tasks, who
   * may read every task, also gets each task's id (`withTask`, #6051), so
   * the item's row can open it. So does the one member a task went to,
   * since it is theirs to read (#6062, moved from #6449): their row opens
   * it. A task for several or for everyone is a copy each, and the mark
   * names one task, so a member there gets none.
   */
  async actionItemTasks(
    chapterId: string,
    meetingId: string,
    viewerId: string,
    options: { withTask?: boolean } = {},
  ): Promise<ActionItemTask[]> {
    // Throws for minutes the viewer may not read, as the minutes' own read.
    const { meeting } = await this.meetings.get(chapterId, meetingId, viewerId);
    const marks = await this.marksFor(chapterId, meeting, viewerId);
    return options.withTask
      ? marks
      : marks.map((mark) => ({
          ...mark,
          task: taskIsTheViewers(mark, viewerId) ? mark.task : null,
        }));
  }

  /**
   * The action items still open across one repeating meeting's posted
   * minutes, newest meeting first (#5482; Paul's pick, 2026-11-18: done comes
   * from Tasks). An item is open until the task it became is done; one
   * nobody made a task of stays open. Two items that read the same share one
   * task, so a later copy closes with the first. Only minutes the viewer may
   * read are looked at (the Minutes list's own read), and each minutes'
   * content and marks are read together, so they always agree.
   */
  async seriesOpenActionItems(
    chapterId: string,
    viewerId: string,
    seriesKey: string,
  ): Promise<SeriesOpenActionItems[]> {
    const { rows, facts } = await this.meetings.listWithFacts(
      chapterId,
      viewerId,
    );
    const series = rows.filter(
      (row) =>
        row.status === 'posted' && facts.get(row.id)?.series_key === seriesKey,
    );
    const result: SeriesOpenActionItems[] = [];
    for (const meeting of series) {
      const items = readMeetingContent(meeting.content).action_items;
      if (items.length === 0) continue;
      const marks = new Map(
        (await this.marksFor(chapterId, meeting, viewerId)).map((mark) => [
          mark.index,
          mark,
        ]),
      );
      // A later copy of an item follows the first copy's task.
      const firstOf = new Map<string, number>();
      const open = items.flatMap((item, index) => {
        const key = actionItemKey(item.text.trim());
        const first = firstOf.get(key) ?? index;
        if (!firstOf.has(key)) firstOf.set(key, index);
        const mark = marks.get(first);
        if (mark?.done) return [];
        return [
          {
            index,
            text: item.text,
            owner_user_id: item.owner_user_id,
            assignee_ids: item.assignee_ids ?? null,
            audience: item.audience ?? null,
            due_date: item.due_date,
            group: mark?.group ?? null,
          },
        ];
      });
      if (open.length > 0) {
        result.push({
          meeting_id: meeting.id,
          event_start_time: meeting.event_start_time,
          items: open,
        });
      }
    }
    return result;
  }

  /**
   * Makes action item `index` of posted minutes a task when it has no
   * suggestion waiting (#6062; Winston, 2026-11-25: "i want to be able to
   * assign people to tasks from the minutes"). The row's Create task accepts
   * an item's waiting suggestion (#6051); this is the same move for an item
   * with none: one an officer dismissed, one whose suggestion expired, or
   * minutes posted with suggestions off. One item has one task, however it
   * got it:
   *
   * - **Already a task** (accepted through Suggested tasks, or made here
   *   before): nothing is made, and its mark is returned. One accepted as a
   *   task up for grabs, which has no task until it is claimed, or one being
   *   accepted right now, is refused as already a task. One whose task (or
   *   posting) was deleted since is free again (#5508).
   * - **A suggestion waiting for it:** that suggestion is accepted with these
   *   people and words, as the row would, so it can't make a second task.
   * - **Otherwise** the item is claimed, the task made, and the claim filled
   *   in. Two officers at once: one makes it, the other is told it is one.
   *
   * The caller holds `tasks:manage` with Tasks on; Meetings must be on too,
   * since these are its minutes. The minutes are read under the officer's
   * own rule, and `text` must still be the item at `index`, so an edit to the
   * minutes meanwhile is a conflict rather than the wrong task.
   */
  async makeTask(
    chapterId: string,
    userId: string,
    meetingId: string,
    index: number,
    input: MakeActionItemTaskInput,
    enabledModules: EnabledModules,
  ): Promise<ActionItemTask> {
    // The route's guard can name one module, Tasks; the minutes are
    // Meetings', which a chapter that turned it off has frozen.
    assertModuleEnabled(enabledModules, 'meetings');
    const { meeting } = await this.meetings.get(chapterId, meetingId, userId);
    if (meeting.status !== 'posted') {
      throw new BadRequestException({
        code: 'meeting.action_item.not_posted',
        message: 'Only posted minutes’ action items can become tasks.',
      });
    }
    const item = readMeetingContent(meeting.content).action_items[index];
    const key = actionItemKey(input.text.trim());
    if (!item || actionItemKey(item.text.trim()) !== key) {
      throw new ConflictException({
        code: 'meeting.action_item.changed',
        message: 'These minutes changed. Reload them and try again.',
      });
    }
    // An item of only punctuation names nothing to do, as Suggested tasks
    // never proposes one; and every such item would share one key.
    if (key === actionItemKey('')) {
      throw new BadRequestException({
        code: 'meeting.action_item.empty',
        message: 'This action item has no words to make a task of.',
      });
    }

    const [rows, links] = await this.linksOf(chapterId, meeting.id);
    const existing = await this.markFor(chapterId, key, rows, links);
    if (existing?.task) return { ...existing, index };
    const forItem = rows.filter((row) => row.dedupe_key === key);
    // Up for grabs and not yet claimed (a mark with no task), or being
    // accepted this moment: it is a task already, or about to be. One
    // accepted whose task or posting was deleted since has nothing to
    // follow, and is made a task again, as a deleted task frees an item.
    if (existing || forItem.some((row) => row.status === 'accepting')) {
      throw new ConflictException({
        code: 'meeting.action_item.already_task',
        message: 'This action item is already a task.',
      });
    }

    // Worded as its suggested task would be: the item's words, cut to a
    // title, and its details (after the whole item, when that cut them) as
    // the description.
    const itemText = item.text.trim();
    const title = input.title?.trim()
      ? input.title.trim().slice(0, TASK_TITLE_MAX_LENGTH)
      : taskTitleFrom(itemText);
    const description = descriptionFrom(itemText, title, item.details);
    // A list, even of one, so every pick is held to the task form's rule
    // that it is an active member.
    const people = [...new Set(input.assignee_ids)];

    // Waiting, and not yet expired (the hourly sweep may not have closed
    // one past its day; accepting that would be refused).
    const nowMs = Date.now();
    const waiting = forItem.find(
      (row) => row.status === 'pending' && Date.parse(row.expires_at) > nowMs,
    );
    if (waiting) {
      await this.suggestions.accept(chapterId, userId, waiting.id, {
        edits: {
          kind: 'task',
          fields: {
            title,
            description,
            ...(people.length === 1
              ? { assignee_id: people[0], assignee_ids: null }
              : { assignee_id: null, assignee_ids: people }),
            audience: null,
            audience_role_id: null,
            audience_group_id: null,
            // Only a day the officer sent: the suggestion keeps its own day
            // and time otherwise.
            ...(input.due_date === undefined
              ? {}
              : { due_date: input.due_date }),
          },
        },
        enabledModules,
      });
      return this.madeMark(chapterId, meeting.id, key, index);
    }

    const task = await this.claimAndMake(chapterId, userId, meeting.id, key, {
      title,
      description,
      people,
      dueDate: input.due_date === undefined ? item.due_date : input.due_date,
    });
    if (!task) {
      throw new ConflictException({
        code: 'meeting.action_item.already_task',
        message: 'Someone just made this a task.',
      });
    }
    const mark = (await this.taskReads.doneMarks(chapterId, [task.id])).get(
      task.id,
    );
    return mark
      ? { index, ...this.toMark(task.id, mark) }
      : this.madeMark(chapterId, meeting.id, key, index);
  }

  /**
   * Claims an item, makes its task and fills the claim in: the one way an
   * action item gets a task of its own, from the row (`makeTask`) or as the
   * minutes post (`makePostedTasks`). Null when the item already has a row,
   * made or being made, so two requests at once make one task. A task that
   * couldn't be made gives the claim back, and one that couldn't be linked
   * is taken back too, so a retry makes it once.
   */
  private async claimAndMake(
    chapterId: string,
    userId: string,
    meetingId: string,
    key: string,
    task: {
      title: string;
      description: string | null;
      people: string[];
      dueDate: string | null;
    },
  ): Promise<{ id: string; group_id: string | null } | null> {
    const claimed = await this.itemTasks.claim(
      {
        meeting_id: meetingId,
        item_key: key,
        chapter_id: chapterId,
        created_by: userId,
      },
      new Date(Date.now() - CLAIM_STALE_MS).toISOString(),
    );
    if (!claimed) return null;
    let made: { id: string; group_id: string | null };
    try {
      made = await this.taskCreates.create({
        chapter_id: chapterId,
        title: task.title,
        description: task.description,
        assignee_id: null,
        // A list, even of one, so every pick is held to the task form's rule
        // that it is an active member.
        assignee_ids: task.people,
        audience: null,
        audience_role_id: null,
        audience_group_id: null,
        created_by: userId,
        due_date: task.dueDate,
        due_at: null,
        subtasks: [],
        point_reward: null,
        meeting_id: meetingId,
      });
    } catch (error) {
      await this.releaseQuietly(chapterId, meetingId, key);
      throw error;
    }
    try {
      await this.itemTasks.setTask(chapterId, meetingId, key, made);
    } catch (error) {
      // Unlinked, the task would sit beside an item that reads as free. Take
      // it back so a retry makes it once.
      await this.taskEdits
        .delete(made.id, chapterId)
        .catch(() => undefined)
        .then(() => this.releaseQuietly(chapterId, meetingId, key));
      throw error;
    }
    return made;
  }

  /**
   * Makes the action items that name someone tasks, as their minutes post
   * (#6449; R7Draft: "Lines with a name become tasks when it posts"). Only
   * on a post that asked for it, so the apps from before it post as they
   * always did.
   *
   * - **Under the poster's own permission** (Paul, 2026-12-02): posting takes
   *   being the minutes' author or `meetings:edit`, and giving a task takes
   *   `tasks:manage` with Tasks on. A poster without them makes no task, and
   *   the named items wait as suggested tasks for an officer who can, as
   *   every item did before. Posting minutes never hands out a permission.
   * - **A name is what makes it a task.** A day is optional, as on any task.
   *   An item with nobody stays in the minutes and is offered as a suggested
   *   task by the rule above.
   * - **Everyone** is everyone the meeting invites who can be given a task,
   *   read once when the minutes post (Paul, 2026-12-02).
   * - **One item, one task** (`claimAndMake`), in the minutes' order, one
   *   after another. An item whose task can't be made (its member has left
   *   the chapter since the draft was saved) stays an ordinary item, and
   *   never fails the post or the items after it.
   *
   * Returns how many items became tasks.
   */
  async makePostedTasks(
    meeting: Meeting,
    posterId: string,
    enabledModules: EnabledModules,
    /** Items just sent as messages instead (`MinutesMessagesService`). */
    sent: ReadonlySet<string> = new Set(),
  ): Promise<number> {
    if (meeting.status !== 'posted') return 0;
    const named = namedActionItems(
      readMeetingContent(meeting.content).action_items,
    ).filter(({ key }) => !sent.has(key));
    if (named.length === 0) return 0;
    if (
      !isModuleEnabled(enabledModules, 'tasks') ||
      !isModuleEnabled(enabledModules, 'meetings')
    ) {
      return 0;
    }
    const mayGive = await this.rbac.memberHasAnyPermission(
      meeting.chapter_id,
      posterId,
      [SystemPermissions.TASKS_MANAGE],
    );
    if (!mayGive) return 0;

    let invited: string[] | null = null;
    let made = 0;
    for (const { key, item, who } of named) {
      try {
        const people =
          who.kind === 'invited'
            ? (invited ??= await this.taskAudiences.activeAmong(
                meeting.chapter_id,
                await this.meetings.invitedMemberIds(
                  meeting.chapter_id,
                  meeting,
                ),
              ))
            : who.userIds;
        if (people.length === 0) continue;
        const task = await this.claimAndMake(
          meeting.chapter_id,
          posterId,
          meeting.id,
          key,
          {
            ...actionItemTaskWords(item),
            people,
            dueDate: item.due_date,
          },
        );
        if (task) made += 1;
      } catch (error) {
        const message = `an action item of minutes ${meeting.id} could not be made a task as they posted`;
        // The task form's own refusal (a named member has left the chapter,
        // or the list is past what one task takes) is the expected way an
        // item stays an ordinary one: logged, and no fault to report.
        if (isRefusal(error) && error.getStatus() < 500) {
          this.logger.warn(`${message}: ${error.message}`);
        } else {
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'meeting-posted-task',
            message,
            error,
          });
        }
      }
    }
    return made;
  }

  /** Gives a claim back without hiding the error that made it go. */
  private async releaseQuietly(
    chapterId: string,
    meetingId: string,
    key: string,
  ): Promise<void> {
    try {
      await this.itemTasks.release(chapterId, meetingId, key);
    } catch {
      // Left empty, the claim is taken over once stale.
    }
  }

  /** The mark of a task just made for an item, read afresh. */
  private async madeMark(
    chapterId: string,
    meetingId: string,
    key: string,
    index: number,
  ): Promise<ActionItemTask> {
    const [rows, links] = await this.linksOf(chapterId, meetingId);
    const mark = await this.markFor(chapterId, key, rows, links);
    if (!mark) {
      // Deleted in the moment between: the item is free again.
      throw new ConflictException({
        code: 'meeting.action_item.changed',
        message: 'These minutes changed. Reload them and try again.',
      });
    }
    return { ...mark, index };
  }

  /** The task one item key has, as a mark at no particular index. */
  private async markFor(
    chapterId: string,
    key: string,
    rows: AiSuggestion[],
    links: MeetingActionItemTaskLink[],
  ): Promise<Omit<ActionItemTask, 'index'> | null> {
    const target = (await this.targetsByKey(chapterId, rows, links)).get(key);
    if (!target) return null;
    if ('open' in target) return this.openMark(target.open);
    // An item that became an event is not free to be a task (#8159). Its
    // event isn't named here: only that it has one.
    if ('eventId' in target) return this.eventMark(null);
    const mark = (
      await this.taskReads.doneMarks(chapterId, [target.taskId])
    ).get(target.taskId);
    return mark ? this.toMark(target.taskId, mark) : null;
  }

  private toMark(
    taskId: string,
    mark: TaskDoneMark,
  ): Omit<ActionItemTask, 'index'> {
    return {
      done: mark.done,
      group: mark.group,
      who: mark.who,
      status: statusOf(mark),
      task: { id: taskId, who: mark.who },
      event: null,
    };
  }

  /** An item whose suggestion became an event (#8159): done, given to nobody. */
  private eventMark(
    event: ActionItemEvent | null,
  ): Omit<ActionItemTask, 'index'> {
    return {
      done: true,
      group: null,
      who: NOBODY_HAS_IT,
      status: 'done',
      task: null,
      event,
    };
  }

  /** A task up for grabs nobody has claimed: no task yet to open (#5508). */
  private openMark(mark: TaskDoneMark): Omit<ActionItemTask, 'index'> {
    return {
      done: mark.done,
      group: mark.group,
      who: mark.who,
      status: statusOf(mark),
      task: null,
      event: null,
    };
  }

  /** Both links of one minutes: suggestions for tasks, and tasks made here. */
  private async linksOf(
    chapterId: string,
    meetingId: string,
  ): Promise<[AiSuggestion[], MeetingActionItemTaskLink[]]> {
    return Promise.all([
      this.suggestionRepo.listKeyedForSource(
        chapterId,
        { type: 'meeting', id: meetingId },
        'task',
      ),
      this.itemTasks.listForMeeting(chapterId, meetingId),
    ]);
  }

  /**
   * Each item key's task, from both links: a suggestion accepted for it, and
   * a task made from the minutes (#6062). An item has only one, so either
   * will do. A link whose copy was deleted follows another copy of its group.
   * A suggestion accepted as a task up for grabs names the posting, not a
   * task (#5508): it follows the task a claim made, and is a box of its own,
   * not yet ticked, while nobody has claimed it.
   */
  private async targetsByKey(
    chapterId: string,
    rows: AiSuggestion[],
    links: MeetingActionItemTaskLink[],
  ): Promise<Map<string, ItemTarget>> {
    const targetOf = new Map<string, ItemTarget>();
    const decided = rows.flatMap((row) =>
      row.status === 'accepted' && row.result_id && row.dedupe_key
        ? [{ key: row.dedupe_key, id: row.result_id }]
        : [],
    );
    // An accept that became an event (#8159) names the event as its result.
    // The accept empties the stored payload, so the result is told apart by
    // what it is: an event in the chapter is followed as one, never as a
    // task or a posting.
    const eventIds = await this.events.eventIdsAmong(
      decided.map((row) => row.id),
      chapterId,
    );
    for (const row of decided) {
      if (eventIds.has(row.id)) targetOf.set(row.key, { eventId: row.id });
    }
    const accepted = decided.filter((row) => !eventIds.has(row.id));
    const orphaned = links.flatMap((link) =>
      !link.task_id && link.task_group_id ? [link.task_group_id] : [],
    );
    const [postings, copyOf] = await Promise.all([
      this.taskReads.followPostings(
        chapterId,
        accepted.map((row) => row.id),
      ),
      orphaned.length > 0
        ? this.taskReads.copyOfGroups(chapterId, orphaned)
        : new Map<string, string>(),
    ]);
    for (const { key, id } of accepted) {
      const follow = postings.get(id);
      // A posting whose claimed task was deleted: nothing to follow.
      if (follow === null) continue;
      targetOf.set(key, follow ?? { taskId: id });
    }
    for (const link of links) {
      const taskId =
        link.task_id ??
        (link.task_group_id ? copyOf.get(link.task_group_id) : undefined);
      if (taskId) targetOf.set(link.item_key, { taskId });
    }
    return targetOf;
  }

  /** `actionItemTasks` for minutes already read under the viewer's rule. */
  private async marksFor(
    chapterId: string,
    meeting: MeetingWithoutTranscript,
    viewerId: string,
  ): Promise<ActionItemTask[]> {
    if (meeting.status !== 'posted') return [];
    const items = readMeetingContent(meeting.content).action_items;
    if (items.length === 0) return [];
    const targetOf = await this.targetsByKey(
      chapterId,
      ...(await this.linksOf(chapterId, meeting.id)),
    );
    // Two items that read the same were one suggestion, so one task: it
    // follows the first of them.
    const seen = new Set<string>();
    const wanted = items.flatMap((item, index) => {
      const key = actionItemKey(item.text.trim());
      const target = targetOf.get(key);
      if (!target || seen.has(key)) return [];
      seen.add(key);
      return [{ index, target }];
    });
    if (wanted.length === 0) return [];
    const taskIds = wanted.flatMap(({ target }) =>
      'taskId' in target ? [target.taskId] : [],
    );
    const eventIds = wanted.flatMap(({ target }) =>
      'eventId' in target ? [target.eventId] : [],
    );
    const [marks, events] = await Promise.all([
      taskIds.length > 0
        ? this.taskReads.doneMarks(chapterId, taskIds)
        : new Map<string, TaskDoneMark>(),
      // Only events the viewer may see are named. One hidden from them still
      // marks its item done, naming nothing (`eventIdsAmong` already left
      // out one deleted since, whose item is free again).
      eventIds.length > 0
        ? this.events.findVisibleByIds(eventIds, chapterId, viewerId)
        : [],
    ]);
    const eventById = new Map(events.map((event) => [event.id, event]));
    // A task deleted since leaves its item with nothing to follow.
    return wanted.flatMap(({ index, target }) => {
      if ('open' in target) return [{ index, ...this.openMark(target.open) }];
      if ('eventId' in target) {
        const event = eventById.get(target.eventId);
        return [
          {
            index,
            ...this.eventMark(
              event
                ? {
                    id: event.id,
                    name: event.name,
                    start_time: event.start_time,
                    start_date: event.start_date,
                  }
                : null,
            ),
          },
        ];
      }
      const mark = marks.get(target.taskId);
      return mark ? [{ index, ...this.toMark(target.taskId, mark) }] : [];
    });
  }

  onModuleInit(): void {
    this.meetings.onPostedMinutesSaved(async (meeting, change) => {
      // Before the suggestions are made, so an item that just became a task
      // is not also suggested (`unmadeProposals`).
      // A failure there (the permission read, say) must not cost the minutes
      // their suggestions, which nothing runs again after a post.
      // Messages first (Paul, 2026-12-03): an item sent as a message is
      // not also made a task. A failure costs only the messages.
      let sent = new Set<string>();
      if (change.reason === 'posted' && change.messages) {
        try {
          sent = await this.messages.sendPosted(meeting, change.actorId);
        } catch (error) {
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'meeting-posted-message',
            message: `sending messages of minutes ${meeting.id} as they posted failed`,
            error,
          });
        }
      }
      if (change.reason === 'posted' && change.tasks) {
        try {
          await this.makePostedTasks(
            meeting,
            change.actorId,
            change.tasks.enabledModules,
            sent,
          );
        } catch (error) {
          reportCaughtFailure(this.logger, {
            level: 'warning',
            site: 'meeting-posted-task',
            message: `making tasks of minutes ${meeting.id} as they posted failed`,
            error,
          });
        }
      }
      await this.sync(meeting, change);
    });
  }

  /**
   * The minutes' task proposals but the items an officer already made a
   * task from the minutes (#6062), or that were sent as messages when they
   * posted, so none is suggested a second time.
   */
  private async unmadeProposals(
    meeting: Meeting,
  ): Promise<ReturnType<typeof taskProposalsFromMinutes>> {
    const proposals = taskProposalsFromMinutes(meeting.content);
    if (proposals.length === 0) return proposals;
    const [tasks, messages] = await Promise.all([
      this.itemTasks.listForMeeting(meeting.chapter_id, meeting.id),
      // An item sent as a message when the minutes posted is done.
      this.messages.sentKeys(meeting.chapter_id, meeting.id),
    ]);
    const made = new Set([...tasks.map((row) => row.item_key), ...messages]);
    return proposals.filter((proposal) => !made.has(proposal.dedupeKey));
  }

  async sync(
    meeting: Meeting,
    change: { reason: 'posted' | 'edited'; actorId: string },
  ): Promise<ReconcileAiSuggestionsResult | null> {
    if (meeting.status !== 'posted' || !isAiEnabled()) return null;
    // With the chapter's switch off nothing is proposed, and what was
    // waiting from before is taken back on this save: a list nobody is
    // keeping up with the minutes shouldn't be acceptable.
    const on = await this.consent.chapterSwitchOn(
      meeting.chapter_id,
      'meeting_notes',
    );
    return this.suggestions.reconcileSource({
      chapterId: meeting.chapter_id,
      requestedFor: change.actorId,
      source: {
        type: 'meeting',
        id: meeting.id,
        title: meeting.event_name,
        text: actionItemsText(meeting.content),
      },
      kind: 'task',
      proposals: on ? await this.unmadeProposals(meeting) : [],
      notify: on && change.reason === 'posted' ? [change.actorId] : [],
    });
  }
}
