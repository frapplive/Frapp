import { act, cleanup, render } from "@testing-library/react";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { contentAway } from "../ui/content-ready";
import { MoveTiming } from "./content-marker";

let address = new URL("https://frapp.test/chat");
vi.mock("next/navigation", () => ({
  usePathname: () => address.pathname,
  useSearchParams: () => address.searchParams,
}));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  contentAway();
  setRecorder(null);
  vi.useRealTimers();
});

it("records a chat opened once, though it takes the link's message off its address", async () => {
  const { rows } = recordRows();
  address = new URL("/events", address);
  const { rerender } = render(<MoveTiming />);
  const at = async (to: string) => {
    address = new URL(to, address);
    await act(async () => rerender(<MoveTiming />));
    await act(() => vi.advanceTimersByTimeAsync(50));
  };
  await at("/events");
  await at("/chat?channel=a&message=9");
  await at("/chat?channel=a");
  await at("/chat?channel=a&thread=t&message=8");
  await at("/chat?channel=a&thread=t");
  await at("/messages?channel=d&message=7");
  await at("/messages?channel=d");
  await at("/chat?channel=b");
  expect((await rows()).map(({ name, screen }) => [name, screen])).toEqual([
    ["events", undefined],
    ["chat/channel", "events"],
    ["chat/channel/thread", "chat/channel"],
    ["messages/channel", "chat/channel/thread"],
    ["chat/channel", "messages/channel"],
  ]);
});
