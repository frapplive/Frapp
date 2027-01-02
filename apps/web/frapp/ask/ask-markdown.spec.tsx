import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AskMarker } from "@repo/chat-core/ask-markdown";
import type { AskSource } from "@repo/validation";
import { AskMarkdown } from "./ask-markdown";
import { SourceOpened } from "./ask-sources";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const marker = (placed: AskMarker) => (
  <span data-testid="marker">{placed.source + 1}</span>
);

/** An answer's words as markdown, with its markers and names (3E4). */
describe("AskMarkdown", () => {
  it("draws bold, and a marker at the end of the words it backs", () => {
    render(
      <AskMarkdown
        text="Formal is **April 11**."
        citations={[{ source: 0, at: 23, quote: "" }]}
        entities={[]}
        sources={[]}
        marker={marker}
      />,
    );
    expect(screen.getByText("April 11").tagName).toBe("STRONG");
    expect(screen.getByTestId("marker")).toHaveTextContent("1");
  });

  it("marks a member it names, and links a channel only when the reader can open it", () => {
    const text = "Ask @Tess in #officers or #exec.";
    const { rerender } = render(
      <AskMarkdown
        text={text}
        citations={[]}
        entities={[
          { type: "member", id: "u1", name: "Tess" },
          { type: "channel", id: "c1", name: "officers" },
          { type: "channel", id: "c2", name: "exec" },
        ]}
        sources={[]}
        marker={marker}
        canOpenChannel={(id) => id === "c1"}
      />,
    );
    expect(screen.getByText("@Tess")).toHaveClass("ui-message-words-mention");
    expect(screen.getByRole("link", { name: "#officers" })).toHaveAttribute(
      "href",
      "/chat?channel=c1",
    );
    expect(screen.queryByRole("link", { name: "#exec" })).toBeNull();
    rerender(
      <AskMarkdown
        text={text}
        citations={[]}
        entities={[]}
        sources={[]}
        marker={marker}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("opens a channel at the message cited from it, and counts the press", () => {
    const text =
      "You asked in #officers. Nobody has answered in #officers or #exec.";
    const said = {
      id: "s1",
      kind: "chat",
      title: "#officers",
      detail: null,
      date: null,
      target: { type: "message", channel_id: "c1", message_id: "m1" },
    } as AskSource;
    const opened = vi.fn();
    render(
      <SourceOpened value={opened}>
        <AskMarkdown
          text={text}
          citations={[{ source: 0, at: text.indexOf(" Nobody"), quote: "" }]}
          entities={[
            { type: "channel", id: "c1", name: "officers" },
            { type: "channel", id: "c2", name: "exec" },
          ]}
          sources={[said]}
          marker={marker}
          canOpenChannel={() => true}
        />
      </SourceOpened>,
    );
    const named = screen.getAllByRole("link", { name: "#officers" });
    expect(named).toHaveLength(2);
    for (const link of named) {
      expect(link).toHaveAttribute("href", "/chat?channel=c1&message=m1");
    }
    // Nothing is cited from this one, so it opens the channel.
    const uncited = screen.getByRole("link", { name: "#exec" });
    expect(uncited).toHaveAttribute("href", "/chat?channel=c2");
    fireEvent.click(uncited);
    expect(opened).not.toHaveBeenCalled();
    fireEvent.click(named[0]!);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("draws a listed address as a link by its name, and any other as words (#8555)", () => {
    const listed = "https://drive.google.com/file/d/1a_B-c_D/view?usp=sharing";
    render(
      <AskMarkdown
        text={`The form: ${listed} and [the dues page](https://example.test/pay) or https://example.test/x`}
        citations={[]}
        entities={[]}
        links={[
          {
            url: listed,
            title: "Officer form.pdf",
            source: 0,
            has_image: false,
          },
        ]}
        sources={[]}
        marker={marker}
      />,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveAccessibleName("Officer form.pdf");
    expect(link).toHaveAttribute("href", listed);
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.queryByText(/usp=sharing/)).toBeNull();
    expect(link.closest("p")).toHaveTextContent(
      "The form: Officer form.pdf and the dues page or https://example.test/x",
    );
  });

  it("draws a list as rows, each item's markers at its end, one per source (Paul, 2026-12-15)", () => {
    const first = "- **Roof:** leaks in two rooms. Quote due Friday.";
    const second = "- **Boiler:** needs a part.";
    const text = `Open problems:\n\n${first}\n${second}`;
    const at = (line: string, words: string) =>
      text.indexOf(line) + line.indexOf(words) + words.length;
    const draw = vi.fn(marker);
    render(
      <AskMarkdown
        text={text}
        citations={[
          { source: 0, at: at(first, "rooms."), quote: "" },
          { source: 1, at: at(first, "Friday."), quote: "" },
          { source: 0, at: at(first, "Friday."), quote: "" },
          { source: 2, at: at(second, "part."), quote: "" },
        ]}
        entities={[]}
        sources={[]}
        marker={draw}
      />,
    );
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    // A word joiner glues each marker to the word before it.
    const words = (item: HTMLElement) =>
      item.textContent?.replaceAll("\u2060", "");
    expect(words(items[0]!)).toBe(
      "•Roof: leaks in two rooms. Quote due Friday.12",
    );
    expect(
      within(items[0]!)
        .getAllByTestId("marker")
        .map((m) => m.textContent),
    ).toEqual(["1", "2"]);
    expect(words(items[1]!)).toBe("•Boiler: needs a part.3");
    expect(screen.getByText("Open problems:").tagName).toBe("P");
    // The one marker kept for source 1 stands for both of its citations.
    expect(draw).toHaveBeenCalledWith(expect.objectContaining({ source: 0 }), [
      expect.objectContaining({ source: 0 }),
    ]);
  });
});
