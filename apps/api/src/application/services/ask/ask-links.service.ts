import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  askLinkAddresses,
  type AskAnswer,
  type AskLink,
  type AskLinkTask,
  type AskSourceTarget,
} from '@repo/validation';
import {
  CHAT_LINK_PREVIEW_REPOSITORY,
  type IChatLinkPreviewRepository,
} from '#domain/repositories/chat-link-preview.repository.interface';
import type { ChatLinkPreview } from '#domain/entities/chat.entity';
import type { AgentSourceTask } from './agent/agent-tool';

/** One source as the answer's links are read from it. */
export interface AskLinkSource {
  /** `AskSource.id`, which is the id the model cited. */
  id: string;
  /** What the model read, which the address has to stand in word for word. */
  text: string;
  /** The tasks a list of the asker's open tasks holds. */
  tasks?: readonly AgentSourceTask[];
}

/**
 * The links in an answer (#8555, `spec/behavior/ai.md` § Links in an
 * answer). The model writes text; this decides which addresses in it are
 * links, from the sources the answer cites and nothing the model says. An
 * address in no cited source stays plain text on every client
 * (`frapp-internal/security/ai-injection.mdx`).
 */
@Injectable()
export class AskLinksService {
  private readonly logger = new Logger(AskLinksService.name);

  constructor(
    @Inject(CHAT_LINK_PREVIEW_REPOSITORY)
    private readonly previews: IChatLinkPreviewRepository,
  ) {}

  /**
   * The answer's links, with the title and picture the message that posted
   * each already has. Never throws: when the previews can't be read, the
   * links go out under their own names.
   */
  async linksOf(
    chapterId: string,
    answer: Pick<AskAnswer, 'text' | 'sources'>,
    given: readonly AskLinkSource[],
  ): Promise<AskLink[]> {
    const textOf = new Map(given.map((source) => [source.id, source.text]));
    const found = askLinkAddresses(
      answer.text,
      answer.sources.map((source) => textOf.get(source.id) ?? ''),
    );
    if (found.length === 0) return [];
    const messageOf = (index: number): string | null => {
      const target = answer.sources[index]?.target as AskSourceTarget | null;
      return target?.type === 'message' ? target.message_id : null;
    };
    const cards = await this.cards(
      chapterId,
      found.flatMap(({ sources }) =>
        sources.flatMap((index) => messageOf(index) ?? []),
      ),
    );
    return found.map(({ url, sources }) => {
      // A message's card is of its first link, which may be another one.
      const cardAt = (index: number): ChatLinkPreview | null => {
        const card = cards.get(messageOf(index) ?? '');
        return card?.url === url ? card : null;
      };
      const source = sources.find((index) => cardAt(index)) ?? sources[0];
      const card = cardAt(source);
      return {
        url,
        title: card?.title ?? null,
        source,
        has_image: card?.has_image === true,
      };
    });
  }

  private async cards(
    chapterId: string,
    messageIds: readonly string[],
  ): Promise<ReadonlyMap<string, ChatLinkPreview>> {
    if (messageIds.length === 0) return new Map();
    try {
      return await this.previews.findCards(chapterId, [...new Set(messageIds)]);
    } catch (error) {
      this.logger.warn(
        `Ask: link previews could not be read (${
          error instanceof Error ? error.name : 'unknown'
        }); the links go out without them`,
      );
      return new Map();
    }
  }
}

/**
 * The one open task of the asker's that the answer cites, or null when it
 * cites none, or more than one, so the client never offers a guess. A quote
 * names a task when it holds the task's title as the list writes it, or
 * stands in that task's line alone.
 */
export function citedTask(
  answer: Pick<AskAnswer, 'citations' | 'sources'>,
  given: readonly AskLinkSource[],
): AskLinkTask | null {
  const tasksOf = new Map(given.map(({ id, tasks }) => [id, tasks ?? []]));
  const cited = new Map<string, AskLinkTask>();
  for (const { source, quote } of answer.citations) {
    const tasks = tasksOf.get(answer.sources[source]?.id ?? '') ?? [];
    const named = tasks.filter((task) => quote.includes(task.named));
    const inLine = tasks.filter((task) => task.line.includes(quote));
    for (const task of named.length > 0
      ? named
      : inLine.length === 1
        ? inLine
        : []) {
      cited.set(task.id, { id: task.id, title: task.title });
    }
  }
  return cited.size === 1 ? [...cited.values()][0] : null;
}
