import { describe, expect, it } from "vitest";
import {
  ASK_RENDER_ELEMENTS,
  askMarkers,
  askPlainWords,
  askPreviewMarkdown,
  remarkAskAnswer,
  ASK_LIST_LEAD,
  askMarkersOf,
  remarkAskBlocks,
  remarkAskLists,
  remarkAskMarkersAtEnd,
  rehypeAskBlocks,
} from "./ask-markdown";

/** The Ask answer's markdown (#5429): markers, names, lists, previews, copy. */

const cite = (source: number, at: number) => ({ source, at, quote: "" });

interface Node {
  type: string;
  value?: string;
  position?: unknown;
  ordered?: boolean;
  start?: number;
  children?: Node[];
  data?: { hName?: string; hProperties?: Record<string, string> };
}
const text = (value: string): Node => ({ type: "text", value });

describe("askMarkers", () => {
  it("lists each marker where the server put it, one per source at one place", () => {
    expect(
      askMarkers({
        text: "Quorum is half. It was voted.",
        citations: [cite(0, 15), cite(0, 15), cite(1, 29)],
      }),
    ).toEqual([
      { at: 15, source: 0, index: 0 },
      { at: 29, source: 1, index: 2 },
    ]);
  });
});

/** A text node the parser would have made for `source.slice(start, end)`. */
const at = (value: string, start: number): Node => ({
  type: "text",
  value,
  position: { start: { offset: start }, end: { offset: start + value.length } },
});

describe("remarkAskAnswer", () => {
  const entities = [{ type: "member" as const, id: "u1", name: "Ana Ruiz" }];
  const kinds = (nodes: Node[]) =>
    nodes.map((node) => node.data?.hName ?? node.value);

  it("puts a marker in the text that holds its offset, and lifts listed names", () => {
    const source = "Ask @Ana Ruiz now. Then go.";
    const paragraph: Node = { type: "paragraph", children: [at(source, 0)] };
    remarkAskAnswer({
      entities,
      markers: [{ at: 18, source: 0, index: 0 }],
      source,
    })({ type: "root", children: [paragraph] } as never);
    expect(kinds(paragraph.children!)).toEqual([
      "Ask ",
      "span",
      " now.",
      "sup",
      " Then go.",
    ]);
    expect(paragraph.children![1]!.data!.hProperties).toEqual({
      "data-ask-entity": "member",
      "data-ask-id": "u1",
    });
    expect(paragraph.children![3]!.data!.hProperties).toEqual({
      "data-ask-marker": "0",
    });
  });

  it("keeps a marker on its sentence where the parse dropped characters", () => {
    // A space before the line break is not in the text node's value.
    const source = "Fact one. \nFact two.";
    const node: Node = {
      type: "text",
      value: "Fact one.\nFact two.",
      position: { start: { offset: 0 }, end: { offset: 20 } },
    };
    const paragraph: Node = { type: "paragraph", children: [node] };
    remarkAskAnswer({
      entities: [],
      markers: [{ at: 9, source: 0, index: 0 }],
      source,
    })({ type: "root", children: [paragraph] } as never);
    expect(kinds(paragraph.children!)).toEqual([
      "Fact one.",
      "sup",
      "\nFact two.",
    ]);
  });

  it("puts a marker that falls after a closing ** right after the bold", () => {
    const source = "**Photos.** Bring one.";
    const strong: Node = { type: "strong", children: [at("Photos.", 2)] };
    const paragraph: Node = {
      type: "paragraph",
      children: [strong, at(" Bring one.", 11)],
    };
    remarkAskAnswer({
      entities: [],
      markers: [{ at: 11, source: 0, index: 0 }],
      source,
    })({ type: "root", children: [paragraph] } as never);
    expect(kinds(strong.children!)).toEqual(["Photos."]);
    expect(kinds(paragraph.children!.slice(1))).toEqual(["sup", " Bring one."]);
  });

  it("never puts a marker or a name inside a link's words", () => {
    // "See [Bylaws](https://x.y). Next" with the marker just after the link.
    const source = "See [Bylaws](https://x.y). Next";
    const link: Node = { type: "link", children: [at("Bylaws", 5)] };
    const paragraph: Node = {
      type: "paragraph",
      children: [at("See ", 0), link, at(". Next", 25)],
    };
    remarkAskAnswer({
      entities,
      markers: [{ at: 25, source: 0, index: 0 }],
      source,
    })({ type: "root", children: [paragraph] } as never);
    expect(kinds(link.children!)).toEqual(["Bylaws"]);
    expect(kinds(paragraph.children!.slice(2))).toEqual(["sup", ". Next"]);
  });
});

