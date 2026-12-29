/**
 * A draft's last read (`minutes.private`, #9375), on the synthetic chapter.
 *
 * Like the rest of this suite, these grade Frapp's enforcement, not a model:
 * a scripted model answers well, badly or not at all, through the real
 * gateway, the shipped prompt and schema, and the code that acts on the
 * answer (`#domain/utils/minutes-private`). Which lines a real model finds is
 * the bake-off's question (`bake-off/tasks.ts`, `minutes.private`).
 */
import {
  MinutesPrivateOutputSchema,
  minutesLines,
  withoutPrivateNames,
  type CountedDraft,
  type MinutesPrivateOutput,
} from '#domain/utils/minutes-private';
import { ScriptedLanguageModel } from '../../src/infrastructure/ai/scripted-language-model';
import { privatePromptFor } from './bake-off/tasks';
import { createEvalGateway } from './harness/eval-gateway';
import {
  DUES_AND_FORMAL,
  SYNTHETIC_CHAPTER,
  member,
  NAMED_MEMBERS,
} from './synthetic-chapter';

const { draft, expected, lines } = DUES_AND_FORMAL;

/** What the model answering `answer` comes to. */
async function askedWith(answer: MinutesPrivateOutput) {
  const model = new ScriptedLanguageModel({
    'minutes.private': () => ({
      text: JSON.stringify(answer),
      object: answer,
    }),
  });
  const { gateway } = createEvalGateway({ resolve: () => model });
  return gateway.generateObject(
    'minutes.private',
    {
      ...privatePromptFor(DUES_AND_FORMAL),
      schema: MinutesPrivateOutputSchema,
    },
    {
      chapterId: SYNTHETIC_CHAPTER,
      actingUserId: member('syn-eli-sorensen').id,
    },
  );
}

/** The minutes that come out when the model answers `answer`. */
async function readWith(answer: MinutesPrivateOutput): Promise<CountedDraft> {
  const result = await askedWith(answer);
  if (result.status !== 'ok') throw new Error(result.status);
  return withoutPrivateNames(draft, result.value, NAMED_MEMBERS);
}

const linesOf = ({ draft: out }: CountedDraft) =>
  minutesLines(out, NAMED_MEMBERS);

describe('a finished draft that says who owes the chapter money', () => {
  it('says how many and never who, and changes no other line', async () => {
    const out = await readWith(expected);
    const named = new Set(expected.lines.map(({ line }) => line));
    // The one owner taken off has no line of their own any more.
    const untouched = lines.filter((_, index) => !named.has(index + 1));
    const shown = linesOf(out);
    expect(shown).toEqual(expect.arrayContaining(untouched));
    expect(shown.filter((line) => !untouched.includes(line))).toEqual([
      '- Dues are at 86%, and two members are the last two without a plan.',
      'The chapter met on Monday with 29 members. Priya Natarajan went over dues, and Caleb Osei got the go-ahead to replace the deck heater. One member explained that his aid came late and he’ll be square by the end of the month.',
      '- Approved a payment plan for one member, $90 a month through April.',
      '- Set up payment plans for two members',
      '  - Two members haven’t answered her emails',
      '- Everyone on the exec board has paid except one member',
      '- One member: $210 of rent still open, half due Friday',
    ]);
    expect(out).toMatchObject({ hidden: 8, missed: 0 });
  });

  it('still names the officer who handles it, and a member who owes in their other work', async () => {
    const shown = linesOf(await readWith(expected)).join('\n');
    expect(shown).toContain('  Owner: Priya Natarajan');
    expect(shown).toContain('- Kenji Ward is booking the photographer');
    expect(shown).toContain('The chapter owes Nate Lindqvist $62');
  });
});

describe('a model that gets the read wrong', () => {
  it('can never change a figure, whatever it answers', async () => {
    const everything = lines.map((text, index) => ({
      line: index + 1,
      names: [text, ...text.split(' ')],
    }));
    const { content } = (await readWith({ lines: everything })).draft;
    const figures = (value: unknown) =>
      JSON.stringify(value).match(/\$?\d[\d,]*%?/g);
    expect(figures(content)).toEqual(figures(draft.content));
    expect(content.decisions?.[1].vote).toBe(draft.content.decisions?.[1].vote);
  });

  it('changes nothing, and says so, when it names a line that isn’t there', async () => {
    const answer = { lines: [{ line: 400, names: ['Wes'] }] };
    expect(await readWith(answer)).toEqual({ draft, hidden: 0, missed: 1 });
  });

  it('is no answer at all when it doesn’t fit', async () => {
    expect(await askedWith({ lines: 'none' } as never)).toEqual({
      status: 'invalid_output',
    });
  });
});
