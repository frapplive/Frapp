import type {
  Task,
  TaskGroupSummary,
  TaskPhoto,
} from '#domain/entities/task.entity';
import {
  type TaskAudience,
  type TaskProofKind,
  type MentionPick,
} from '@repo/validation';
import { type FrappLinkInput } from './frapp-link/frapp-link-input';

export interface CreateTaskInput {
  chapter_id: string;
  title: string;
  description?: string | null;
  /**
   * Who the task is for. Exactly one of this, `assignee_ids` and `audience`.
   */
  assignee_id?: string | null;
  /**
   * Several people picked one by one (Paul, 2026-11-18): each gets their own
   * copy, as with `audience`. A list of one is that person's task.
   */
  assignee_ids?: string[] | null;
  /**
   * A task for a group instead of one person (#4295 step 3): each member gets
   * their own copy. Exactly one of this, `assignee_id` and `assignee_ids`.
   */
  audience?: TaskAudience | null;
  /** With `audience`: only this role's holders (2026-11-18). */
  audience_role_id?: string | null;
  /** With `audience`: only this chapter group's members (2026-11-18). */
  audience_group_id?: string | null;
  /** With `audience`: only those holding a role in this tier (#5473). */
  audience_tier_id?: string | null;
  /**
   * With `audience` for the whole chapter: roles it leaves out whose holders
   * get a copy too, and whether members with no base role do (#8816).
   */
  audience_also_role_ids?: string[] | null;
  audience_also_no_base_role?: boolean | null;
  /**
   * The tier, role or group the task is from (#5473), `tier:<id>`,
   * `role:<id>` or `group:<id>`; the creator must be in it.
   */
  followed_by?: string | null;
  /** What is attached (Frapp links), as sent; checked before anything is written. */
  attachments?: FrappLinkInput[];
  created_by: string;
  /** The day it is due; omitted or null for a task with no due date (#5761). */
  due_date?: string | null;
  /** The moment it is due, when it has a time of day. */
  due_at?: string | null;
  /** Subtask titles, in order (#4003). */
  subtasks?: string[];
  point_reward?: number | null;
  /**
   * Reference photos' storage paths, from the upload URL, in order (up to
   * 6, #4635).
   */
  reference_photo_paths?: string[];
  /** What Mark done needs (#4635). Default `none`. */
  proof_kind?: TaskProofKind;
  /** A fixed deadline: no extensions (#6096). Default false. */
  fixed_deadline?: boolean;
  /**
   * The minutes the task was suggested from (#5562). Set only by accepting
   * a suggestion from minutes; never from the HTTP body.
   */
  meeting_id?: string | null;
  /**
   * Repeat on this rule (#5119): the task is the first copy of a new series,
   * and the sweep makes each next copy once the latest one is due.
   */
  recurrence_rule?: string | null;
  /**
   * When set together with `client_message_id`, an interactive task card is
   * posted to this chat channel after the row commits (the `/task` slash
   * command). Omitted for dashboard creates.
   */
  channel_id?: string;
  client_message_id?: string;
  /**
   * The note sent with the card (#8187), and the members its `@` picker
   * wrote into it. Only with `channel_id`.
   */
  content?: string;
  mention_picks?: readonly MentionPick[];
}

/** An officer's edit (#4296). Omitted fields stay as they are. */
export interface UpdateTaskInput {
  title?: string | null;
  description?: string | null;
  assignee_id?: string | null;
  due_date?: string | null;
  due_at?: string | null;
  point_reward?: number | null;
  /**
   * The task's reference photos as they should stand, in order (#4635):
   * paths it already holds stay, new ones are checked and added, and any it
   * held that aren't listed are removed. `[]` removes them all.
   */
  reference_photo_paths?: string[];
  proof_kind?: TaskProofKind;
  /** A fixed deadline: no extensions (#6096). */
  fixed_deadline?: boolean;
  /**
   * The tier, role or group the task is from (#5473), or null for nobody.
   * A new one must name one the editor is in.
   */
  followed_by?: string | null;
  /** What is attached, whole: replaces the list; `[]` clears it. */
  attachments?: FrappLinkInput[];
}

/** Mark done's proof and reply (#4635). Only read with `COMPLETED`. */
export interface CompletionInput {
  proof_photo_paths?: string[];
  proof_link?: string | null;
  completion_note?: string | null;
}

/**
 * The created task row, plus whether the chat card that accompanies it was
 * posted.
 *
 * `card_posted` is present ONLY when this request actually attempted a card —
 * chat context supplied (`channel_id` + `client_message_id`). A dashboard
 * create's response shape is therefore unchanged. The card stays best-effort
 * — a failed post never rolls the task back — but the caller now learns it
 * failed instead of inferring success from the 2xx and leaving its optimistic
 * placeholder up forever (#1717).
 */
export type CreateTaskResult = Task & {
  photos: TaskPhoto[];
  card_posted?: boolean;
  /** On a task for everyone: its group, as reads carry it (#4295 step 3). */
  group?: TaskGroupSummary;
  /** Who it is from, named as reads name it (#5654); null when no one. */
  followed_by_name: string | null;
};
