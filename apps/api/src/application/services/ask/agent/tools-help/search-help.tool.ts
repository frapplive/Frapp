import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type {
  AgentReadTool,
  AgentSource,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import { fitSources, nothing } from '../tools-conversations/conversation-lines';
import { HelpSearch, loadHelpPages, type HelpPage } from './help-pages';

/** Whole pages handed over; each is a few hundred words. */
const PAGES = 4;

const ABOUT =
  "These pages say how Frapp works in every chapter. They hold nothing about this chapter's own people, records or settings.";

const input = z.object({
  query: z
    .string()
    .max(200)
    .default('')
    .describe(
      'What the member wants to do or know about Frapp, in a few words ("mute a channel", "invite new members"). Left empty, the titles of every help page.',
    ),
});
type Args = z.infer<typeof input>;

function helpSource(page: HelpPage): AgentSource {
  return {
    id: `help:${page.path}`,
    kind: 'help',
    title: page.title,
    detail: null,
    date: null,
    target: null,
    text: [page.title, page.description, page.text]
      .filter(Boolean)
      .join('\n\n'),
    chat: false,
    authorIds: [],
    // The same pages for everyone.
    audience: { type: 'chapter' },
  };
}

/**
 * How to use Frapp, from the public help pages (#8559). It reads nothing of
 * the chapter's, so its only gate is Ask's own.
 */
@Injectable()
export class SearchHelpTool implements AgentReadTool<Args> {
  readonly name = 'search_help';
  readonly description =
    "Searches Frapp's own help pages: how to do something in the app, where a setting is, what a screen or a button does, who may do it, and what Frapp does with members' data. Not for anything about this chapter itself.";
  readonly reading = 'Reading the help pages';
  readonly permission = SystemPermissions.AI_USE;
  readonly module = null;
  readonly effect = 'read' as const;
  readonly input = input;

  /** The pages shipped with the server; a spec hands over its own. */
  protected readonly loadPages: () => HelpPage[] = loadHelpPages;
  #search: HelpSearch | null = null;

  run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    this.#search ??= new HelpSearch(this.loadPages());
    const pages = this.#search.find(args.query, PAGES);
    // The search matches words, not meaning, so the model is told what else
    // there is and can ask again in a page's own words.
    const others = this.#search.pages
      .filter((page) => !pages.includes(page))
      .map(({ title }) => title)
      .join('; ');
    if (pages.length === 0) {
      return Promise.resolve(
        nothing(
          context.chapterId,
          `${args.query.trim() ? 'No help page holds those words. ' : ''}The help pages are: ${others}.`,
        ),
      );
    }
    return Promise.resolve({
      chapterId: context.chapterId,
      sources: fitSources(pages.map(helpSource)).sources,
      entities: [],
      note: `${ABOUT} If none of them answers it, search again with the title of the page that would: ${others}.`,
      leftOutMessages: 0,
    });
  }
}
