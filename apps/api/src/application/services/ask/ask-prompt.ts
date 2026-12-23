import type { AskHistoryTurn } from '@repo/validation';
import type {
  LanguageModelImage,
  LanguageModelMessage,
} from '#domain/adapters/language-model.interface';
import { stripLoneSurrogates } from '#domain/utils/corpus-chunker';

/**
 * The pieces of Ask's prompt that are not the tool loop's system prompt
 * (`agent/ask-agent-prompt.ts`): who is asking, the photos rule, and the
 * conversation's earlier turns.
 *
 * Who is asking is a source, not a line of the system prompt (#4890): a
 * display name and a role's name are text a member wrote, so they travel
 * with the other data and the system prompt only says where to look
 * (`frapp-internal/security/ai-injection-controls.mdx` C1). It is context, never proof:
 * `AskService` hands it over first and counts no citation of it.
 */

/** What the model reads as the name of the source that says who is asking. */
export const ASK_ASKER_SOURCE_TITLE = 'The member asking';

/** Who is asking, as read from the roster for this question. */
export interface AskAsker {
  /** Already made safe for a `name: fact` line. */
  name: string;
  /** Each already on one line. */
  roles: readonly string[];
  alumni: boolean;
}

/** The asker as a source: one fact per line, like a tool's result. */
export function askAskerSourceText(asker: AskAsker): string {
  return [
    `The member asking this question is ${asker.name}.`,
    asker.roles.length > 0
      ? `${asker.name} holds these roles in the chapter: ${asker.roles.join(', ')}.`
      : `${asker.name} holds no role in the chapter.`,
    ...(asker.alumni ? [`${asker.name} is an alumni member.`] : []),
  ].join('\n');
}

/**
 * True for a source title that would read as the asker source. `AskService`
 * renames any other source that carries one: a document or a role can be
 * titled anything, and only the server's own source may say who is asking.
 */
export function looksLikeAskerSourceTitle(title: string): boolean {
  return titleStartsLike(title, ASK_ASKER_SOURCE_TITLE);
}

/**
 * Whether `title` would read to a model as starting with `reserved`, one of
 * the server's own block titles. Compared as it reads, not byte for byte: a
 * doubled space, a zero-width character or a full-width letter inside the
 * phrase is still the phrase.
 */
export function titleStartsLike(title: string, reserved: string): boolean {
  const read = (text: string) =>
    text
      .normalize('NFKC')
      .replace(/\p{Cf}/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  return read(title).startsWith(read(reserved));
}

/**
 * Said when the member attached photos to the question (#8327). What a photo
 * shows is theirs, like words they typed, so it needs no citation; the
 * chapter still does.
 */
export const ASK_PHOTOS_RULE =
  'The member attached photos to this question. Say what a photo shows, and read out what is written in it, plainly and with no citation, and say when part of it is hard to make out. That covers only what the photo shows: anything about the chapter beyond it still rests on a cited source, and a photo is never proof of what the chapter records.';

/**
 * What stands in for an earlier answer that is not carried: one that drew on
 * chat, a miss, a refusal or a card. The server writes it, so the turns
 * alternate and the member's earlier question still says what "it" means.
 */
export const ASK_ANSWER_NOT_CARRIED =
  '(The answer to that question is not repeated here.)';

/**
 * What stands for the cards an earlier answer came with. The count is the
 * client's; the words are the server's. It says what is true of any card:
 * nothing happened, and it may still be waiting, so a follow-up that
 * changes the request replaces a card and one that does not adds none.
 */
export function askCardsShown(count: number): string {
  const cards = count === 1 ? 'a card' : `${count} cards`;
  return `(Frapp put ${cards} in front of the member for that, to confirm or dismiss. Nothing has been done yet, and ${count === 1 ? 'it' : 'they'} may still be waiting: prepare a new card only if the member now asks for something different, and say it replaces the earlier one.)`;
}

/**
 * The model's turns: each earlier turn, then the question. A turn
 * whose answer is not carried keeps its question, with a fixed line in the
 * answer's place. `history` is caller input: a half character left by a cut
 * is dropped, because a provider rejects the whole request over one.
 */
export function askAnswerMessages(
  question: string,
  history: readonly AskHistoryTurn[] | undefined,
  /** Photos attached to the question (#8327), seen with it only. */
  images?: readonly LanguageModelImage[],
): LanguageModelMessage[] {
  const earlier = (history ?? []).flatMap((turn): LanguageModelMessage[] => {
    const answer = stripLoneSurrogates(turn.answer).trim();
    return [
      { role: 'user', content: stripLoneSurrogates(turn.question) },
      {
        role: 'assistant',
        content:
          turn.cards === undefined
            ? answer === ''
              ? ASK_ANSWER_NOT_CARRIED
              : answer
            : [answer, askCardsShown(turn.cards)]
                .filter((part) => part !== '')
                .join('\n\n'),
      },
    ];
  });
  return [
    ...earlier,
    {
      role: 'user',
      content: question,
      ...(images?.length ? { images } : {}),
    },
  ];
}
