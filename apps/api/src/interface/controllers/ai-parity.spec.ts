import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { getMetadataStorage } from 'class-validator';
import { z } from 'zod';
import { EventController } from './event.controller';
import { MeetingActionItemTasksController } from './meeting-action-item-tasks.controller';
import { OpenTaskController } from './open-task.controller';
import { TaskController } from './task.controller';
import { CreateEventDto, UpdateEventDto } from '../dtos/event.dto';
import { MakeActionItemTaskDto } from '../dtos/meeting-action-item-task.dto';
import { CreateOpenTaskDto, UpdateOpenTaskDto } from '../dtos/open-task.dto';
import { CreateTaskDto, UpdateTaskDto } from '../dtos/task.dto';
import { actProposeTools } from '../../application/services/act/act-agent-tools';
import type { ActTool } from '../../application/services/act/act-tool';
import type { ActService } from '../../application/services/act/act.service';

/**
 * Frapp AI keeps up with what a member can do to a task or an event (#6311,
 * Paul 2026-11-30: "it can do anything basically that the human would be
 * able to do in the same scenario"). `spec/behavior/ai.md` § What Frapp AI
 * can do to a task or an event is the rule; this file is the
 * field-by-field record, and the guard that keeps it true.
 *
 * Every field of the task, task-up-for-grabs and event create and update
 * bodies (and of making a minutes action item a task), and every route on
 * their controllers, has one entry:
 *
 * - `arg`: a propose tool takes it, under that argument name. The test
 *   checks the argument is really in the tool's schema, so a tool can't drop
 *   it either.
 * - `read`: a GET route an Ask read tool answers.
 * - `gap`: not covered yet; the sub-issue of #6311 that covers it. Covering
 *   it means changing the entry here.
 * - `excluded`: left out on purpose, and why.
 *
 * **A new field or route fails this spec until it gets an entry.** For the
 * body tables, `satisfies Record<keyof Dto, Coverage>` also fails
 * `check-types` when a declared field has no entry; the route tables are
 * checked only here. The AI acts with the asking member's permissions
 * (`application/services/act/act-tool.ts`), so covering a field never widens what anyone may do.
 */

type ProposeTool = 'create_task' | 'create_event';

type Coverage =
  | { arg: string; tool?: ProposeTool; note?: string }
  | { read: string }
  | { gap: number }
  | { excluded: string };

/** Sub-issues of #6311, one per missing slice. */
const EDIT_TASK = 6319;
const DELETE_TASK = 6320;
const TASK_CREATE_REST = 6321;
const EDIT_DELETE_EVENT = 6322;
const EVENT_CREATE_REST = 6323;
const TASK_FOLLOW_THROUGH = 6324;
const UP_FOR_GRABS = 6327;

const CHAT_KEY =
  'An idempotency key a chat client makes for its optimistic card; it travels with channel_id.';

const CARD_NOTE =
  'The note a member types in the chat composer to go with the card (#8187); it travels with channel_id.';

const CREATE_TASK = {
  title: { arg: 'title' },
  description: { arg: 'details' },
  assignee_id: { arg: 'people', note: 'one member named' },
  assignee_ids: { arg: 'people', note: 'several members named' },
  audience: { arg: 'for_set' },
  audience_role_id: { arg: 'for_set' },
  audience_group_id: { arg: 'for_set' },
  audience_tier_id: { arg: 'for_set' },
  audience_also_role_ids: { gap: TASK_CREATE_REST },
  audience_also_no_base_role: { gap: TASK_CREATE_REST },
  followed_by: { arg: 'from' },
  attachments: { gap: TASK_CREATE_REST },
  due_date: { arg: 'due_date', note: 'left out: no due date (#6310)' },
  due_at: { arg: 'due_time' },
  subtasks: { arg: 'steps' },
  point_reward: { arg: 'points' },
  reference_photo_paths: { gap: TASK_CREATE_REST },
  proof_kind: { arg: 'proof' },
  fixed_deadline: { gap: TASK_CREATE_REST },
  recurrence_rule: {
    arg: 'repeats',
    note: `one member's task, weekly, every other week or monthly, with repeat_until; any other rule is #${TASK_CREATE_REST}`,
  },
  channel_id: { gap: TASK_CREATE_REST },
  client_message_id: { excluded: CHAT_KEY },
  content: { excluded: CARD_NOTE },
  mention_picks: { excluded: CARD_NOTE },
} satisfies Record<keyof CreateTaskDto, Coverage>;

