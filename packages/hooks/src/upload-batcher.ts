/**
 * Coalesces one-at-a-time calls into batch requests: each `add` waits a
 * moment for others, then one `run` serves up to `max` of them, and each
 * caller gets its own answer back. Documents' folder import (#2242) and
 * Backwork's upload run their files through these, so six finishing together
 * ask for their links in one call and are saved in one call, under the
 * fan-out throttle's 10 calls a minute.
 *
 * `run` must answer in the order it was given. When it throws, every caller
 * in that batch gets the error. `atOnce` is how many run side by side: past
 * it the rest wait and go together, so a call held up by the rate limit
 * gathers what comes meanwhile rather than sending more behind it.
 */
export function createBatcher<In, Out>(
  run: (items: In[]) => Promise<Out[]>,
  {
    max = 25,
    waitMs = 40,
    atOnce = Infinity,
  }: { max?: number; waitMs?: number; atOnce?: number } = {},
): { add: (item: In) => Promise<Out> } {
  type Waiting = {
    item: In;
    resolve: (out: Out) => void;
    reject: (error: unknown) => void;
  };
  let waiting: Waiting[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = 0;

  function flush() {
    timer = null;
    while (waiting.length > 0 && running < atOnce) {
      const batch = waiting.slice(0, max);
      waiting = waiting.slice(max);
      running += 1;
      void Promise.resolve()
        .then(() => run(batch.map((w) => w.item)))
        .then(
          (outs) => {
            batch.forEach((w, i) => {
              if (i < outs.length) w.resolve(outs[i]!);
              else
                w.reject(
                  new Error("The server answered fewer items than sent."),
                );
            });
          },
          (error: unknown) => batch.forEach((w) => w.reject(error)),
        )
        .then(() => {
          running -= 1;
          if (!timer) flush();
        });
    }
  }

  return {
    add: (item) =>
      new Promise<Out>((resolve, reject) => {
        waiting.push({ item, resolve, reject });
        if (waiting.length >= max) {
          if (timer) clearTimeout(timer);
          flush();
        } else {
          timer ??= setTimeout(flush, waitMs);
        }
      }),
  };
}
