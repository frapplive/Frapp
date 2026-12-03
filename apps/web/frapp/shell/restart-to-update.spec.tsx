import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { RESTART_TO_UPDATE_WORDS, RestartToUpdate } from "./restart-to-update";

afterEach(() => {
  delete (window as { frappDesktop?: unknown }).frappDesktop;
});

const shell = (waiting: string | null, restartToUpdate = vi.fn()) => {
  (window as { frappDesktop?: unknown }).frappDesktop = {
    openExternal: async () => true,
    updateReady: async () => waiting,
    restartToUpdate,
  };
  return restartToUpdate;
};

describe("Restart to update in the new Frapp's sidebar", () => {
  it("draws nothing in a browser, or while no update is waiting", async () => {
    const browser = render(<RestartToUpdate form="full" />);
    await act(async () => {});
    expect(browser.container.innerHTML).toBe("");
    browser.unmount();

    shell(null);
    const idle = render(<RestartToUpdate form="full" />);
    await act(async () => {});
    expect(idle.container.innerHTML).toBe("");
  });

  it("restarts the app onto the waiting update when pressed", async () => {
    const restart = shell("0.1.3120");
    render(<RestartToUpdate form="full" />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: RESTART_TO_UPDATE_WORDS.restart }));
    expect(restart).toHaveBeenCalledTimes(1);
  });

  it("names the version on the rail's symbol", async () => {
    shell("0.1.3120");
    render(<RestartToUpdate form="rail" />);
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Restart to update to 0.1.3120" })).toBeTruthy();
  });
});