const UPDATE_TASK = {
  title: { gap: EDIT_TASK },
  description: { gap: EDIT_TASK },
  assignee_id: { gap: EDIT_TASK },
  due_date: { gap: EDIT_TASK },
  due_at: { gap: EDIT_TASK },
  point_reward: { gap: EDIT_TASK },
  reference_photo_paths: { gap: EDIT_TASK },
  proof_kind: { gap: EDIT_TASK },
  fixed_deadline: { gap: EDIT_TASK },
  followed_by: { gap: EDIT_TASK },
  attachments: { gap: EDIT_TASK },
  scope: { gap: EDIT_TASK },
  recurrence_rule: { gap: EDIT_TASK },
} satisfies Record<keyof UpdateTaskDto, Coverage>;

const CREATE_EVENT = {
  name: { arg: 'name' },
  description: { arg: 'details' },
  location: { arg: 'location' },
  start_time: { arg: 'start_time', note: 'with date' },
  end_time: { arg: 'end_time' },
  timing: { gap: EVENT_CREATE_REST },
  start_date: { gap: EVENT_CREATE_REST },
  end_date: { gap: EVENT_CREATE_REST },
  is_tentative: { gap: EVENT_CREATE_REST },
  calendar_only: { gap: EVENT_CREATE_REST },
  point_value: { arg: 'points' },
  is_mandatory: { arg: 'invite', note: 'everyone_else: required' },
  recurrence_rule: {
    arg: 'repeats',
    note: `weekly, every other week or monthly; any other rule is #${EVENT_CREATE_REST}`,
  },
  required_role_ids: { arg: 'invite' },
  optional_role_ids: { arg: 'invite' },
  excluded_role_ids: { arg: 'invite' },
  others_invited: { arg: 'invite', note: 'everyone_else' },
  no_base_role: { gap: EVENT_CREATE_REST },
  required_user_ids: { gap: EVENT_CREATE_REST },
  optional_user_ids: { gap: EVENT_CREATE_REST },
  excluded_user_ids: { gap: EVENT_CREATE_REST },
  notes: { gap: EVENT_CREATE_REST },
  agenda: { gap: EVENT_CREATE_REST },
  attachments: { gap: EVENT_CREATE_REST },
  check_in_zone: { gap: EVENT_CREATE_REST },
  check_in_zone_name: { gap: EVENT_CREATE_REST },
  check_in_opens_minutes: { gap: EVENT_CREATE_REST },
  event_type_id: { arg: 'event_type' },
  shows_in_channel_id: { gap: EVENT_CREATE_REST },
  channel_id: { gap: EVENT_CREATE_REST },
  client_message_id: { excluded: CHAT_KEY },
  content: { excluded: CARD_NOTE },
  mention_picks: { excluded: CARD_NOTE },
} satisfies Record<keyof CreateEventDto, Coverage>;

