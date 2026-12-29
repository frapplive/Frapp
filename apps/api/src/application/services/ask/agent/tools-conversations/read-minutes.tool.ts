import { Injectable } from '@nestjs/common';
import {
  MEETING_SECTIONS,
  type MeetingContent,
  type MeetingSectionKey,
} from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import { CorpusRetrievalService } from '../../../corpus/corpus-retrieval.service';
import { minutesTitle } from '../../../corpus/meeting-minutes-corpus-source';
import { MeetingService, type MeetingView } from '../../../meeting.service';
import { MemberService } from '../../../member.service';
import { recordFactsLine } from '../../ask-lines';
import {
  AGENT_RESULT_MAX_CHARS,
  type AgentEntity,
  type AgentReadTool,
  type AgentSource,
  type AgentToolContext,
  type AgentToolResult,
} from '../agent-tool';
import { cutPoint, partArg } from '../long-text';
import {
  distinctEntities,
  flat,
  label,
  longDay,
  nothing,
  recordId,
} from './conversation-lines';
import { MINUTES_SOURCE_TYPE } from './search-records.tool';
import { actionItemNamedMembers } from '#domain/utils/minutes-action-item-who';
import { NotFoundError } from '#domain/errors/domain-error';

/** A decision or an action item is at most 1,000 characters as stored. */
const ITEM_TEXT_MAX = 1000;

const SECTION_LABEL = new Map<string, string>(
  MEETING_SECTIONS.map((section) => [section.key, section.label]),
);

const input = z.object({
  meeting: z
    .string()
    .min(1)
    .max(160)
    .describe(
      'The id of a minutes source from an earlier result ("meeting:..."), from list_meetings or search_records.',
    ),
  part: partArg('long minutes'),
});
type Args = z.infer<typeof input>;

/** Room left at the end of a part worth starting the next section in. */
const SECTION_START_MIN = 400;

/**
 * Minutes as parts that each fit one result, in order. A section that
 * crosses into the next part is cut between lines, or between words, and
 * every piece after the first has an id of its own: a turn keeps one text
 * per id.
 */
export function minutesParts(sources: readonly AgentSource[]): AgentSource[][] {
  const parts: AgentSource[][] = [[]];
  let room = AGENT_RESULT_MAX_CHARS;
  const nextPart = () => {
    parts.push([]);
    room = AGENT_RESULT_MAX_CHARS;
  };
  for (const source of sources) {
    let text = source.text;
    for (let piece = 1; text; piece += 1) {
      if (text.length > room && room < SECTION_START_MIN) nextPart();
      const at = text.length <= room ? text.length : cutPoint(text, room);
      const shown = text.slice(0, at);
      parts[parts.length - 1].push(
        piece === 1
          ? { ...source, text: shown }
          : {
              ...source,
              id: `${source.id}:${piece}`,
              detail: `${source.detail}, continued`,
              text: shown,
            },
      );
      room -= shown.length;
      text = text.slice(at).trimStart();
      if (text) nextPart();
    }
  }
  return parts;
}

const NOT_READABLE_NOTE =
  'Those minutes cannot be read: they are not there, or are not ones you can open.';

/**
 * One meeting's posted minutes in full, a part at a time, a source per section:
 * `GET /v1/meetings/:id`, through `MeetingService.get`, which is where who
 * may read minutes is decided (an Exec meeting's by who its event invites).
 * A meeting the asker cannot read, one in another chapter and one that is
 * not there all come back the same.
 *
 * Read live, not from the index, for what the index leaves out on purpose:
 * **who owns each action item**, by their name today, and whether the
 * asker was there. "What did I agree to do at chapter" is answered from
 * here.
 *
 * Only posted minutes. A draft is its author's until it posts
 * (`meetings.md`), and is not a source for anyone's answer, the author's
 * included.
 *
 * A decision and an action item are one line each, with the tool's words
 * first (the vote, the owner, the due day) and the officer's words after
 * the colon, so nothing typed into an item reads as its owner or its vote.
 */
@Injectable()
export class ReadMinutesTool implements AgentReadTool<Args> {
  readonly name = 'read_minutes';
  readonly description =
    "Reads one meeting's posted minutes in full, a part at a time when they are long: the summary, decisions with their votes, action items with who owns each and when it is due, the notes topic by topic, and the transcript of its recording when it has one. Takes the id of a minutes source from list_meetings or search_records.";
  readonly reading = 'Reading the minutes';
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'meetings';
  readonly effect = 'read' as const;
  readonly input = input;

