import { describe, expect, it } from "vitest";
import { BulkUploadQueue } from "./queue";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const pdf = (name: string) =>
  new File(["%PDF"], name, { type: "application/pdf" });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** A queue whose prepare and finish calls the test settles one by one. */
function harness({ maxPreparing = 2, maxFinishing = 1 } = {}) {
  const prepares = new Map<string, ReturnType<typeof deferred<string>>>();
  const finishes = new Map<string, ReturnType<typeof deferred<void>>>();
  const signals = new Map<string, AbortSignal>();
  const queue = new BulkUploadQueue<string, { title: string }>({
    maxPreparing,
    maxFinishing,
    prepare: (file) => {
      const step = deferred<string>();
      prepares.set(file.name, step);
      return step.promise;
    },
    finish: ({ file, signal }) => {
      const step = deferred<void>();
      finishes.set(file.name, step);
      signals.set(file.name, signal);
      return step.promise;
    },
    describeError: (error) => (error as Error).message,
  });
  const itemOf = (name: string) =>
    queue.getSnapshot().items.find((item) => item.file.name === name)!;
  const ready = async (names: string[]) => {
    queue.add(names.map(pdf));
    for (const name of names) {
      prepares.get(name)!.resolve(name);
      await flush();
    }
  };
  return { queue, prepares, finishes, signals, itemOf, ready };
}

describe("BulkUploadQueue", () => {
  it("prepares so many at once, in order", async () => {
    const h = harness();
    h.queue.add(["a.pdf", "b.pdf", "c.pdf"].map(pdf));
    expect([...h.prepares.keys()]).toEqual(["a.pdf", "b.pdf"]);
    h.prepares.get("a.pdf")!.resolve("A");
    await flush();
    expect(h.itemOf("a.pdf")).toMatchObject({ status: "ready", prepared: "A" });
    expect(h.prepares.has("c.pdf")).toBe(true);
  });

  it("caps uploads in flight and starts the next as one completes", async () => {
    const h = harness();
    await h.ready(["a.pdf", "b.pdf"]);
    h.queue.submit(h.itemOf("a.pdf").id, { title: "1" });
    h.queue.submit(h.itemOf("b.pdf").id, { title: "2" });
    expect(h.itemOf("b.pdf").status).toBe("waiting");
    expect(h.queue.pendingUploads()).toBe(2);
    h.finishes.get("a.pdf")!.resolve();
    await flush();
    expect(h.itemOf("a.pdf").status).toBe("done");
    expect(h.itemOf("b.pdf").status).toBe("finishing");
  });

  it("retries a failed upload as it was submitted, without preparing again", async () => {
    const h = harness();
    await h.ready(["a.pdf"]);
    const { id } = h.itemOf("a.pdf");
    h.queue.submit(id, { title: "Exam 1" });
    h.finishes.get("a.pdf")!.reject(new Error("Storage is down"));
    await flush();
    expect(h.itemOf("a.pdf")).toMatchObject({
      status: "failed",
      error: "Storage is down",
    });
    h.prepares.clear();
    h.queue.retry(id);
    expect(h.itemOf("a.pdf")).toMatchObject({
      status: "finishing",
      submission: { title: "Exam 1" },
    });
    expect(h.prepares.size).toBe(0);
  });

  it("reads a file again when that is what failed", async () => {
    const h = harness();
    h.queue.add([pdf("a.pdf")]);
    h.prepares.get("a.pdf")!.reject(new Error("Gone"));
    await flush();
    expect(h.itemOf("a.pdf").status).toBe("failed");
    h.queue.retry(h.itemOf("a.pdf").id);
    expect(h.itemOf("a.pdf").status).toBe("preparing");
  });

  it("only takes a submission for a prepared item", () => {
    const h = harness();
    h.queue.add([pdf("a.pdf")]);
    h.queue.submit(h.itemOf("a.pdf").id, { title: "too soon" });
    expect(h.itemOf("a.pdf").status).toBe("preparing");
  });

  it("never lets a late answer bring back a removed item", async () => {
    const h = harness();
    h.queue.add(["a.pdf", "b.pdf"].map(pdf));
    h.queue.remove(h.itemOf("a.pdf").id);
    h.prepares.get("a.pdf")!.resolve("A");
    await flush();
    expect(h.queue.getSnapshot().items.map((item) => item.file.name)).toEqual([
      "b.pdf",
    ]);
  });

  it("stops what is uploading when it is discarded", async () => {
    const h = harness();
    await h.ready(["a.pdf"]);
    h.queue.submit(h.itemOf("a.pdf").id, { title: "A" });
    h.queue.discard();
    expect(h.signals.get("a.pdf")!.aborted).toBe(true);
    h.finishes.get("a.pdf")!.reject(new Error("aborted"));
    await flush();
    expect(h.queue.getSnapshot().items).toEqual([]);
  });
});
