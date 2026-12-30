import { act, render, screen } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { view, warmQuietly } from "./page-code";

type Page = () => ReactNode;

/** A page whose fetches are answered by hand, oldest first. */
function fetched() {
  const asked: { here: () => void; gone: () => void }[] = [];
  const load = vi.fn(
    () =>
      new Promise<Page>((resolve, reject) => {
        asked.push({
          here: () => resolve(() => <p>The page</p>),
          gone: () => reject(new Error("Failed to load chunk")),
        });
      }),
  );
  return { asked, load, page: view(load, () => <p>Waiting</p>) };
}

class Boundary extends Component<{ children: ReactNode }, { broke: boolean }> {
  override state = { broke: false };
  static getDerivedStateFromError() {
    return { broke: true };
  }
  override render() {
    return this.state.broke ? (
      <button onClick={() => this.setState({ broke: false })}>Try again</button>
    ) : (
      this.props.children
    );
  }
}

const drawn = (Draw: Page | React.ComponentType) => (
  <>
    <p>The list</p>
    <Boundary>
      <Draw />
    </Boundary>
  </>
);

/** A page fetched as its own piece of code (#9423). */
describe("a page's code", () => {
  it("waits in the page's own place, everything around it staying", async () => {
    const { asked, page } = fetched();
    await act(async () => void render(drawn(page.Draw)));
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.getByText("The list")).toBeVisible();
    await act(async () => asked[0]!.here());
    expect(screen.getByText("The page")).toBeInTheDocument();
  });

  it("draws at once when it was fetched ahead, and is fetched once", async () => {
    const { asked, load, page } = fetched();
    const ahead = page.warm();
    asked[0]!.here();
    await ahead;
    render(drawn(page.Draw));
    expect(screen.getByText("The page")).toBeInTheDocument();
    expect(load).toHaveBeenCalledOnce();
  });

  it("asks again when opened after a failed fetch ahead", async () => {
    const { asked, load, page } = fetched();
    const ahead = warmQuietly(page.warm);
    asked[0]!.gone();
    await ahead;
    await act(async () => void render(drawn(page.Draw)));
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    await act(async () => asked[1]!.here());
    expect(screen.getByText("The page")).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("says so once when it doesn't come, and asks again on Try again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { asked, load, page } = fetched();
    await act(async () => void render(drawn(page.Draw)));
    await act(async () => asked[0]!.gone());
    expect(load).toHaveBeenCalledOnce();
    await act(async () => screen.getByText("Try again").click());
    await act(async () => asked[1]!.here());
    expect(screen.getByText("The page")).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
