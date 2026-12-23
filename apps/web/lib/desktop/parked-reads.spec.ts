import { afterEach, describe, expect, it } from "vitest";
import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { readsLanded, restartParkedReads } from "./parked-reads";

/** A read that fails `failures` times first, as a first read at sign-in before the network is up. */
function failingFirst(answer: string, failures = 1) {
  let calls = 0;
  return {
    calls: () => calls,
    read: async () => {
      calls += 1;
      if (calls <= failures) throw new Error("Failed to fetch");
      return answer;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

function client() {
  return new QueryClient({
    defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
  });
}

/** A read on screen that failed while the page was hidden, parked with no data. */
async function parkedRead(queryClient: QueryClient, read: () => Promise<string>) {
  const observer = new QueryObserver(queryClient, { queryKey: ["notifications"], queryFn: read });
  const stop = observer.subscribe(() => {});
  await settle();
  // A later refetch only asks the parked retry to go on, and it won't while
  // the page is hidden.
  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  await settle();
  expect(queryClient.getQueryState(["notifications"])?.fetchStatus).toBe("paused");
  expect(queryClient.getQueryData(["notifications"])).toBeUndefined();
  return stop;
}

describe("restartParkedReads", () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it("starts over a read on screen that failed while hidden and never loaded", async () => {
    focusManager.setFocused(false);
    const queryClient = client();
    const read = failingFirst("rows");
    const stop = await parkedRead(queryClient, read.read);

    await restartParkedReads(queryClient);
    await settle();
    expect(queryClient.getQueryData(["notifications"])).toBe("rows");
    expect(read.calls()).toBe(2);
    stop();
  });

  it("doesn't wait for a restarted read that fails and parks again", async () => {
    focusManager.setFocused(false);
    const queryClient = client();
    const read = failingFirst("rows", Infinity);
    const stop = await parkedRead(queryClient, read.read);

    const restarted = restartParkedReads(queryClient).then(() => "settled");
    await settle();
    await expect(Promise.race([restarted, settle().then(() => "waiting")])).resolves.toBe("settled");
    // The restart's attempt failed, and its retry parked again.
    expect(read.calls()).toBe(2);
    expect(queryClient.getQueryState(["notifications"])?.fetchStatus).toBe("paused");
    stop();
  });

  it("leaves a read with data, and one nothing shows, as they are", async () => {
    focusManager.setFocused(false);
    const queryClient = client();
    queryClient.setQueryData(["loaded"], "kept");
    let calls = 0;
    const stop = new QueryObserver(queryClient, {
      queryKey: ["loaded"],
      queryFn: async () => {
        calls += 1;
        return "again";
      },
      staleTime: Infinity,
    }).subscribe(() => {});
    // A prefetch with no observer that parked.
    const prefetch = failingFirst("roster");
    void queryClient.prefetchQuery({ queryKey: ["roster"], queryFn: prefetch.read });
    await settle();
    expect(queryClient.getQueryState(["roster"])?.fetchStatus).toBe("paused");

    await restartParkedReads(queryClient);
    await settle();
    expect(calls).toBe(0);
    expect(queryClient.getQueryData(["loaded"])).toBe("kept");
    expect(queryClient.getQueryState(["roster"])?.fetchStatus).toBe("paused");
    expect(prefetch.calls()).toBe(1);
    stop();
  });

  it("does nothing while the page shows, where retries already go on", async () => {
    focusManager.setFocused(false);
    const queryClient = client();
    const read = failingFirst("rows", Infinity);
    const stop = await parkedRead(queryClient, read.read);
    const before = read.calls();

    // Unmounted client: the focus doesn't resume the retry itself here, so
    // only a restart could make another call.
    focusManager.setFocused(true);
    await restartParkedReads(queryClient);
    await settle();
    expect(read.calls()).toBe(before);
    stop();
  });
});

describe("readsLanded (#8804)", () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it("is false while a read with old rows failed and waits, and for that read alone", async () => {
    const queryClient = client();
    const answers = ["rows"];
    const watch = (key: string, queryFn: () => Promise<string>) =>
      new QueryObserver(queryClient, { queryKey: [key], queryFn }).subscribe(
        () => {},
      );
    const stops = [
      watch("notifications", async () => {
        const answer = answers.shift();
        if (!answer) throw new Error("Failed to fetch");
        return answer;
      }),
      watch("tasks", async () => "rows"),
    ];
    const landed = (name: string) =>
      readsLanded(queryClient, ([key]) => key === name);
    expect(landed("notifications")).toBe(false);
    await settle();
    expect(landed("notifications")).toBe(true);

    focusManager.setFocused(false);
    void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    await settle();
    expect(queryClient.getQueryData(["notifications"])).toBe("rows");
    expect(landed("notifications")).toBe(false);
    expect(landed("tasks")).toBe(true);

    // Once its rows are back it has landed again.
    answers.push("newer");
    void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    await settle();
    expect(landed("notifications")).toBe(true);
    for (const stop of stops) stop();
  });
});
