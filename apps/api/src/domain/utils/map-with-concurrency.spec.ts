import { mapWithConcurrency } from './map-with-concurrency';

describe('mapWithConcurrency', () => {
  it('answers in order, with no more than the limit at once', async () => {
    let running = 0;
    let most = 0;
    const doubled = await mapWithConcurrency(
      [5, 1, 4, 2, 3],
      2,
      async (item) => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, item));
        running -= 1;
        return item * 2;
      },
    );
    expect(doubled).toEqual([10, 2, 8, 4, 6]);
    expect(most).toBe(2);
  });

  it('starts nothing more once one fails', async () => {
    const started: number[] = [];
    await expect(
      mapWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (item) => {
        started.push(item);
        await new Promise((resolve) => setTimeout(resolve, item));
        if (item === 1) throw new Error('first');
        return item;
      }),
    ).rejects.toThrow('first');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(started).toEqual([1, 2]);
  });
});
