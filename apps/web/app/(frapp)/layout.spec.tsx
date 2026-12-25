import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/frapp/house/house", () => ({
  HouseProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/frapp/root/app-moved", () => ({
  AppMoved: ({ children }: { children: ReactNode }) => children,
}));

import NewFrappLayout from "./layout";

describe("every page of the new Frapp", () => {
  // In the page itself and before it, so it is there when nothing else came.
  it("carries the watch over its start, ahead of what it draws", () => {
    const page = renderToStaticMarkup(
      <NewFrappLayout>
        <p>Sigma Phi Gamma</p>
      </NewFrappLayout>,
    );
    expect(page.startsWith("<script>")).toBe(true);
    const [script, drawn] = page.split("</script>");
    expect(script).toContain("__frappStarted");
    expect(drawn).toContain("Sigma Phi Gamma");
  });
});