describe("remarkAskLists", () => {
  it("draws a list as lines led by a bullet, a nested one indented", () => {
    const item = (...children: Node[]): Node => ({
      type: "listItem",
      children,
    });
    const paragraph = (value: string): Node => ({
      type: "paragraph",
      children: [text(value)],
    });
    const tree: Node = {
      type: "root",
      children: [
        {
          type: "list",
          ordered: false,
          children: [
            item(paragraph("Tickets")),
            item(paragraph("Photos"), {
              type: "list",
              ordered: true,
              start: 1,
              children: [item(paragraph("Camera"))],
            }),
          ],
        },
      ],
    };
    remarkAskLists()(tree as never);
    const lines = tree.children![0]!;
    expect(lines.type).toBe("paragraph");
    expect(
      lines
        .children!.map((node) => (node.type === "break" ? "\n" : node.value))
        .join(""),
    ).toBe("• Tickets\n• Photos\n  1. Camera");
  });
});

describe("askPreviewMarkdown", () => {
  it("holds back an unclosed bold until the chunk that closes it", () => {
    expect(askPreviewMarkdown("Bring **Pho")).toBe("Bring Pho");
    expect(askPreviewMarkdown("Bring **Photos** now")).toBe(
      "Bring **Photos** now",
    );
    expect(askPreviewMarkdown("Bring ***Pho")).toBe("Bring Pho");
    expect(askPreviewMarkdown("Bring *")).toBe("Bring ");
    expect(askPreviewMarkdown("Use `a**b` and **Pho")).toBe(
      "Use `a**b` and Pho",
    );
  });

  it("closes an open code fence for now, and leaves a list bullet alone", () => {
    expect(askPreviewMarkdown("```\nnpm")).toBe("```\nnpm\n```");
    expect(askPreviewMarkdown("* Tickets\n* Pho")).toBe("* Tickets\n* Pho");
  });
});

describe("askPlainWords", () => {
  it("copies the words without the markdown", () => {
    expect(
      askPlainWords("**Photos.** Bring *one* camera:\n- `Canon`\n- Nikon"),
    ).toBe("Photos. Bring one camera:\n• Canon\n• Nikon");
    expect(askPlainWords("Bring _one_. See [the bylaws](https://x.y).")).toBe(
      "Bring one. See the bylaws.",
    );
  });

  it("leaves what is not emphasis as written", () => {
    expect(askPlainWords("Form: https://x.org/a__b__c")).toBe(
      "Form: https://x.org/a__b__c",
    );
    expect(askPlainWords("Use \\*args.")).toBe("Use *args.");
  });
});

describe("ASK_RENDER_ELEMENTS", () => {
  it("leaves titles out, so an answer's ## reads as its text (#6415)", () => {
    for (const title of ["h1", "h2", "h3"]) {
      expect(ASK_RENDER_ELEMENTS).not.toContain(title);
    }
    expect(ASK_RENDER_ELEMENTS).not.toContain("a");
    expect(ASK_RENDER_ELEMENTS).toContain("strong");
  });
});

const paragraph = (...children: Node[]): Node => ({
  type: "paragraph",
  children,
});
const marker = (index: number): Node => ({
  type: "askMarker",
  children: [text(String(index + 1))],
  data: { hName: "sup", hProperties: { "data-ask-marker": String(index) } },
});
const markersIn = (node: Node) =>
  (node.children ?? [])
    .filter((child) => child.type === "askMarker")
    .map((child) => child.data!.hProperties!);

