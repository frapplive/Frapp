import { Injectable } from '@nestjs/common';
import { MEMBERS_LINK_PATH, memberWebHref } from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import {
  matchByName,
  wordsArg,
} from '../../ask/agent/tools-chapter/chapter-tool-kit';
import { roleNames, rolesHeld } from '../../ask/agent/tools-chapter/people';
import { oneLine } from '../../ask/ask-lines';
import { MemberService } from '../../member.service';
import { RbacService } from '../../rbac.service';
import { capped, item, type AppAnswer } from '../app-answer';
import type { AppTool, AppToolContext } from '../app-tool';

const input = z.object({
  role: wordsArg(
    'The role, office or area, in a word or two: treasurer, philanthropy, social chair. Empty lists the roles the chapter has.',
  ),
});
type Args = z.infer<typeof input>;

/**
 * Who holds a role: `GET /v1/members` with `GET /v1/roles`, as the Directory
 * reads them. Names and roles only, never how to reach someone.
 */
@Injectable()
export class RoleHoldersAppTool implements AppTool<Args> {
  readonly name = 'role_holders';
  readonly title = 'Who to ask';
  readonly description =
    'Who in the chapter holds a role, office or committee chair, for questions like who handles philanthropy or who is the treasurer. Gives names and roles, never contact details.';
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = null;
  readonly input = input;

  constructor(
    private readonly members: MemberService,
    private readonly rbac: RbacService,
  ) {}

  async run(args: Args, context: AppToolContext): Promise<AppAnswer> {
    const names = roleNames(await this.rbac.findByChapter(context.chapterId));
    const wanted = new Map(
      matchByName([...names], ([, name]) => name, args.role),
    );
    const chapter = oneLine(context.chapter.name);
    if (wanted.size === 0) {
      return {
        title: args.role ? 'No role by that name' : 'Roles',
        detail: chapter,
        groups: [],
        more: 0,
        note: `The chapter's roles are: ${[...names.values()].join(', ')}.`,
        open: { label: 'Open in Frapp', url: MEMBERS_LINK_PATH },
      };
    }
    const holders = (
      await this.members.findProfilesByChapter(context.chapterId)
    )
      .map((profile) => ({ profile, held: rolesHeld(profile, wanted) }))
      .filter(({ held }) => held.length > 0)
      .sort((a, b) =>
        a.profile.display_name.localeCompare(b.profile.display_name),
      );
    const role = wanted.size === 1 ? [...wanted.values()][0] : null;
    const { shown, more } = capped(holders);
    return {
      title: role ?? (holders.length > 0 ? 'Who to ask' : 'Nobody right now'),
      detail: holders.length === 0 && role ? 'Nobody holds it' : chapter,
      groups:
        shown.length > 0
          ? [
              {
                heading: null,
                items: shown.map(({ profile, held }) => {
                  const name = oneLine(profile.display_name);
                  return item('person', name, {
                    person: name,
                    detail: held.join(', '),
                  });
                }),
              },
            ]
          : [],
      more,
      note:
        wanted.size > 1
          ? `Roles that fit: ${[...wanted.values()].join(', ')}.`
          : null,
      open: {
        label: 'Open in Frapp',
        url:
          holders.length === 1
            ? memberWebHref(holders[0].profile.user_id)
            : MEMBERS_LINK_PATH,
      },
    };
  }
}
