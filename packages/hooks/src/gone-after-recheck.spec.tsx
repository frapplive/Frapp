// @vitest-environment jsdom
import { act, render, waitFor } from "@testing-library/react";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
  useQuery,
  type UseQueryResult,
} from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGoneAfterRecheck } from "./gone-after-recheck";

let said: string[] = [];

/** Stands where the record would be, under the screen that reads the list. */
function Missing({
  name,
  list,
}: {
  name: string;
  list: UseQueryResult<string[]>;
}) {
  const gone = useGoneAfterRecheck(name, list, (rows, id) => rows.includes(id));
  said.push(gone ? "gone" : list.isError ? "failed" : "asking");
  return null;
}
function Screen({
  name,
  read,
}: {
  name: string;
  read: () => Promise<string[]>;
}) {
  const list = useQuery({ queryKey: ["list"], queryFn: read });
  const has = list.data?.includes(name);
  if (has) said.push("open");
  return has ? null : <Missing key={name} name={name} list={list} />;
}

/** A screen opened for `wanted` over the list held, and all it ever says. */
function open(held: string[], wanted: string) {
  const answers: {
    land: (list: string[]) => void;
    fail: (error: Error) => void;
  }[] = [];
  const read = vi.fn(
    () =>
      new Promise<string[]>((land, fail) => {
        answers.push({ land, fail });
      }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(["list"], held);
  said = [];
  const screen = (name: string) => (
    <QueryClientProvider client={client}>
      <Screen name={name} read={read} />
    </QueryClientProvider>
  );
  const view = render(screen(wanted));
  return {
    client,
    read,
    answers,
    show: (name: string) => view.rerender(screen(name)),
    now: (state: string) => waitFor(() => expect(said.at(-1)).toBe(state)),
  };
}

/** A link or a notification can name a record newer than the list held. */
describe("useGoneAfterRecheck", () => {
  afterEach(() => onlineManager.setOnline(true));

  it("reads the list again, and never calls a record gone that the read brings", async () => {
    const { read, answers, now } = open(["general"], "new");
    expect(read).toHaveBeenCalledTimes(1);
    act(() => answers[0]!.land(["general", "new"]));
    await now("open");
    expect(said).not.toContain("gone");
  });

  it("says it is gone once the list read again lacks it too, asking once", async () => {
    const { read, answers, now } = open(["general"], "old");
    expect(new Set(said)).toEqual(new Set(["asking"]));
    act(() => answers[0]!.land(["general"]));
    await now("gone");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("never does after a read that failed, until one answers", async () => {
    const { client, answers, now } = open(["general"], "old");
    act(() => answers[0]!.fail(new Error("down")));
    await now("failed");
    act(() => void client.refetchQueries({ queryKey: ["list"] }));
    expect(said).not.toContain("gone");
    act(() => answers[1]!.land(["general"]));
    await now("gone");
  });

  it("nor while offline, and asks by itself once back", async () => {
    onlineManager.setOnline(false);
    const { client, read, answers, now } = open(["general"], "new");
    await waitFor(() =>
      expect(client.getQueryState(["list"])?.fetchStatus).toBe("paused"),
    );
    expect(read).not.toHaveBeenCalled();
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    act(() => answers[0]!.land(["general", "new"]));
    await now("open");
    expect(said).not.toContain("gone");
  });

  it("asks afresh for each record, and nothing for one the list has", async () => {
    const { show, read, answers, now } = open(["general"], "old");
    act(() => answers[0]!.land(["general"]));
    await now("gone");
    show("general");
    expect(said.at(-1)).toBe("open");
    expect(read).toHaveBeenCalledTimes(1);
    said = [];
    show("new");
    expect(new Set(said)).toEqual(new Set(["asking"]));
    expect(read).toHaveBeenCalledTimes(2);
  });
});
