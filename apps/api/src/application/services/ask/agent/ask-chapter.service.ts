import { Injectable, Logger } from '@nestjs/common';
import {
  isBaseRole,
  isModuleEnabled,
  isOfficeRole,
  sortRolesByRank,
  tierPositionsOf,
  type TierPositions,
} from '@repo/validation';
import type { LanguageModelSource } from '#domain/adapters/language-model.interface';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import type { Role, RoleTier } from '#domain/entities/role.entity';
import { MemberService } from '../../member.service';
import { RbacService } from '../../rbac.service';
import { RoleTierService } from '../../role-tier.service';
import { nameInLine, oneLine } from '../ask-lines';
import { holdsPermissionOf } from '../ask-tool';
import type {
  AgentEntity,
  AgentProposeTool,
  AgentReadTool,
  AgentToolContext,
} from './agent-tool';
import { ASK_CHAPTER_SOURCE_TITLE } from './ask-agent-prompt';
import { People } from './tools-chapter/chapter-tool-kit';
import { roleNames, whoCan } from './tools-chapter/people';
import {
  ConversationScope,
  type OpenChannel,
} from './tools-conversations/conversation-scope';

/** The id of the block. Never one a tool's source has. */
export const ASK_CHAPTER_SOURCE_ID = 'chapter';

/** Channels listed at most, and how much of a description each keeps. */
const CHANNELS_MAX = 60;
const DESCRIPTION_MAX = 90;
/** Offices listed at most, and the most holders one is given by name. */
const OFFICES_MAX = 40;
const OFFICE_HOLDERS_MAX = 4;

/**
 * Said with what is in it: told only that "the backwork library" was closed,
 * the model searched elsewhere for old exams.
 */
const BACKWORK_WORDS =
  'the backwork library (old exams, quizzes, homework and notes)';

/**
 * What each read that a role can lack covers, in the words a member would
 * use. A tool that is not here is one every member with `members:view` has,
 * so it is only ever missing because the chapter turned its feature off.
 */
const CLOSED_WITHOUT_PERMISSION: Readonly<Record<string, string>> = {
  chapter_tasks: "other members' tasks",
  event_attendance: 'who came to an event',
  attendance_summary: "each member's attendance added up over many events",
  find_backwork: BACKWORK_WORDS,
};

/**
 * What each card changes, as something a member does. Whoever made an event
 * may edit it without the permission (`EventService.assertMayUpdate`), so
 * that one says only what the permission adds.
 */
const CARD_ACTIONS: Readonly<Record<string, string>> = {
  create_task: 'give tasks to others',
  give_points: 'give or take away points',
  create_event: 'add events to the calendar',
  edit_event: 'change events someone else made',
  add_agenda_items: "add to an event's agenda",
};

/** A module's reads, in the words a member would use when it is off. */
const MODULE_WORDS: Readonly<Record<string, string>> = {
  backwork: BACKWORK_WORDS,
  documents: 'documents',
  events: 'the calendar and attendance',
  hours: 'service hours',
  meetings: 'meetings and minutes',
  points: 'points',
  tasks: 'tasks',
};

/**
 * What no tool reads for anyone (`spec/behavior/ai.md` § Explicit non-goals,
 * § Live structured data). Without it the model looks, finds nothing, and
 * tells the member there is nothing.
 *
 * Dues are apart from the rest: Frapp has none, but a record or an officer's
 * message the member may read can say, so a search is right and only its
 * miss is a closed door. It holds for every chapter: what one chapter's
 * bylaws say is never stated here.
 */
const CLOSED_TO_ALL =
  "You read none of these for any member: direct and group messages; people being considered for membership; standards meetings and hearings (the bylaws may say who holds those records); and how a poll came out. Frapp keeps no record of dues. A search can find what they cost, when they were due, or an officer's message about who owes. If none says whether the person asked about has paid, you can't see it: say that and who keeps dues, and give no totals in its place.";

/** What the block tells `AskService` beside the text. */
export interface AskChapterPart {
  /** Read beside the question like the asker block: never cited. */
  source: LanguageModelSource;
  /** The members it names, so an answer that says who to ask links them. */
  entities: AgentEntity[];
}

