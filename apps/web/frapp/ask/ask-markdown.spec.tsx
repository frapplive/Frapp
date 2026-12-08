import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { AskMarker } from "@repo/chat-core/ask-markdown";
import { AskMarkdown } from "./ask-markdown";

const marker = (placed: AskMarker) => (
  <span data-testid="marker">{placed.source + 1}</span>
);

/** An answer's words as markdown, with its markers and names (3E4). */
describe("AskMarkdown", () => {
  it("draws bold and a marker where the server placed it", () => {
    render(
      <AskMarkdown
        text="Formal is **April 11**."
        citations={[{ source: 0, at: 23, quote: "" }]}
        entities={[]}
        marker={marker}
      />,
    );
    expect(screen.getByText("April 11").tagName).toBe("STRONG");
    expect(screen.getByTestId("marker")).toHaveTextContent("1");
  });

  it("marks a member it names, and links a channel only when the reader can open it", () => {
    const text = "Ask @Tess in #cabinet or #exec.";
    const { rerender } = render(
      <AskMarkdown
        text={text}
        citations={[]}
        entities={[
          { type: "member", id: "u1", name: "Tess" },
          { type: "channel", id: "c1", name: "cabinet" },
          { type: "channel", id: "c2", name: "exec" },
        ]}
        marker={marker}
        canOpenChannel={(id) => id === "c1"}
      />,
    );
    expect(screen.getByText("@Tess").tagName).toBe("MARK");
    expect(screen.getByRole("link", { name: "#cabinet" })).toHaveAttribute(
      "href",
      "/chat?channel=c1",
    );
    expect(screen.queryByRole("link", { name: "#exec" })).toBeNull();
    rerender(
      <AskMarkdown text={text} citations={[]} entities={[]} marker={marker} />,
    );
    expect(screen.queryByRole("link")).toBeNull();
  });
});
