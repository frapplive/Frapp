import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
// The whole shell, for what importing it brings along.
import "./frapp-shell";

const { read, captureException } = vi.hoisted(() => ({
  /** The files naming the notes that something asked for. */
  read: [] as string[],
  captureException: vi.fn(),
}));

vi.mock("@sentry/nextjs", async (original) => ({
  ...(await original<typeof import("@sentry/nextjs")>()),
  captureException,
}));
vi.mock("./whats-new-host", () => {
  read.push("whats-new-host");
  return {
    WhatsNewHost: () => <div role="region" aria-label="What's new" />,
  };
});
vi.mock("@/lib/whats-new", () => {
  read.push("lib/whats-new");
  return {};
});

const withTheShell = [...read];

describe("WhatsNewLater", () => {
  it("keeps the notes out of what the shell loads first (#8692)", () => {
    expect(withTheShell).toEqual([]);
  });

  it("brings What's new once the page is up", async () => {
    const { WhatsNewLater } = await import("./whats-new-later");
    render(<WhatsNewLater />);
    expect(
      await screen.findByRole("region", { name: "What's new" }),
    ).toBeInTheDocument();
  });

  it("draws nothing and reports it when the fetch fails", async () => {
    vi.resetModules();
    vi.doMock("./whats-new-host", () => {
      throw new Error("Failed to load chunk");
    });
    const { WhatsNewLater } = await import("./whats-new-later");
    const { container } = render(<WhatsNewLater />);
    await waitFor(() => expect(captureException).toHaveBeenCalledTimes(1));
    expect(captureException.mock.calls[0]![1]).toMatchObject({
      tags: { surface: "whats-new-load" },
    });
    expect(container).toBeEmptyDOMElement();
  });
});