/**
 * What Frapp can open for this member, told to the model before it reads
 * (2026-12-28). A tool a member may not use is never offered, so until now
 * nothing said it was missing: asked for an old midterm, the model searched
 * the channels and answered that the chapter has none. This says what is
 * closed to them and who can open it, what they can't do and who can, which
 * channels they are in, and who holds each office. A card is missing in the
 * same silence: without its line, a member who may not give out tasks was
 * told the steps for it.
 *
 * It tells the model nothing its member could not read: the channels are
 * their own channel list, and the offices and which roles can open what are
 * the roster and the roles page, both behind `members:view`. A channel they
 * are not in is not named, only that there may be some.
 *
 * It is context, like who is asking: never cited, and a fact in the answer
 * still needs a tool's source. Names, roles and channel descriptions are
 * text members wrote, so each is flattened to one line and it all travels as
 * data (`frapp-internal/security/ai-injection-controls.mdx` C1).
 */
@Injectable()
export class AskChapterService {
  private readonly logger = new Logger(AskChapterService.name);

  constructor(
    private readonly scope: ConversationScope,
    private readonly members: MemberService,
    private readonly rbac: RbacService,
    private readonly tiers: RoleTierService,
  ) {}

  /**
   * Never throws: a turn without part of the block knows less, and still
   * answers.
   */
  async read(
    context: AgentToolContext,
    /** Every read tool there is, and the ones this member was offered. */
    all: readonly AgentReadTool[],
    offered: readonly AgentReadTool[],
    /** Every card there is, whether or not this client draws them. */
    cards: readonly AgentProposeTool[],
  ): Promise<AskChapterPart | null> {
    const held = context.permissions;
    if (!held.has(WILDCARD) && !held.has(SystemPermissions.MEMBERS_VIEW)) {
      return null;
    }
    const [channels, roles, tiers, profiles] = await Promise.all([
      this.part<readonly OpenChannel[] | null>(
        'channels',
        this.scope.openChannels(context),
        null,
      ),
      this.part(
        'roles',
        this.rbac.findByChapter(context.chapterId),
        [] as Role[],
      ),
      this.part('tiers', this.tiers.list(context.chapterId), [] as RoleTier[]),
      this.part(
        'members',
        this.members.findProfilesByChapter(context.chapterId),
        [],
      ),
    ]);
    const people = new People(profiles);
    const chapter: ChapterRoles = { roles, positions: tierPositionsOf(tiers) };
    const offices = officeLines(chapter, profiles, people);
    const lines = [
      ...closedLines(all, offered, chapter, context),
      ...actionLines(cards, chapter, context),
      CLOSED_TO_ALL,
      ...(channels ? [channelsLine(channels)] : []),
      ...(offices.length > 0
        ? [`Who holds each office: ${offices.join('; ')}.`]
        : []),
    ];
    const text = lines.join('\n');
    return {
      source: {
        id: ASK_CHAPTER_SOURCE_ID,
        title: ASK_CHAPTER_SOURCE_TITLE,
        text,
      },
      entities: [
        ...people.entities(text),
        ...(channels ?? []).map((channel) => ({
          type: 'channel' as const,
          id: channel.id,
          // As the line writes it, or `#Exec 2026` in an answer names no
          // channel called "Exec (2026)".
          name: nameInLine(channel.name),
        })),
      ],
    };
  }

  private async part<T>(what: string, read: Promise<T>, none: T): Promise<T> {
    try {
      return await read;
    } catch (error) {
      this.logger.warn(
        `Ask: the ${what} beside the question could not be read (${
          error instanceof Error ? error.name : 'unknown'
        }); answering without them`,
      );
      return none;
    }
  }
}

/** The chapter's roles, and the rank of the tiers they sit in. */
interface ChapterRoles {
  roles: readonly Role[];
  positions: TierPositions;
}

/** What this member can't open, one line for each set of roles that can. */
function closedLines(
  all: readonly AgentReadTool[],
  offered: readonly AgentReadTool[],
  { roles, positions }: ChapterRoles,
  context: AgentToolContext,
): string[] {
  const may = new Set(offered.map((tool) => tool.name));
  const off = new Set<string>();
  const closed = new Map<string, string[]>();
  for (const tool of all) {
    if (may.has(tool.name)) continue;
    if (
      tool.module !== null &&
      !isModuleEnabled(context.enabledModules, tool.module)
    ) {
      const words = MODULE_WORDS[tool.module];
      if (words) off.add(words);
      continue;
    }
    const words = CLOSED_WITHOUT_PERMISSION[tool.name];
    if (!words) continue;
    const who = whoCan(tool, roles, positions);
    closed.set(who, [...(closed.get(who) ?? []), words]);
  }
  const summary = CLOSED_WITHOUT_PERMISSION.attendance_summary;
  return [
    ...[...closed].map(([who, words]) =>
      [
        `Closed to this member: ${words.join('; ')}.`,
        who ? `Roles that can open it: ${who}.` : null,
        // The nearest thing that is open, or the line is read as covering it.
        words.includes(summary) && may.has('event_attendance')
          ? 'Who came to one event is open to them.'
          : null,
      ]
        .filter(Boolean)
        .join(' '),
    ),
    ...(off.size > 0
      ? [`Turned off in this chapter's Frapp: ${[...off].join('; ')}.`]
      : []),
  ];
}

