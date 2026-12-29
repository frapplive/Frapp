import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
  useQuery,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHeldLink } from "./held-link";

/** An open file's link, over a real read of it. */
function open(read: () => Promise<string>, cached?: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  if (cached) client.setQueryData(["file"], cached, { updatedAt: 0 });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const seen: (string | null)[] = [];
  const view = renderHook(
    () => {
      const query = useQuery({ queryKey: ["file"], queryFn: read });
      const link = useHeldLink(query, query.data ?? null);
      if (seen.at(-1) !== link.url) seen.push(link.url);
      return link;
    },
    { wrapper },
  );
  return { ...view, client, seen };
}

afterEach(() => onlineManager.setOnline(true));

describe("the link an open file is drawn from", () => {
  it("waits past a link kept from before for the one on its way", async () => {
    const { result, seen } = open(async () => "new", "past its hour");
    await waitFor(() => expect(result.current.url).toBe("new"));
    expect(seen).toEqual([null, "new"]);
  });

  it("is held while the read mints others, until Try again", async () => {
    const links = ["one", "two", "three"];
    const { result, client, seen } = open(async () => links.shift()!);
    await waitFor(() => expect(result.current.url).toBe("one"));
    await act(() => client.refetchQueries({ queryKey: ["file"] }));
    expect(client.getQueryData(["file"])).toBe("two");
    expect(result.current).toMatchObject({ url: "one", attempt: 0 });

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.url).toBe("three"));
    expect(result.current.attempt).toBe(1);
    // Never the link that failed, nor the older one at hand.
    expect(seen).toEqual([null, "one", null, "three"]);
  });

  it("lets go of a link that is taken back, as a new version's is", async () => {
    const links = ["one", "two"];
    const { result, client, seen } = open(async () => {
      await new Promise((done) => setTimeout(done, 20));
      return links.shift()!;
    });
    await waitFor(() => expect(result.current.url).toBe("one"));
    await act(() => client.resetQueries({ queryKey: ["file"] }));
    await waitFor(() => expect(result.current.url).toBe("two"));
    expect(seen).toEqual([null, "one", null, "two"]);
  });

  it("answers Try again offline with the link at hand, and holds it", async () => {
    const read = vi.fn(async () => "one");
    const { result } = open(read);
    await waitFor(() => expect(result.current.url).toBe("one"));
    onlineManager.setOnline(false);
    read.mockResolvedValue("two");
    act(() => result.current.retry());
    await waitFor(() =>
      expect(result.current).toMatchObject({ url: "one", attempt: 1 }),
    );
    expect(read).toHaveBeenCalledTimes(1);
    // Back online the read lands, and the file being read stays as it is.
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(result.current).toMatchObject({ url: "one", attempt: 1 });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.url).toBe("two"));
  });
});