const UPDATE_EVENT = {
  name: { gap: EDIT_DELETE_EVENT },
  description: { gap: EDIT_DELETE_EVENT },
  location: { gap: EDIT_DELETE_EVENT },
  start_time: { gap: EDIT_DELETE_EVENT },
  end_time: { gap: EDIT_DELETE_EVENT },
  timing: { gap: EDIT_DELETE_EVENT },
  start_date: { gap: EDIT_DELETE_EVENT },
  end_date: { gap: EDIT_DELETE_EVENT },
  is_tentative: { gap: EDIT_DELETE_EVENT },
  calendar_only: { gap: EDIT_DELETE_EVENT },
  point_value: { gap: EDIT_DELETE_EVENT },
  is_mandatory: { gap: EDIT_DELETE_EVENT },
  recurrence_rule: { gap: EDIT_DELETE_EVENT },
  required_role_ids: { gap: EDIT_DELETE_EVENT },
  optional_role_ids: { gap: EDIT_DELETE_EVENT },
  excluded_role_ids: { gap: EDIT_DELETE_EVENT },
  others_invited: { gap: EDIT_DELETE_EVENT },
  no_base_role: { gap: EDIT_DELETE_EVENT },
  required_user_ids: { gap: EDIT_DELETE_EVENT },
  optional_user_ids: { gap: EDIT_DELETE_EVENT },
  excluded_user_ids: { gap: EDIT_DELETE_EVENT },
  notes: { gap: EDIT_DELETE_EVENT },
  agenda: { gap: EDIT_DELETE_EVENT },
  agenda_outline: { gap: EDIT_DELETE_EVENT },
  agenda_revision: { gap: EDIT_DELETE_EVENT },
  attachments: { gap: EDIT_DELETE_EVENT },
  attachments_all_kinds: { gap: EDIT_DELETE_EVENT },
  check_in_zone: { gap: EDIT_DELETE_EVENT },
  check_in_zone_name: { gap: EDIT_DELETE_EVENT },
  check_in_opens_minutes: { gap: EDIT_DELETE_EVENT },
  event_type_id: { gap: EDIT_DELETE_EVENT },
  shows_in_channel_id: { gap: EDIT_DELETE_EVENT },
  scope: { gap: EDIT_DELETE_EVENT },
} satisfies Record<keyof UpdateEventDto, Coverage>;

/** Posting a task up for grabs: `create_task` with `who_does: one`. */
const CREATE_OPEN_TASK = {
  title: { arg: 'title' },
  description: { arg: 'details' },
  due_date: { arg: 'due_date', note: 'required here; the tool asks for it' },
  due_at: { arg: 'due_time' },
  point_reward: { arg: 'points' },
  proof_kind: { arg: 'proof' },
  subtasks: { arg: 'steps' },
  role_id: { arg: 'for_set' },
  group_id: { arg: 'for_set' },
  tier_id: { arg: 'for_set' },
  user_ids: { arg: 'people' },
  also_role_ids: { gap: TASK_CREATE_REST },
  also_no_base_role: { gap: TASK_CREATE_REST },
} satisfies Record<keyof CreateOpenTaskDto, Coverage>;

const UPDATE_OPEN_TASK = {
  title: { gap: UP_FOR_GRABS },
  description: { gap: UP_FOR_GRABS },
  due_date: { gap: UP_FOR_GRABS },
  due_at: { gap: UP_FOR_GRABS },
  point_reward: { gap: UP_FOR_GRABS },
  proof_kind: { gap: UP_FOR_GRABS },
  subtasks: { gap: UP_FOR_GRABS },
  claim_scope: { gap: UP_FOR_GRABS },
} satisfies Record<keyof UpdateOpenTaskDto, Coverage>;

/**
 * Making a minutes action item a task. `create_task` makes the same task
 * from the minutes it read, though not tied back to the item.
 */
const ACTION_ITEM_TASK = {
  text: {
    excluded:
      "The item's text as the screen showed it, to catch an edit to the minutes meanwhile; the AI reads the minutes itself.",
  },
  assignee_ids: { arg: 'people' },
  title: { arg: 'title' },
  due_date: { arg: 'due_date' },
} satisfies Record<keyof MakeActionItemTaskDto, Coverage>;

