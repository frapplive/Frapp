import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  enabled: true,
  ready: true,
  pending: false,
  failed: false,
  setEnabled: vi.fn(),
  toast: vi.fn(),
  offline: false,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useAutoplayGifsSetting: () => ({
    enabled: state.enabled,
    ready: state.ready,
    pending: state.pending,
    failed: state.failed,
    setEnabled: state.setEnabled,
  }),
}));

vi.mock("@/lib/hooks/use-toast", () => ({
  useToast: () => ({ toast: state.toast }),
}));

vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline, probeOnce: vi.fn() }),
}));

const { AutoplayGifsSection } = await import("./autoplay-gifs-section");

/** Settings → Chat → GIFs → Play GIFs automatically (Winston, 2026-11-30). */
describe("AutoplayGifsSection", () => {
  beforeEach(() => {
    Object.assign(state, {
      enabled: true,
      ready: true,
      pending: false,
      failed: false,
      offline: false,
    });
    state.setEnabled.mockReset();
    state.toast.mockReset();
  });

  it("shows the switch on by default under GIFs, and turns it off", async () => {
    const { container } = render(<AutoplayGifsSection />);
    expect(screen.getByRole("heading", { name: "GIFs" })).toBeInTheDocument();
    const toggle = screen.getByRole("switch", {
      name: "Play GIFs automatically",
    });
    expect(toggle).toBeChecked();
    // Settings search lands here.
    expect(container.querySelector("#autoplay-gifs")).not.toBeNull();

    await userEvent.click(toggle);
    expect(state.setEnabled).toHaveBeenCalledWith(false);
  });

  it("shows off for a member who turned it off, and turns it back on", async () => {
    state.enabled = false;
    render(<AutoplayGifsSection />);
    const toggle = screen.getByRole("switch", {
      name: "Play GIFs automatically",
    });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(state.setEnabled).toHaveBeenCalledWith(true);
  });

  it("draws nothing until settings answer, so it never flips under the member", () => {
    state.ready = false;
    const { container } = render(<AutoplayGifsSection />);
    expect(container).toBeEmptyDOMElement();
  });

  it("holds the switch while offline, and says once when a save failed", () => {
    state.offline = true;
    state.failed = true;
    const { rerender } = render(<AutoplayGifsSection />);
    expect(
      screen.getByRole("switch", { name: "Play GIFs automatically" }),
    ).toBeDisabled();
    rerender(<AutoplayGifsSection />);
    expect(state.toast).toHaveBeenCalledTimes(1);
  });
});
