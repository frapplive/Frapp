/**
 * The queue a Documents folder import (#2242) sends its files through. Each
 * file moves
 *
 *   queued → preparing → ready → (the person submits it) →
 *   waiting → finishing → done
 *
 * and can land in `failed` from either background step, from where `retry`
 * runs that step again.
 *
 * Framework-free on purpose: React reads it through `useSyncExternalStore`
 * (`getSnapshot` returns a new object only when something changed), and the
 * spec drives it with controlled promises.
 */
export type ItemStatus =
  | "queued"
  | "preparing"
  | "ready"
  | "waiting"
  | "finishing"
  | "done"
  | "failed";

export type QueueItem<P, S> = {
  id: string;
  file: File;
  status: ItemStatus;
  prepared?: P;
  submission?: S;
  error?: string;
};

export type QueueSnapshot<P, S> = { items: readonly QueueItem<P, S>[] };

export type BulkQueueOptions<P, S> = {
  prepare: (file: File) => Promise<P>;
  /** `signal` aborts when the queue is discarded. */
  finish: (job: {
    file: File;
    prepared: P;
    submission: S;
    signal: AbortSignal;
  }) => Promise<void>;
  /** Files prepared side by side: each is read into memory. */
  maxPreparing: number;
  maxFinishing: number;
  /** Turns a thrown value into the line shown on the item. */
  describeError: (error: unknown) => string;
};

let nextId = 0;

export class BulkUploadQueue<P, S> {
  private items: QueueItem<P, S>[] = [];
  private snapshot: QueueSnapshot<P, S> = { items: [] };
  private readonly listeners = new Set<() => void>();
  private readonly discarded = new AbortController();

  constructor(private readonly options: BulkQueueOptions<P, S>) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): QueueSnapshot<P, S> => this.snapshot;

  add(files: readonly File[]): void {
    this.items = [
      ...this.items,
      ...files.map((file): QueueItem<P, S> => ({
        id: `file-${++nextId}`,
        file,
        status: "queued",
      })),
    ];
    this.pump();
  }

  /** Hands a prepared item to the background finish step. */
  submit(id: string, submission: S): void {
    if (this.find(id)?.status !== "ready") return;
    this.patch(id, { status: "waiting", submission });
  }

  /** Runs whichever step failed again, with what it already has. */
  retry(id: string): void {
    const item = this.find(id);
    if (item?.status !== "failed") return;
    this.patch(id, {
      status: item.submission === undefined ? "queued" : "waiting",
      error: undefined,
    });
  }

  /** Drops an item that isn't mid-upload. */
  remove(id: string): void {
    if (this.find(id)?.status === "finishing") return;
    this.items = this.items.filter((item) => item.id !== id);
    this.pump();
  }

  /** Ends it: the list empties, and uploads on their way are stopped. */
  discard(): void {
    this.discarded.abort();
    this.items = [];
    this.publish();
  }

  /** Submitted items not finished yet. */
  pendingUploads(): number {
    return this.count("waiting") + this.count("finishing");
  }

  private find(id: string): QueueItem<P, S> | undefined {
    return this.items.find((item) => item.id === id);
  }

  private count(status: ItemStatus): number {
    return this.items.filter((item) => item.status === status).length;
  }

  /** Changes an item that is still here, and starts what that makes room for. */
  private patch(id: string, change: Partial<QueueItem<P, S>>): void {
    if (!this.find(id)) return;
    this.items = this.items.map((item) =>
      item.id === id ? { ...item, ...change } : item,
    );
    this.pump();
  }

  private publish(): void {
    this.snapshot = { items: this.items };
    for (const listener of this.listeners) listener();
  }

  private pump(): void {
    const preparing = this.take(
      "queued",
      "preparing",
      this.options.maxPreparing,
    );
    const finishing = this.take(
      "waiting",
      "finishing",
      this.options.maxFinishing,
    );
    this.publish();
    for (const item of preparing) {
      void this.run(item.id, async () => ({
        status: "ready",
        prepared: await this.options.prepare(item.file),
      }));
    }
    for (const { id, file, prepared, submission } of finishing) {
      void this.run(id, async () => {
        await this.options.finish({
          file,
          prepared: prepared!,
          submission: submission!,
          signal: this.discarded.signal,
        });
        return { status: "done" };
      });
    }
  }

  /** Moves the next items on to a step, as many as it has room for. */
  private take(
    from: ItemStatus,
    to: ItemStatus,
    most: number,
  ): QueueItem<P, S>[] {
    const taken = this.items
      .filter((item) => item.status === from)
      .slice(0, Math.max(0, most - this.count(to)));
    this.items = this.items.map((item) =>
      taken.includes(item) ? { ...item, status: to } : item,
    );
    return taken;
  }

  private async run(
    id: string,
    step: () => Promise<Partial<QueueItem<P, S>>>,
  ): Promise<void> {
    try {
      this.patch(id, await step());
    } catch (error) {
      this.patch(id, {
        status: "failed",
        error: this.options.describeError(error),
      });
    }
  }
}