/** By `METHOD path`, as the controller declares it. */
const TASK_ROUTES: Record<string, Coverage> = {
  'GET /': { read: 'chapter_tasks, my_tasks' },
  'GET extension-requests/blocked': { gap: TASK_FOLLOW_THROUGH },
  'POST extension-requests/restore': { gap: TASK_FOLLOW_THROUGH },
  'GET mentions': {
    excluded:
      "the chat chip's read of a mentioned task (#6485): Ask reads tasks through chapter_tasks and my_tasks",
  },
  'GET :id': { read: 'chapter_tasks, my_tasks' },
  'POST photo-upload-url': {
    excluded:
      'Uploads bytes the member holds; a model has no file. Photos are part of the slices that set them (#6321, #6324).',
  },
  'GET :id/photos/:photoId/url': {
    excluded: 'A signed URL for an app to show a photo; nothing to act on.',
  },
  'POST /': { arg: 'title', tool: 'create_task' },
  'POST :id/share': { gap: TASK_FOLLOW_THROUGH },
  'PATCH :id': { gap: EDIT_TASK },
  'PATCH :id/status': { gap: TASK_FOLLOW_THROUGH },
  'POST :id/confirm': { gap: TASK_FOLLOW_THROUGH },
  'POST :id/reject': { gap: TASK_FOLLOW_THROUGH },
  'POST :id/extension-requests': { gap: TASK_FOLLOW_THROUGH },
  'POST :id/extension-requests/:requestId/approve': {
    gap: TASK_FOLLOW_THROUGH,
  },
  'POST :id/extension-requests/:requestId/decline': {
    gap: TASK_FOLLOW_THROUGH,
  },
  'POST :id/release': { gap: TASK_FOLLOW_THROUGH },
  'POST :id/nudge': { gap: TASK_FOLLOW_THROUGH },
  'POST nudges': { gap: TASK_FOLLOW_THROUGH },
  'POST :id/subtasks': { gap: EDIT_TASK },
  'PATCH :id/subtasks/:subtaskId': { gap: TASK_FOLLOW_THROUGH },
  'DELETE :id/subtasks/:subtaskId': { gap: EDIT_TASK },
  'POST :id/group/add': { gap: EDIT_TASK },
  'POST :id/group/remove': { gap: EDIT_TASK },
  'DELETE :id': { gap: DELETE_TASK },
};

const EVENT_ROUTES: Record<string, Coverage> = {
  'GET /': { read: 'events' },
  'GET :id': { read: 'events, open_event' },
  'POST /': { arg: 'name', tool: 'create_event' },
  'PATCH :id': { gap: EDIT_DELETE_EVENT },
  'DELETE :id': { gap: EDIT_DELETE_EVENT },
  'GET channel-meetings': {
    excluded:
      'Which channel header each upcoming event shows in (#7689), for a screen to draw; Ask reads the events themselves through `events`.',
  },
  // Adding to an agenda, or taking an item off, edits the event (#7689).
  'POST :id/agenda-items': { gap: EDIT_DELETE_EVENT },
  'DELETE :id/agenda-items/:itemId': { gap: EDIT_DELETE_EVENT },
  'POST :id/share': {
    excluded:
      "Posts an event's card into a chat channel from the composer (#8187), as a member's own message; Ask posts no cards.",
  },
  'GET :id/channel-reach': {
    excluded:
      'Who in a conversation an event leaves out, for the composer to say before a card is sent (#8279); Ask sends no cards.',
  },
  // Inviting people one by one edits the event's lists (#8279).
  'POST :id/invite': { gap: EDIT_DELETE_EVENT },
};

const OPEN_TASK_ROUTES: Record<string, Coverage> = {
  'GET /': {
    excluded: 'The Up for grabs list a screen draws; Ask does not read it yet.',
  },
  'POST /': { arg: 'who_does', tool: 'create_task' },
  'PATCH :id': { gap: UP_FOR_GRABS },
  'DELETE :id': { gap: UP_FOR_GRABS },
  'POST :id/claim': { gap: UP_FOR_GRABS },
  'POST :id/assign': { gap: UP_FOR_GRABS },
};

const ACTION_ITEM_ROUTES: Record<string, Coverage> = {
  'GET :id/action-item-tasks': {
    excluded:
      'Which action items already have a task, for the minutes screen; Ask reads minutes with read_minutes.',
  },
  'POST :id/action-items/:index/task': { arg: 'title', tool: 'create_task' },
  'GET series/:key/open-action-items': {
    excluded:
      "Earlier meetings' open action items, for an agenda; Ask reads minutes with read_minutes.",
  },
};

/** Every property a body DTO validates: the fields a client may send. */
function bodyFields(dto: new () => object): string[] {
  const names = getMetadataStorage()
    .getTargetValidationMetadatas(dto, '', true, false)
    .map((meta) => meta.propertyName);
  return [...new Set(names)].sort();
}

