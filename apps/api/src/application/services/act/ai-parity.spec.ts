import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { getMetadataStorage } from 'class-validator';
import { z } from 'zod';
import { EventController } from '../../../interface/controllers/event.controller';
import { TaskController } from '../../../interface/controllers/task.controller';
import {
  CreateEventDto,
  UpdateEventDto,
} from '../../../interface/dtos/event.dto';
import { CreateTaskDto, UpdateTaskDto } from '../../../interface/dtos/task.dto';
import { actProposeTools } from './act-agent-tools';
import type { ActTool } from './act-tool';
import type { ActService } from './act.service';

/**
 * Frapp AI keeps up with what a member can do to a task or an event (#6311,
 * Paul 2026-11-30: "it can do anything basically that the human would be
 * able to do in the same scenario"). `spec/behavior/ai.md` § What Frapp AI
 * can do to a task or an event is the readable table; this file is the
 * field-by-field record, and the guard that keeps it true.
 *
 * Every field of the task and event create and update bodies, and every
 * route on the task and event controllers, has one entry:
 *
 * - `arg`: a propose tool takes it, under that argument name. The test
 *   checks the argument is really in the tool's schema, so a tool can't drop
 *   it either.
 * - `read`: a GET route an Ask read tool answers.
 * - `gap`: not covered yet; the open sub-issue of #6311 that covers it.
 * - `excluded`: left out on purpose, and why.
 *
 * **A new field or route fails this spec until it gets an entry.** The
 * `satisfies Record<keyof Dto, Coverage>` fails `check-types` too. The AI
 * acts with the asking member's permissions (`act-tool.ts`), so covering a
 * field never widens what anyone may do.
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

const CHAT_KEY =
  'An idempotency key a chat client makes for its optimistic card; it travels with channel_id.';

const CREATE_TASK = {
  title: { arg: 'title' },
  description: { arg: 'details' },
  assignee_id: { arg: 'people', note: 'one member named' },
  assignee_ids: { arg: 'people', note: 'several members named' },
  audience: { arg: 'for_set' },
  audience_role_id: { arg: 'for_set' },
  audience_group_id: { arg: 'for_set' },
  audience_tier_id: { arg: 'for_set' },
  followed_by: { arg: 'from' },
  attachments: { gap: TASK_CREATE_REST },
  due_date: { arg: 'due_date', note: 'left out: no due date (#6310)' },
  due_at: { arg: 'due_time' },
  subtasks: { arg: 'steps' },
  point_reward: { arg: 'points' },
  reference_photo_paths: { gap: TASK_CREATE_REST },
  proof_kind: { arg: 'proof' },
  fixed_deadline: { gap: TASK_CREATE_REST },
  recurrence_rule: { gap: TASK_CREATE_REST },
  channel_id: { gap: TASK_CREATE_REST },
  client_message_id: { excluded: CHAT_KEY },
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
  notes: { gap: EVENT_CREATE_REST },
  agenda: { gap: EVENT_CREATE_REST },
  attachments: { gap: EVENT_CREATE_REST },
  check_in_zone: { gap: EVENT_CREATE_REST },
  check_in_zone_name: { gap: EVENT_CREATE_REST },
  check_in_opens_minutes: { gap: EVENT_CREATE_REST },
  event_type_id: { arg: 'event_type' },
  channel_id: { gap: EVENT_CREATE_REST },
  client_message_id: { excluded: CHAT_KEY },
} satisfies Record<keyof CreateEventDto, Coverage>;

const UPDATE_EVENT = Object.fromEntries(
  (
    [
      'name',
      'description',
      'location',
      'start_time',
      'end_time',
      'timing',
      'start_date',
      'end_date',
      'is_tentative',
      'calendar_only',
      'point_value',
      'is_mandatory',
      'recurrence_rule',
      'required_role_ids',
      'optional_role_ids',
      'excluded_role_ids',
      'others_invited',
      'notes',
      'agenda',
      'attachments',
      'attachments_all_kinds',
      'check_in_zone',
      'check_in_zone_name',
      'check_in_opens_minutes',
      'event_type_id',
      'scope',
    ] as const satisfies readonly (keyof UpdateEventDto)[]
  ).map((field) => [field, { gap: EDIT_DELETE_EVENT }]),
) as Record<keyof UpdateEventDto, Coverage>;

/** By `METHOD path`, as the controller declares it. */
const TASK_ROUTES: Record<string, Coverage> = {
  'GET /': { read: 'chapter_tasks, my_tasks' },
  'GET extension-requests/blocked': { gap: TASK_FOLLOW_THROUGH },
  'POST extension-requests/restore': { gap: TASK_FOLLOW_THROUGH },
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
];

describe('Frapp AI keeps up with what a member can do to a task or an event (#6311)', () => {
  const args = toolArgs();

  it.each(CASES)(
    'gives every field or route of $name an entry, and none it lacks',
    ({ actual, table }) => {
      // A failure here: add the new field or route to this file's table as
      // covered (`arg`), a `gap` with its sub-issue of #6311, or `excluded`
      // with the reason, and to `spec/behavior/ai.md`'s table.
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

  it('points every gap at an open slice of #6311', () => {
    const slices = new Set([
      EDIT_TASK,
      DELETE_TASK,
      TASK_CREATE_REST,
      EDIT_DELETE_EVENT,
      EVENT_CREATE_REST,
      TASK_FOLLOW_THROUGH,
    ]);
    for (const { table } of CASES) {
      for (const coverage of Object.values(table)) {
        if ('gap' in coverage) expect(slices).toContain(coverage.gap);
      }
    }
  });
});
