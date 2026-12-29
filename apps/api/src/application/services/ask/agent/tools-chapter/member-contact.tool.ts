import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { writableEmail } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import { MemberService } from '../../../member.service';
import type {
  AgentContact,
  AgentReadTool,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import {
  matchMembers,
  NICKNAME_MATCH,
  nothing,
  People,
  plainName,
  withNicknames,
  wordsArg,
} from './chapter-tool-kit';

const input = z.object({
  name: wordsArg(
    "The person's name, part of it, or the nickname the chapter shows for them. For example: Jordan, Lee, Jordan Lee.",
  ),
});
type Args = z.infer<typeof input>;

/**
 * A member's email and phone number for the asker (Paul, 2026-12-03: Ask
 * refused an email the asker could already read on the profile). The same
 * read as the profile (`GET /v1/members/by-user/:userId`, `members:view`):
 * anyone who can open a member's profile sees both there.
 *
 * **The model never sees them** (`spec/behavior/ai.md` § Live structured
 * data). The result carries no source and a note with no member text; the
 * email and phone go out as {@link AgentContact} cards, which the loop keeps
 * beside the result and the server puts under the answer. So the privacy
 * policy's line that no phone number or email is sent to an AI provider
 * stays true. The note tells the model whose card is shown, by the display
 * name the roster already gives it, so it can name them with @ (linked by
 * the result's entities).
 *
 * One card, for one member: a name that fits several gives none, and the
 * model asks which one is meant, as `find_member` has it do.
 */
@Injectable()
export class MemberContactAgentTool implements AgentReadTool<Args> {
  readonly name = 'member_contact';
  readonly description =
    "Shows the member asking a contact card with one person's email address and phone number, under your answer, when they ask how to reach someone or for someone's email or phone. You never see the address or the number, and you never write one: after it, your answer is one short sentence that says how to reach them, by name, on the card below, and nothing else about them.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = null;
  readonly effect = 'read' as const;
  readonly input = input;
  readonly reading = 'Looking up contact details';

  constructor(private readonly members: MemberService) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    if (!plainName(args.name)) {
      return nothing(context, 'Give a name to look up.');
    }
    // Matched on names alone, as `find_member` matches: the directory's own
    // search also matches emails.
    const [profiles, roster] = await Promise.all([
      this.members.findProfilesByChapter(context.chapterId),
      this.members.findRosterByChapter(context.chapterId),
    ]);
    const { matches, byNickname } = matchMembers(
      withNicknames(profiles, roster),
      args.name,
    );
    if (matches.length === 0) {
      return nothing(
        context,
        'No member matches that name, so no contact card is shown.',
      );
    }
    const people = new People(matches);
    if (matches.length > 1) {
      // Named, so the model can ask which one; no card for any of them.
      const names = matches.map((profile) => people.name(profile.user_id));
      return {
        chapterId: context.chapterId,
        sources: [],
        entities: people.entities(names.join('\n')),
        note: `${matches.length} members match that name, so no contact card is shown: ${names.join('; ')}. Ask the member which one they mean, naming them, and call again with the full name.`,
        leftOut: [],
      };
    }
    const [profile] = matches;
    const name = people.name(profile.user_id);
    const matched = byNickname.has(profile.user_id)
      ? ` ${NICKNAME_MATCH}.`
      : '';
    const contact = {
      userId: profile.user_id,
      name: profile.display_name,
      email: writableEmail(profile.email),
      phone: profile.phone?.trim() || null,
    } satisfies AgentContact;
    // An Apple sign-in may leave no address a person can be written to (#8922).
    if (!contact.email && !contact.phone) {
      return {
        ...nothing(
          context,
          `${name} has no email or phone number on Frapp that others can use, so no contact card is shown.${matched}`,
        ),
        entities: people.entities(name),
      };
    }
    return {
      chapterId: context.chapterId,
      sources: [],
      entities: people.entities(name),
      contacts: [contact],
      note: `${contactNote(name, contact)}${matched}`,
      leftOut: [],
    };
  }
}

/** What the model is told the card holds, never the details themselves. */
function contactNote(
  name: string,
  contact: { email: string | null; phone: string | null },
): string {
  const card = (holds: string) =>
    `The contact card of ${name}, with their ${holds}, is shown under your answer.`;
  if (!contact.email) {
    return `${card('phone number')} They have no email others can use.`;
  }
  return contact.phone
    ? card('email and phone number')
    : `${card('email')} They have not added a phone number.`;
}
