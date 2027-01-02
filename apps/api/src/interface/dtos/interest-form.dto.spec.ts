import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { VALIDATION_PIPE_OPTIONS } from '../pipes/validation-pipe.options';
import { UpdateInterestFormDto } from './interest-form.dto';

/**
 * Through the production pipe, whose `enableImplicitConversion` turns each
 * object of a list into `[]` when the list doesn't say what it holds.
 */
describe('PATCH /v1/rush/interest-form takes the questions as they were sent', () => {
  const pipe = new ValidationPipe(VALIDATION_PIPE_OPTIONS);
  const transform = (value: object) =>
    pipe.transform(value, { type: 'body', metatype: UpdateInterestFormDto });

  const words = {
    id: 'q-1',
    type: 'short_answer',
    title: 'What are you studying?',
    required: false,
  };
  const choice = {
    id: 'q-2',
    type: 'multiple_choice',
    title: 'Which house tour?',
    required: true,
    options: [
      { id: 'o-1', label: 'Friday' },
      { id: 'o-2', label: 'Saturday' },
    ],
  };

  it('keeps each question, and the options inside one', async () => {
    await expect(transform({ questions: [words, choice] })).resolves.toEqual({
      questions: [words, choice],
    });
  });

  it('takes an empty list', async () => {
    await expect(transform({ questions: [] })).resolves.toEqual({
      questions: [],
    });
  });

  it.each([['a string'], [7], [null], [['a', 'list']]])(
    'refuses %p as a question',
    async (question) => {
      await expect(transform({ questions: [question] })).rejects.toThrow();
    },
  );
});
