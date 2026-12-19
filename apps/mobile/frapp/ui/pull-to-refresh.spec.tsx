import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Pull to refresh on the phone (#8305): a pull fetches every read showing
 * again, never a disabled one, replaces a stuck fetch instead of waiting on
 * it, and the spinner follows the pull rather than background refetches.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});

import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { PullToRefresh } from "@/frapp/ui/pull-to-refresh";

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

function Reads({
  shown,
  gated,
}: {
  shown: () => Promise<string>;
  gated: () => Promise<string>;
}) {
  useQuery({ queryKey: ["shown"], queryFn: shown });
  useQuery({ queryKey: ["gated"], queryFn: gated, enabled: false });
  return <PullToRefresh />;
}

async function mount(
  shown: () => Promise<string>,
  gated: () => Promise<string> = vi.fn(async () => "gated"),
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await act(async () => {
    tree = create(
      <QueryClientProvider client={client}>
        <Reads shown={shown} gated={gated} />
      </QueryClientProvider>,
    );
  });
  const control = () => tree!.root.findByType("RefreshControl" as never);
  return { control, gated };
}

describe("PullToRefresh", () => {
  it("fetches the reads showing again, but never a disabled one", async () => {
    const shown = vi.fn(async () => "shown");
    const { control, gated } = await mount(shown);
    expect(shown).toHaveBeenCalledTimes(1);

    await act(async () => {
      control().props.onRefresh();
    });

    expect(shown).toHaveBeenCalledTimes(2);
    expect(gated).not.toHaveBeenCalled();
    expect(control().props.refreshing).toBe(false);
  });

  it("replaces a fetch that hangs, and holds the spinner until the pull's own fetch settles", async () => {
    let calls = 0;
    let finish: (value: string) => void = () => {};
    const signals: AbortSignal[] = [];
    const shown = vi.fn(
      ({ signal }: { signal: AbortSignal }) =>
        new Promise<string>((resolve) => {
          calls += 1;
          signals.push(signal);
          // The first fetch never answers, as on a dead socket.
          if (calls > 1) finish = resolve;
        }),
    );
    const { control } = await mount(shown as unknown as () => Promise<string>);
    expect(control().props.refreshing).toBe(false);

    await act(async () => {
      control().props.onRefresh();
    });
    expect(shown).toHaveBeenCalledTimes(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(control().props.refreshing).toBe(true);

    await act(async () => {
      finish("shown");
    });
    expect(control().props.refreshing).toBe(false);
  });

  it("puts the spinner down when a read fails, leaving the error to the read", async () => {
    let fail = false;
    const shown = vi.fn(async () => {
      if (fail) throw new Error("down");
      return "shown";
    });
    const { control } = await mount(shown);
    fail = true;

    await act(async () => {
      control().props.onRefresh();
    });

    expect(shown).toHaveBeenCalledTimes(2);
    expect(control().props.refreshing).toBe(false);
  });
});