/** Every route a controller declares, as `METHOD path`. */
function routesOf(controller: new (...args: never[]) => object): string[] {
  const proto = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(proto)
    .filter((key) => key !== 'constructor')
    .map((key) => proto[key])
    .filter(
      (handler): handler is object =>
        typeof handler === 'function' &&
        Reflect.getMetadata(PATH_METADATA, handler) !== undefined,
    )
    .map((handler) => {
      const method =
        RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
      const path = Reflect.getMetadata(PATH_METADATA, handler) as string;
      return `${method} ${path}`;
    })
    .sort();
}

/** The argument names each propose tool's schema shows the model. */
function toolArgs(): Record<ProposeTool, string[]> {
  const stub = (name: string) =>
    ({
      name,
      permission: 'x',
      module: null,
      effect: 'propose',
    }) as unknown as ActTool;
  const tools = actProposeTools(
    [stub('create_task'), stub('create_event')],
    {} as ActService,
  );
  const argsOf = (name: ProposeTool) => {
    const tool = tools.find((item) => item.name === name);
    if (!tool) throw new Error(`no ${name}`);
    const schema = z.toJSONSchema(tool.input) as {
      properties: Record<string, unknown>;
    };
    return Object.keys(schema.properties);
  };
  return {
    create_task: argsOf('create_task'),
    create_event: argsOf('create_event'),
  };
}

const CASES: {
  name: string;
  actual: () => string[];
  table: Record<string, Coverage>;
  tool: ProposeTool | null;
}[] = [
  {
    name: 'CreateTaskDto',
    actual: () => bodyFields(CreateTaskDto),
    table: CREATE_TASK,
    tool: 'create_task',
  },
  {
    name: 'UpdateTaskDto',
    actual: () => bodyFields(UpdateTaskDto),
    table: UPDATE_TASK,
    tool: null,
  },
  {
    name: 'CreateEventDto',
    actual: () => bodyFields(CreateEventDto),
    table: CREATE_EVENT,
    tool: 'create_event',
  },
  {
    name: 'UpdateEventDto',
    actual: () => bodyFields(UpdateEventDto),
    table: UPDATE_EVENT,
    tool: null,
  },
  {
    name: 'CreateOpenTaskDto',
    actual: () => bodyFields(CreateOpenTaskDto),
    table: CREATE_OPEN_TASK,
    tool: 'create_task',
  },
  {
    name: 'UpdateOpenTaskDto',
    actual: () => bodyFields(UpdateOpenTaskDto),
    table: UPDATE_OPEN_TASK,
    tool: null,
  },
  {
    name: 'MakeActionItemTaskDto',
    actual: () => bodyFields(MakeActionItemTaskDto),
    table: ACTION_ITEM_TASK,
    tool: 'create_task',
  },
  {
    name: 'TaskController',
    actual: () => routesOf(TaskController),
    table: TASK_ROUTES,
    tool: null,
  },
  {
    name: 'EventController',
    actual: () => routesOf(EventController),
    table: EVENT_ROUTES,
    tool: null,
  },
  {
    name: 'OpenTaskController',
    actual: () => routesOf(OpenTaskController),
    table: OPEN_TASK_ROUTES,
    tool: null,
  },
  {
    name: 'MeetingActionItemTasksController',
    actual: () => routesOf(MeetingActionItemTasksController),
    table: ACTION_ITEM_ROUTES,
    tool: null,
  },
];

describe('Frapp AI keeps up with what a member can do to a task or an event (#6311)', () => {
  const args = toolArgs();

  it.each(CASES)(
    'gives every field or route of $name an entry, and none it lacks',
    ({ actual, table }) => {
      // A failure here: add the new field or route to this file's table as
      // covered (`arg`), a `gap` with its sub-issue of #6311, or `excluded`
      // with the reason.
      expect(Object.keys(table).sort()).toEqual(actual());
    },
  );

  it.each(CASES)(
    "names in $name only arguments a tool's schema really takes",
    ({ table, tool }) => {
      for (const [field, coverage] of Object.entries(table)) {
        if (!('arg' in coverage)) continue;
        const via = coverage.tool ?? tool;
        if (!via) throw new Error(`${field}: name the tool that takes it`);
        expect(args[via]).toContain(coverage.arg);
      }
    },
  );
});