/**
 * What this member's roles don't let them do, and who can, one line for each
 * set of roles. Told from their permissions, never from which cards were
 * offered: an older app is offered none, and a feature the chapter turned off
 * is no matter of permission.
 */
function actionLines(
  cards: readonly AgentProposeTool[],
  { roles, positions }: ChapterRoles,
  context: AgentToolContext,
): string[] {
  const held = context.permissions;
  const can: string[] = [];
  const cannot = new Map<string, string[]>();
  for (const card of cards) {
    const action = CARD_ACTIONS[card.name];
    if (
      !action ||
      (card.module !== null &&
        !isModuleEnabled(context.enabledModules, card.module))
    ) {
      continue;
    }
    if (holdsPermissionOf(card, held)) {
      can.push(action);
      continue;
    }
    const who = whoCan(card, roles, positions);
    cannot.set(who, [...(cannot.get(who) ?? []), action]);
  }
  const mayAct = holdsPermissionOf(
    { permission: SystemPermissions.AI_ACT },
    held,
  );
  return [
    ...[...cannot].map(
      ([who, actions]) =>
        `This member can't ${EITHER.format(actions)}.${who ? ` Roles that can: ${who}.` : ''}`,
    ),
    // Every card is behind `ai:act` too, and lacking that alone takes nothing
    // from what they may do by hand.
    ...(!mayAct && can.length > 0
      ? [
          `You can't make changes for this member, but in the app they can ${BOTH.format(can)}.`,
        ]
      : []),
  ];
}

const EITHER = new Intl.ListFormat('en', { type: 'disjunction' });
const BOTH = new Intl.ListFormat('en', { type: 'conjunction' });

function channelsLine(channels: readonly OpenChannel[]): string {
  if (channels.length === 0) {
    return 'This member can open no channel here.';
  }
  const listed = channels.slice(0, CHANNELS_MAX).map((channel) => {
    const about = oneLine(channel.description);
    const cut =
      about.length > DESCRIPTION_MAX
        ? `${about.slice(0, DESCRIPTION_MAX).trimEnd()}...`
        : about;
    return `#${nameInLine(channel.name)}${cut ? ` (${cut})` : ''}`;
  });
  const more = channels.length - listed.length;
  return `Channels this member can open: ${listed.join(', ')}${
    more > 0 ? `, and ${more} more` : ''
  }. They can open no other channel: what is said in any other, such as one for exec or a committee, is closed to them. You can't tell which others there are.`;
}

/**
 * "Treasurer: Rowan Price", highest office first. What an office is is the
 * apps' rule for a member's title (`isOfficeRole`), so a tag members pick
 * ("Second Floor") is none, however few hold it. Nor is New Member, which
 * can sit in a tier. One held by many is counted, not left out: the roster
 * has who they are.
 */
function officeLines(
  { roles, positions }: ChapterRoles,
  profiles: readonly {
    user_id: string;
    role_ids: readonly string[];
    custom_role_ids?: readonly string[] | null;
  }[],
  people: People,
): string[] {
  const names = roleNames(roles);
  return sortRolesByRank(roles, positions)
    .filter((role) => isOfficeRole(role, positions) && !isBaseRole(role))
    .flatMap((role) => {
      const name = names.get(role.id);
      if (!name) return [];
      const holders = profiles.filter((profile) =>
        [...profile.role_ids, ...(profile.custom_role_ids ?? [])].includes(
          role.id,
        ),
      );
      if (holders.length === 0) return [];
      return [
        `${name}: ${
          holders.length > OFFICE_HOLDERS_MAX
            ? `${holders.length} members`
            : holders.map((one) => people.name(one.user_id)).join(', ')
        }`,
      ];
    })
    .slice(0, OFFICES_MAX);
}