  constructor(
    private readonly meetings: MeetingService,
    private readonly members: MemberService,
    private readonly retrieval: CorpusRetrievalService,
  ) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, userId, timeZone } = context;
    const meetingId = recordId(args.meeting, 'meeting');
    if (!meetingId) return nothing(chapterId, NOT_READABLE_NOTE);
    let view: MeetingView;
    try {
      view = await this.meetings.get(chapterId, meetingId, userId);
    } catch (error) {
      if (error instanceof NotFoundError) {
        return nothing(chapterId, NOT_READABLE_NOTE);
      }
      throw error;
    }
    const { meeting, content } = view;
    if (meeting.chapter_id !== chapterId) {
      return nothing(chapterId, NOT_READABLE_NOTE);
    }
    if (meeting.status !== 'posted') {
      return nothing(
        chapterId,
        'Those minutes are still a draft and have not been posted.',
      );
    }

    const owners = new Set(
      content.action_items.flatMap((item) => actionItemNamedMembers(item)),
    );
    const nameOf = new Map<string, string>();
    // Who posted them, by the rule a search's passages use
    // (`MeetingMinutesCorpusSource.describe`, #5180): read beside the
    // roster, and a failed read costs only those words.
    const [roster, facts] = await Promise.all([
      owners.size > 0 ? this.members.findRosterByChapter(chapterId) : [],
      this.retrieval.describe(chapterId, MINUTES_SOURCE_TYPE, [meeting.id]),
    ]);
    for (const entry of roster) {
      if (owners.has(entry.user_id)) {
        nameOf.set(entry.user_id, label(entry.display_name, 'A member'));
      }
    }
    const about = recordFactsLine(facts.get(meeting.id) ?? null);

    const title = minutesTitle(meeting);
    const entities: AgentEntity[] = [];
    const sources: AgentSource[] = [];
    for (const key of view.sections) {
      const text = this.section(key, view, content, {
        userId,
        timeZone,
        nameOf,
      });
      if (!text) continue;
      sources.push({
        id: `meeting:${meeting.id}:${key}`,
        kind: 'minutes',
        title,
        detail: SECTION_LABEL.get(key) ?? key,
        about,
        date: meeting.event_start_time,
        target: { type: 'meeting', meeting_id: meeting.id },
        text,
        chat: false,
        authorIds: [],
        audience: { type: 'meeting', id: meeting.id },
      });
    }
    // The transcript goes last: it is the longest, so the first part is what
    // an officer wrote, and search_records finds passages from it (#5410). As
    // readers see it, whoever asks (#9375).
    if (meeting.transcript?.trim()) {
      sources.push({
        id: `meeting:${meeting.id}:transcript`,
        kind: 'minutes',
        title,
        detail: 'Transcript',
        about,
        date: meeting.event_start_time,
        target: { type: 'meeting', meeting_id: meeting.id },
        text: meeting.transcript,
        chat: false,
        authorIds: [],
        audience: { type: 'meeting', id: meeting.id },
      });
    }
    if (sources.length === 0) {
      return nothing(chapterId, 'Those minutes have nothing written in them.');
    }
    const parts = minutesParts(sources);
    const part = parts[args.part - 1];
    if (!part) return nothing(chapterId, 'Those minutes have no such part.');
    // An owner is an entity when their action item is among what is shown,
    // and only when no other owner here goes by the same name: an answer
    // links a member by name, and one name must open one member.
    const items = part
      .filter((source) =>
        source.id.startsWith(`meeting:${meeting.id}:action_items`),
      )
      .map((source) => source.text)
      .join('\n');
    const named = [...nameOf.values()];
    for (const [id, name] of nameOf) {
      const alone = named.filter((other) => other === name).length === 1;
      if (alone && items.includes(name)) {
        entities.push({ type: 'member', id, name });
      }
    }
    return {
      chapterId,
      sources: part,
      entities: distinctEntities(entities),
      note:
        parts.length > 1
          ? `Part ${args.part} of ${parts.length}.${
              args.part < parts.length
                ? ` Pass part ${args.part + 1} for what follows, or find a passage in them with search_records.`
                : ''
            }`
          : null,
      leftOut: [],
    };
  }

  /** One section as text, or '' when it holds nothing. */
  private section(
    key: MeetingSectionKey,
    view: MeetingView,
    content: MeetingContent,
    with_: { userId: string; timeZone: string; nameOf: Map<string, string> },
  ): string {
    switch (key) {
      case 'attendees': {
        const attendees = view.attendees;
        if (!attendees) return '';
        const count = (n: number, word: string) => `${n} ${word}`;
        const you = attendees.present.includes(with_.userId)
          ? 'You were checked in as present.'
          : attendees.late.includes(with_.userId)
            ? 'You were checked in late.'
            : attendees.excused.includes(with_.userId)
              ? 'You were excused.'
              : 'You were not checked in.';
        // Counts and the asker's own row. The list of who was absent is an
        // officer's read, and is not handed over name by name.
        return `${count(attendees.present.length, 'present')}, ${count(attendees.late.length, 'late')}, ${count(attendees.excused.length, 'excused')}. ${you}`;
      }
      case 'decisions':
        return content.decisions
          .map((decision) =>
            decision.vote
              ? `Decision (vote: ${decision.vote.for} for, ${decision.vote.against} against, ${decision.vote.abstain} abstaining): ${flat(decision.text, ITEM_TEXT_MAX)}`
              : `Decision: ${flat(decision.text, ITEM_TEXT_MAX)}`,
          )
          .join('\n');
      case 'action_items':
        return content.action_items
          .map((item) => {
            // One member, several, or everyone the meeting invited (#6449).
            const named = actionItemNamedMembers(item);
            const names = named.flatMap((id) => with_.nameOf.get(id) ?? []);
            const gone = named.length - names.length;
            const facts = [
              item.audience === 'invited'
                ? 'for everyone the meeting invited'
                : names.length > 0
                  ? `for ${names.join(', ')}${
                      gone === 0
                        ? ''
                        : gone === 1
                          ? ' and a member no longer on the roster'
                          : ` and ${gone} members no longer on the roster`
                    }`
                  : named.length > 0
                    ? 'for a member no longer on the roster'
                    : 'with no owner named',
              item.due_date
                ? `due ${longDay(item.due_date, with_.timeZone)}`
                : 'with no due day',
            ];
            return `Action item ${facts.join(', ')}: ${flat(item.text, ITEM_TEXT_MAX)}`;
          })
          .join('\n');
      case 'tabled':
        return content.tabled
          .map((item) => `Tabled: ${flat(item.text, ITEM_TEXT_MAX)}`)
          .join('\n');
      case 'dates':
        return content.dates
          .map(
            (item) =>
              `${longDay(item.date, with_.timeZone)}: ${flat(item.text, ITEM_TEXT_MAX)}`,
          )
          .join('\n');
      default:
        return content[key].trim();
    }
  }
}
