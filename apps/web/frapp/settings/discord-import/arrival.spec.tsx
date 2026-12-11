import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ARRIVAL_MOMENT } from "./arrival";

/**
 * The landing (#3493), ported from legacy `discord-import-page.spec.tsx`:
 * drawn through the finished state, as the page draws it. jsdom has no Web
 * Animations, so `animate` is recorded rather than played.
 */

const state = vi.hoisted(() => ({ progress: vi.fn() }));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDiscordImportProgress: (id: string, options: object) =>
    state.progress(id, options),
}));
vi.mock("@repo/hooks/use-discord-import", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDiscordImportProgress: (id: string, options: object) =>
    state.progress(id, options),
}));

import { ImportFinished } from "./states";

type Row = Parameters<typeof ImportFinished>[0]["row"];

const n = (count: number) => count.toLocaleString("en-US");

const done = () =>
  ({
    id: "big",
    status: "completed",
    source: "bot",
    guild_name: "Tau Nu Discord",
    imported_messages: 145574,
    attachments_imported: 0,
    channels_total: 1146,
    channels_done: 1146,
    warnings: [],
    error: null,
    // It just finished: the landing plays only within a week of that.
    completed_at: new Date(Date.now() - 60_000).toISOString(),
  }) as unknown as Row;

const categories = [
  { category: null, channels: 2, threads: 0, done: 2, failed: 0 },
  {
    category: "Notifications",
    channels: 3,
    threads: 630,
    done: 633,
    failed: 0,
  },
  { category: "Secret", channels: 5, threads: 44, done: 49, failed: 0 },
];

const loaded = () => ({
  data: { counts: {}, running: [], recent: [], failed: [], categories },
  isPending: false,
  isError: false,
  refetch: vi.fn(),
});

const pending = () => ({
  data: undefined,
  isPending: true,
  isError: false,
  refetch: vi.fn(),
});

function reducedMotion(reduce: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: reduce && query.includes("prefers-reduced-motion"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

const animate = vi.fn(() => ({ cancel: vi.fn() }));

function Finished({ row = done() }: { row?: Row }) {
  return (
    <ImportFinished
      row={row}
      onDelete={vi.fn()}
      deleting={false}
      onResume={vi.fn()}
      resuming={false}
      channels={null}
    />
  );
}

/** What the Messages row draws while its count runs up. */
const messagesShown = () => {
  const value = (
    screen.getByText("Messages").closest('[role="listitem"]') as HTMLElement
  ).querySelector("[data-value]");
  return (
    value?.querySelector('[aria-hidden="true"]')?.textContent ??
    value?.textContent
  );
};

const delays = () =>
  animate.mock.calls.map(
    (call) => (call as unknown as [unknown, { delay: number }])[1].delay,
  );

const KEY = "frapp:discord-import-landed:big";

beforeEach(() => {
  window.localStorage.clear();
  animate.mockClear();
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: animate,
  });
  state.progress.mockReturnValue(loaded());
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the landing", () => {
  it("lands once: the categories drop in, the count runs up, the light sweeps, then it rests", () => {
    vi.useFakeTimers();
    reducedMotion(false);
    const { container } = render(<Finished />);

    const list = screen.getByRole("list", { name: "By Discord category" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "No category22 channels and threads",
      "Notifications633633 channels and threads",
      "Secret4949 channels and threads",
    ]);
    // Each row lands after the one above it; the mark and the light wait for
    // the count to land.
    const step = ARRIVAL_MOMENT.staggerMs;
    expect(delays().sort((a, b) => a - b)).toEqual([
      0,
      step,
      2 * step,
      ARRIVAL_MOMENT.countMs,
      ARRIVAL_MOMENT.countMs,
    ]);
    expect(screen.getByTestId("discord-import-sweep")).toBeInTheDocument();
    // The count starts from nothing on screen; a reader gets the total.
    expect(messagesShown()).toBe("0");
    expect(screen.getByText(n(145574))).toHaveClass("fr:sr-only");

    act(() => {
      vi.advanceTimersByTime(ARRIVAL_MOMENT.countMs / 2);
    });
    const midway = Number(messagesShown()?.replace(/,/g, ""));
    expect(midway).toBeGreaterThan(0);
    expect(midway).toBeLessThan(145574);

    act(() => {
      vi.advanceTimersByTime(
        ARRIVAL_MOMENT.totalMs - ARRIVAL_MOMENT.countMs / 2 - 1,
      );
    });
    // Still playing a moment before the end.
    expect(screen.getByTestId("discord-import-sweep")).toBeInTheDocument();
    expect(window.localStorage.getItem(KEY)).toBeNull();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId("discord-import-sweep")).toBeNull();
    expect(container.querySelector("[data-arrival]")).toBeNull();
    expect(messagesShown()).toBe(n(145574));
    expect(window.localStorage.getItem(KEY)).toBe("1");
  });

  it("waits for the categories, so none arrive mid-moment", () => {
    vi.useFakeTimers();
    reducedMotion(false);
    state.progress.mockReturnValue(pending());
    const { container, rerender } = render(<Finished />);
    expect(animate).not.toHaveBeenCalled();
    // It holds its first frame rather than showing the end first.
    expect(messagesShown()).toBe("0");
    expect(container.querySelector('[data-arrival="holding"]')).not.toBeNull();

    state.progress.mockReturnValue(loaded());
    rerender(<Finished />);
    expect(screen.getByTestId("discord-import-sweep")).toBeInTheDocument();
  });

  it("gives up and rests when the categories take too long", () => {
    vi.useFakeTimers();
    reducedMotion(false);
    state.progress.mockReturnValue(pending());
    const { container } = render(<Finished />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelector("[data-arrival]")).toBeNull();
    expect(messagesShown()).toBe(n(145574));
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("plays again next time when the person leaves mid-way", () => {
    vi.useFakeTimers();
    reducedMotion(false);
    const { unmount } = render(<Finished />);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(ARRIVAL_MOMENT.totalMs);
    });
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("rests on an import that finished more than a week ago", () => {
    reducedMotion(false);
    render(
      <Finished
        row={
          {
            ...done(),
            completed_at: new Date(Date.now() - 8 * 86_400_000).toISOString(),
          } as Row
        }
      />,
    );
    expect(animate).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "By Discord category" }),
    ).toBeInTheDocument();
  });

  it("shows the frame it lands on under reduced motion", () => {
    reducedMotion(true);
    const { container } = render(<Finished />);
    expect(animate).not.toHaveBeenCalled();
    expect(screen.queryByTestId("discord-import-sweep")).toBeNull();
    expect(messagesShown()).toBe(n(145574));
    // Still there at rest: the categories and the check mark.
    expect(
      screen.getByRole("heading", { name: "By Discord category" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".lucide-circle-check")).not.toBeNull();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("doesn't play again once it has landed", () => {
    reducedMotion(false);
    window.localStorage.setItem(KEY, "1");
    render(<Finished />);
    expect(animate).not.toHaveBeenCalled();
    expect(messagesShown()).toBe(n(145574));
  });

  it("plays for nothing that stopped part-way", () => {
    reducedMotion(false);
    const { container } = render(
      <Finished
        row={{ ...done(), status: "cancelled", channels_done: 300 } as Row}
      />,
    );
    expect(animate).not.toHaveBeenCalled();
    expect(container.querySelector(".lucide-circle-check")).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "By Discord category" }),
    ).toBeNull();
  });
});
