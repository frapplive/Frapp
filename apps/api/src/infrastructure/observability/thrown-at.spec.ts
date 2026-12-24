import { NotFoundException } from '@nestjs/common';
import { thrownAt } from './thrown-at';

const caught = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
};

function refuse(): never {
  throw new Error('No');
}

class ThingService {
  direct(): void {
    throw new Error('No');
  }
  shared(): void {
    refuse();
  }
  nest(): void {
    throw new NotFoundException('A long enough message to hide a frame behind');
  }
  listed(): void {
    [1].forEach(() => refuse());
  }
  async waited(): Promise<void> {
    await Promise.resolve();
    refuse();
  }
  typed(text: string): void {
    throw new Error(text);
  }
}
const service = new ThingService();

describe('where a refusal was thrown', () => {
  it.each([
    ['a method', () => service.direct(), 'ThingService.direct'],
    ['one that threw Nest’s own', () => service.nest(), 'ThingService.nest'],
    ['a check it shares', () => service.shared(), 'ThingService.shared'],
    ['a callback inside it', () => service.listed(), 'ThingService.listed'],
  ])('names %s', (_what, run, expected) => {
    expect(thrownAt(caught(run))).toBe(expected);
  });

  it('names a method that waited first', async () => {
    const error: unknown = await service.waited().catch((e: unknown) => e);
    expect(thrownAt(error)).toBe('ThingService.waited');
  });

  it('names the function when no method was on the way', () => {
    const error = new Error('No');
    error.stack = [
      'Error: No',
      '    at Array.map (<anonymous>)',
      '    at refuse (/app/dist/things/refuse.js:3:9)',
      '    at Router.handle (/app/node_modules/router/index.js:1:1)',
      '    at process.processTicksAndRejections (node:internal/process/task_queues:1:1)',
      '    at async Promise.all (index 0)',
    ].join('\n');
    expect(thrownAt(error)).toBe('refuse');
  });

  it('never reads a member’s own words', () => {
    const line = '    at Bob.Jones (/app/dist/x.js:1:2)';
    const typed = `Bob wrote\n${line}`;
    expect(thrownAt(caught(() => service.typed(typed)))).toBe(
      'ThingService.typed',
    );
    expect(thrownAt(typed)).toBeUndefined();
    expect(thrownAt(undefined)).toBeUndefined();
  });
});