describe("remarkAskBlocks", () => {
  it("keeps a list a list: each item one tight paragraph, led by its bullet or number", () => {
    const tree: Node = {
      type: "root",
      children: [
        {
          type: "list",
          ordered: true,
          start: 3,
          children: [
            {
              type: "listItem",
              children: [
                paragraph(text("Tickets")),
                paragraph(text("Then photos")),
              ],
            },
            {
              type: "listItem",
              children: [
                paragraph(text("Camera")),
                {
                  type: "list",
                  ordered: false,
                  children: [
                    { type: "listItem", children: [paragraph(text("Lens"))] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    remarkAskBlocks()(tree as never);
    const list = tree.children![0]! as Node & { spread?: boolean };
    expect(list.type).toBe("list");
    expect(list.spread).toBe(false);
    const [first, second] = list.children!;
    expect(first!.data!.hProperties).toEqual({ [ASK_LIST_LEAD]: "3." });
    expect(second!.data!.hProperties).toEqual({ [ASK_LIST_LEAD]: "4." });
    const words = (item: Node) =>
      item
        .children![0]!.children!.map((node) =>
          node.type === "break" ? "\n" : node.value,
        )
        .join("");
    expect(words(first!)).toBe("Tickets\nThen photos");
    expect(words(second!)).toBe("Camera\n\u00a0\u00a0• Lens");
  });
});

describe("remarkAskMarkersAtEnd", () => {
  const markers = [
    { at: 5, source: 0, index: 0 },
    { at: 9, source: 0, index: 1 },
    { at: 14, source: 1, index: 2 },
  ];

  it("moves a paragraph's markers to its end, one per source, in first-cited order", () => {
    const words = paragraph(
      text("Soaked."),
      marker(0),
      text(" Mold "),
      { type: "strong", children: [text("now.")] },
      marker(2),
      text(" Again. "),
      marker(1),
    );
    remarkAskMarkersAtEnd({ markers })({
      type: "root",
      children: [words],
    } as never);
    expect(words.children!.map((node) => node.value ?? node.type)).toEqual([
      "Soaked.",
      " Mold ",
      "strong",
      " Again.",
      "askMarker",
      "askMarker",
    ]);
    expect(markersIn(words)).toEqual([
      { "data-ask-marker": "0", "data-ask-also": "1" },
      { "data-ask-marker": "2" },
    ]);
  });

  it("keeps each line's markers on that line, soft or hard break, in a heading too", () => {
    const lines = paragraph(
      text("Monday: chapter."),
      marker(0),
      text("\nTuesday: dues."),
      marker(2),
      { type: "break" },
      text("Wednesday."),
    );
    const heading = {
      type: "heading",
      children: [text("Big"), marker(0), text(" title")],
    };
    remarkAskMarkersAtEnd({ markers })({
      type: "root",
      children: [lines, heading],
    } as never);
    expect(lines.children!.map((node) => node.value ?? node.type)).toEqual([
      "Monday: chapter.",
      "askMarker",
      "break",
      "Tuesday: dues.",
      "askMarker",
      "break",
      "Wednesday.",
    ]);
    expect(heading.children.map((node) => node.value ?? node.type)).toEqual([
      "Big",
      " title",
      "askMarker",
    ]);
  });

  it("finds a marker inside bold, and leaves a paragraph with none alone", () => {
    const bold = paragraph({
      type: "strong",
      children: [text("Soon"), marker(2)],
    });
    const plain = paragraph(text("Nothing cited."));
    remarkAskMarkersAtEnd({ markers })({
      type: "root",
      children: [bold, plain],
    } as never);
    expect(bold.children![0]!.children).toEqual([text("Soon")]);
    expect(markersIn(bold)).toEqual([{ "data-ask-marker": "2" }]);
    expect(plain.children).toEqual([text("Nothing cited.")]);
  });
});

describe("askMarkersOf", () => {
  it("lists a marker and the ones it stands for, skipping any it can't find", () => {
    const markers = [
      { at: 1, source: 0, index: 0 },
      { at: 2, source: 0, index: 1 },
    ];
    expect(
      askMarkersOf(markers, { "data-ask-marker": "0", "data-ask-also": "1,7" }),
    ).toEqual(markers);
    expect(askMarkersOf(markers, null)).toEqual([]);
  });
});

describe("rehypeAskBlocks", () => {
  const el = (tagName: string, ...children: HastLike[]): HastLike => ({
    type: "element",
    tagName,
    properties: {},
    children,
  });
  type HastLike = {
    type: string;
    tagName?: string;
    value?: string;
    properties?: object;
    children?: HastLike[];
  };
  const t = (value: string): HastLike => ({ type: "text", value });

  it("keeps blocks, wraps a stray line in a paragraph and drops the separators", () => {
    const root: HastLike = {
      type: "root",
      children: [
        el("h2", t("Housing")),
        t("\n"),
        el("p", t("Raise these:")),
        t("\n"),
        el(
          "ul",
          t("\n"),
          el("li", t("Fan")),
          t("\n"),
          el("li", t("Door")),
          t("\n"),
        ),
        t("\n"),
        el("hr"),
      ],
    };
    rehypeAskBlocks({ allowed: new Set(["p", "ul", "li", "strong"]) })(
      root as never,
    );
    expect(root.children).toEqual([
      el("p", t("Housing")),
      el("p", t("Raise these:")),
      el("ul", el("li", t("Fan")), el("li", t("Door"))),
    ]);
  });
});
