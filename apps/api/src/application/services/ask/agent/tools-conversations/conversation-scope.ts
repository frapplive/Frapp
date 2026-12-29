import { Injectable } from '@nestjs/common';
import { CHAPTER_CHANNEL_TYPES } from '#domain/utils/chat-catch-up';
import { ChatChannelReadsService } from '../../../chat-channel-reads.service';
import { MemberService } from '../../../member.service';
import { RbacService } from '../../../rbac.service';
import type { AgentToolContext } from '../agent-tool';
import { nameInLine } from '../../ask-lines';
import {
  matchMembers,
  NICKNAME_MATCH,
} from '../tools-chapter/chapter-tool-kit';
import { roleNames, rolesHeld } from '../tools-chapter/people';

/** A chapter channel the asker can open. */
export interface OpenChannel {
  id: string;
  name: string;
  description: string | null;
}

export type MemberMatch =
  | {
      status: 'found';
      userId: string;
      /** The member's real name, when only their nickname matched. */
      nicknameOf?: string;
      /** The member's real name, when only part of a word of it was typed. */
      partOf?: string;
    }
  | { status: 'none' }
  /** More than one member fits what was typed. Never which. */
  | { status: 'several'; count: number };

const CHANNEL_TYPES: readonly string[] = CHAPTER_CHANNEL_TYPES;

const ASKER_WORDS = new Set(['me', 'myself', 'i', 'mine']);

function folded(text: string): string {
  return text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Turns the names a model writes into the ids a read needs (#4900), inside
 * what the asker can open.
 *
 * **Why names, not ids.** The model is shown names: a source's line reads
 * "Jordan Lee in #general", and an answer writes `@Jordan Lee` and
 * `#general` (`../agent-tool.ts`). It never sees a member's or a channel's
 * id, and a tool that asked for one would have the model copy 36 characters
 * out of nowhere. So `channel` and `from` are names, and they are matched
 * here against the list the asker already has: the channels their own
 * channel list shows, and the roster. A name that matches nothing reads
 * nothing; it cannot reach a channel the asker is not in, because that
 * channel is not in the list it is matched against.
 *
 * Both reads are the routes' own (`GET /v1/channels`, `GET /v1/members`'
 * roster), through the services those routes call.
 */
@Injectable()
export class ConversationScope {
  constructor(
    private readonly channelReads: ChatChannelReadsService,
    private readonly members: MemberService,
    private readonly rbac: RbacService,
  ) {}

  /**
   * The roles each of these members holds, by user id, as the roster tool
   * names them (#5170): an officer's announcement reads as the treasurer's,
   * and the model weighs it as that. Every tool that shows messages already
   * needs `members:view`, the roster's own permission, so this shows nothing
   * the asker could not read with `roster`. A member with no role but
   * Everyone has no entry. Never a contact detail: only role names.
   *
   * Roles only add context to a line, so this never fails a read: one
   * membership row per distinct author (not the chapter's whole roster), and
   * an author whose row or the roles can't be read just has no entry, as
   * `MemberService.findRosterByChapter` paints a name plain when its roles
   * read fails.
   */
  async authorRoles(
    context: AgentToolContext,
    userIds: readonly string[],
  ): Promise<Map<string, string[]>> {
    const wanted = [...new Set(userIds)];
    const held = new Map<string, string[]>();
    if (wanted.length === 0) return held;
    const [roles, rows] = await Promise.all([
      this.rbac.findByChapter(context.chapterId).catch(() => null),
      Promise.allSettled(
        wanted.map((userId) =>
          this.members.findByUserAndChapter(userId, context.chapterId),
        ),
      ),
    ]);
    if (!roles) return held;
    const names = roleNames(roles);
    rows.forEach((row, index) => {
      if (row.status !== 'fulfilled') return;
      const list = rolesHeld(row.value, names);
      if (list.length > 0) held.set(wanted[index], list);
    });
    return held;
  }

  /**
   * The chapter channels this asker can open, as their channel list has
   * them. Direct messages, group DMs and the audit log are never among
   * them: no tool reads those, whoever asks.
   */
  async openChannels(context: AgentToolContext): Promise<OpenChannel[]> {
    const channels = await this.channelReads.list(
      context.chapterId,
      context.userId,
    );
    return channels
      .filter(
        (channel) =>
          channel.chapter_id === context.chapterId &&
          CHANNEL_TYPES.includes(channel.type) &&
          !channel.is_audit_log,
      )
      .map((channel) => ({
        id: channel.id,
        name: channel.name,
        description: channel.description,
      }));
  }

  /**
   * The open channel a model named, with or without its `#`: as the chapter
   * wrote its name, or as a line gives it (`nameInLine`).
   */
  findChannel(
    channels: readonly OpenChannel[],
    name: string,
  ): OpenChannel | null {
    const wanted = folded(name.replace(/^#+/, ''));
    if (!wanted) return null;
    return (
      channels.find((channel) => folded(channel.name) === wanted) ??
      channels.find((channel) => folded(nameInLine(channel.name)) === wanted) ??
      channels.find((channel) => channel.id === wanted) ??
      null
    );
  }

  /**
   * The member a model named. "me" is the asker. Otherwise the roster, read
   * as every other tool reads a name (`matchMembers`), and only when exactly
   * one member fits.
   */
  async findMember(
    context: AgentToolContext,
    name: string,
  ): Promise<MemberMatch> {
    const wanted = folded(name.replace(/^@+/, ''));
    if (ASKER_WORDS.has(wanted)) {
      return { status: 'found', userId: context.userId };
    }
    const { matches, byNickname, byPart } = matchMembers(
      await this.members.findRosterByChapter(context.chapterId),
      wanted,
    );
    if (matches.length === 0) return { status: 'none' };
    if (matches.length > 1) return { status: 'several', count: matches.length };
    const [match] = matches;
    return {
      status: 'found',
      userId: match.user_id,
      ...(byNickname.has(match.user_id)
        ? { nicknameOf: match.display_name }
        : byPart
          ? { partOf: match.display_name }
          : {}),
    };
  }
}

/**
 * Who a tool took a name for, or null when it was the member's own: a
 * nickname and "ann" for Hannah both read somebody the asker may not have
 * meant, and a search that finds nothing shows no name to tell by.
 */
export function takenForNote(
  match: Extract<MemberMatch, { status: 'found' }>,
): string | null {
  if (match.nicknameOf) {
    return `${NICKNAME_MATCH}: this is ${nameInLine(match.nicknameOf)}.`;
  }
  return match.partOf
    ? `Matches part of a name: this is ${nameInLine(match.partOf)}.`
    : null;
}

/** What a tool says when a named member cannot be told apart or found. */
export function memberNote(match: Exclude<MemberMatch, { status: 'found' }>) {
  return match.status === 'several'
    ? `${match.count} members match that name. Use the full name as the roster writes it.`
    : 'No member of this chapter has that name. Use the name as the roster writes it.';
}

export const NO_SUCH_CHANNEL_NOTE =
  'There is no channel by that name among the ones you can open. list_channels shows them.';
