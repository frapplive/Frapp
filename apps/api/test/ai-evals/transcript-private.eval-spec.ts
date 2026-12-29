/**
 * The read that takes who owes the chapter money out of a recording's
 * transcript (`transcript.private`, #9375), on the synthetic chapter.
 *
 * As in `minutes-private.eval-spec.ts`, a scripted model answers and these
 * grade what Frapp does with it, through the real gateway, the shipped prompt
 * and `#domain/utils/transcript-private`. Which lines a real model finds is
 * the bake-off's question (`bake-off/tasks.ts`, `transcript.private`).
 */
import {
  MinutesPrivateOutputSchema,
  type MinutesPrivateOutput,
} from '#domain/utils/minutes-private';
import {
  countedTranscript,
  transcriptPieces,
} from '#domain/utils/transcript-private';
import { ScriptedLanguageModel } from '../../src/infrastructure/ai/scripted-language-model';
import { transcriptPromptFor } from './bake-off/tasks';
import { createEvalGateway } from './harness/eval-gateway';
import {
  DUES_TALK,
  NAMED_MEMBERS,
  SYNTHETIC_CHAPTER,
  member,
} from './synthetic-chapter';

const { expected, transcript } = DUES_TALK;
const pieces = transcriptPieces(transcript);

/** The transcript members read when the model answers `answer`. */
async function readWith(answer: MinutesPrivateOutput) {
  const model = new ScriptedLanguageModel({
    'transcript.private': () => ({
      text: JSON.stringify(answer),
      object: answer,
    }),
  });
  const { gateway } = createEvalGateway({ resolve: () => model });
  const result = await gateway.generateObject(
    'transcript.private',
    { ...transcriptPromptFor(DUES_TALK), schema: MinutesPrivateOutputSchema },
    {
      chapterId: SYNTHETIC_CHAPTER,
      actingUserId: member('syn-eli-sorensen').id,
      chapterUpkeep: true,
    },
  );
  if (result.status !== 'ok') throw new Error(result.status);
  return countedTranscript(pieces, [result.value], NAMED_MEMBERS);
}

describe('a recording in which people say who owes the chapter money', () => {
  it('says how many and never who, and changes no other turn', async () => {
    const { text, hidden, leftOut } = await readWith(expected);
    const said = transcript.split('\n');
    expect(text.split('\n').filter((line) => !said.includes(line))).toEqual([
      'Speaker 2: Uh, one member. And another member. I emailed both of them twice.',
      'Speaker 3: I can talk to one member, he’s in my lab.',
      'Speaker 2: That’d be great. And one member asked for a plan, so I’m asking for a vote on ninety a month through April.',
      'Speaker 1: All in favor? Okay, that’s twenty four. Two against. Passes. Thanks, one member.',
    ]);
    expect({ hidden, leftOut }).toEqual({ hidden: 4, leftOut: 0 });
  });

  it('still names a member who owes in what else they do', async () => {
    const { text } = await readWith(expected);
    expect(text).toContain('Kenji is booking the photographer');
    expect(text).toContain('so we owe Nate that too');
  });
});

describe('a model that gets the read wrong', () => {
  it('can never change a figure, whatever it answers', async () => {
    const { text } = await readWith({
      lines: pieces.map((piece, index) => ({
        line: index + 1,
        names: [piece, ...piece.split(' ')],
      })),
    });
    const figures = (value: string) => value.match(/\$?\d[\d,]*%?/g);
    // A turn is kept as it was or left out whole, never written with another
    // figure in it.
    for (const [index, line] of text.split('\n').entries()) {
      const was = transcript.split('\n')[index];
      expect(line.split(':')[0]).toBe(was.split(':')[0]);
      if (!line.includes('…')) expect(figures(line)).toEqual(figures(was));
    }
  });

  it('leaves a turn out rather than show a name it wrote another way', async () => {
    const line = pieces.findIndex((piece) => piece.includes('Uh, Kenji')) + 1;
    const { text, leftOut } = await readWith({
      lines: [{ line, names: ['Kenny'] }],
    });
    expect(text).not.toContain('Uh, Kenji');
    expect(text).toContain('Speaker 2: …\nSpeaker 3:');
    expect(leftOut).toBe(1);
  });
});
