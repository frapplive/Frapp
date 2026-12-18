import { afterEach, describe, expect, it } from "vitest";
import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { restartParkedReads } from "./parked-reads";

/** A read that fails once, as a first read at sign-in before the network is up. */
function failingOnce(answer: string) {
  let calls = 0;
  return {
    calls: () => calls,
    read: async () => {
      calls += 1;
      if (calls === 1) throw new Error("Failed to fetch");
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

describe("restartParkedReads", () => {
  afterEach(() => {
    focusManager.setFocused(undefined);
  });

  it("starts over a read that failed while hidden and never loaded", async () => {
    focusManager.setFocused(false);
    const queryClient = client();
    const read = failingOnce("rows");
    const observer = new QueryObserver(queryClient, {
      queryKey: ["notifications"],
      queryFn: read.read,
    });
    const stop = observer.subscribe(() => {});
    await settle();
    // Parked: a later refetch only asks the parked retry to go on, and it
    // won't while the page is hidden.
    await queryClient.invalidateQueries({ queryKey: ["notifications"] }).catch(() => {});
    await settle();
    expect(queryClient.getQueryState(["notifications"])?.fetchStatus).toBe("paused");
    expect(queryClient.getQueryData(["notifications"])).toBeUndefined();

    await restartParkedReads(queryClient);
    expect(queryClient.getQueryData(["notifications"])).toBe("rows");
    expect(read.calls()).toBe(2);
    stop();
  });

  it("leaves alone a read that has data or is not waiting", async () => {
    focusManager.setFocused(false);
    const queryClient = client();
    queryClient.setQueryData(["loaded"], "kept");
    let calls = 0;
    const observer = new QueryObserver(queryClient, {
      queryKey: ["loaded"],
      queryFn: async () => {
        calls += 1;
        return "again";
      },
      staleTime: Infinity,
    });
    const stop = observer.subscribe(() => {});
    await restartParkedReads(queryClient);
    expect(calls).toBe(0);
    expect(queryClient.getQueryData(["loaded"])).toBe("kept");
    stop();
  });
});
