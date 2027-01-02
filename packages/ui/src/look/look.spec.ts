import {
  accent,
  color,
  elevation,
  entryText,
  eventTypeColor,
  font,
  lifted,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { paper, person, ticket as ticketPaper } from "@repo/theme/paper";
import { StyleSheet } from "react-native";
import { describe, expect, it } from "vitest";
import { look, type Style } from "./look";
import { phoneLook } from "./phone";
import { webLook } from "./web";
import { cssOf } from "./web-css";

/** Every key a box can set: what it becomes on web, and on the phone. */
const KEYS: {
  [
    K in Exclude<
      keyof Style,
      | "text"
      | "typed"
      | "textWeight"
      | "overlap"
      | "tilt"
      | "color"
      | "paper"
      | "shadow"
      | "ring"
      | "fill"
      | "stroke"
    >
  ]-?: [value: NonNullable<Style[K]>, css: string, phone: unknown];
} = {
  position: ["absolute", "position: absolute", "absolute"],
  top: [3, "top: var(--fr-spacing-3)", space[3]],
  bottom: [3, "bottom: var(--fr-spacing-3)", space[3]],
  left: [2, "left: var(--fr-spacing-2)", space[2]],
  right: [2, "right: var(--fr-spacing-2)", space[2]],
  flexDirection: ["row", "flex-direction: row", "row"],
  flexWrap: ["wrap", "flex-wrap: wrap", "wrap"],
  flex: [1, "flex: 1 1 0%", 1],
  flexGrow: [1, "flex-grow: 1", 1],
  flexShrink: [1, "flex-shrink: 1", 1],
  alignItems: ["center", "align-items: center", "center"],
  alignSelf: ["flex-start", "align-self: flex-start", "flex-start"],
  justifyContent: ["center", "justify-content: center", "center"],
  gap: [2, "gap: var(--fr-spacing-2)", space[2]],
  rowGap: [2, "row-gap: var(--fr-spacing-2)", space[2]],
  columnGap: [3, "column-gap: var(--fr-spacing-3)", space[3]],
  marginTop: [1.5, "margin-top: var(--fr-spacing-1_5)", space[1.5]],
  paddingVertical: [3, "padding-block: var(--fr-spacing-3)", space[3]],
  paddingTop: [1.5, "padding-top: var(--fr-spacing-1_5)", space[1.5]],
  paddingBottom: [2, "padding-bottom: var(--fr-spacing-2)", space[2]],
  paddingLeft: [6, "padding-left: var(--fr-spacing-6)", space[6]],
  paddingRight: [3.5, "padding-right: var(--fr-spacing-3_5)", space[3.5]],
  width: ["quarter", "width: 25%", "25%"],
  height: ["ticket", "height: var(--fr-spacing-ticket)", size.ticket],
  aspectRatio: [1, "aspect-ratio: 1", 1],
  minHeight: ["ticket", "min-height: var(--fr-spacing-ticket)", size.ticket],
  maxHeight: [
    "fieldArea",
    "max-height: var(--fr-spacing-field-area)",
    size.fieldArea,
  ],
  minWidth: ["count", "min-width: var(--fr-spacing-count)", size.count],
  maxWidth: ["dialog", "max-width: var(--fr-spacing-dialog)", size.dialog],
  backgroundColor: [
    "event.coral",
    "background-color: var(--fr-color-event-coral)",
    eventTypeColor.coral,
  ],
  borderColor: [
    "lineStrong",
    "border-color: var(--fr-color-line-strong)",
    color.lineStrong,
  ],
  borderWidth: ["hair", "border-width: 1px", StyleSheet.hairlineWidth],
  borderStyle: ["dashed", "border-style: dashed", "dashed"],
  borderTopWidth: ["hair", "border-top-width: 1px", StyleSheet.hairlineWidth],
  borderLeftWidth: ["hair", "border-left-width: 1px", StyleSheet.hairlineWidth],
  borderRightWidth: [
    "hair",
    "border-right-width: 1px",
    StyleSheet.hairlineWidth,
  ],
  borderBottomWidth: [
    "hair",
    "border-bottom-width: 1px",
    StyleSheet.hairlineWidth,
  ],
  borderRadius: [
    "group",
    "border-radius: var(--fr-radius-group)",
    radius.group,
  ],
  borderTopLeftRadius: [
    "control",
    "border-top-left-radius: var(--fr-radius-control)",
    radius.control,
  ],
  borderBottomLeftRadius: [
    "control",
    "border-bottom-left-radius: var(--fr-radius-control)",
    radius.control,
  ],
  borderTopRightRadius: [
    "control",
    "border-top-right-radius: var(--fr-radius-control)",
    radius.control,
  ],
  borderBottomRightRadius: [
    "control",
    "border-bottom-right-radius: var(--fr-radius-control)",
    radius.control,
  ],
  opacity: ["over", "opacity: var(--fr-opacity-over)", opacity.over],
  textAlign: ["center", "text-align: center", "center"],
  textDecorationLine: [
    "line-through",
    "text-decoration-line: line-through",
    "line-through",
  ],
  overflow: ["hidden", "overflow: hidden", "hidden"],
};

describe.each(Object.entries(KEYS))("%s", (key, [value, css, phone]) => {
  const it_ = look({
    name: "probe",
    variants: {},
    parts: { box: { base: { [key]: value } } },
  });

  it("is the same token on both sides", () => {
    expect(cssOf(it_)).toContain(`.ui-probe-box {\n    ${css};\n  }`);
    expect(phoneLook(it_)("box").style).toEqual([{ [key]: phone }]);
  });
});

it("sets one typed line as the words of its role", () => {
  const typed = look({
    name: "typed",
    variants: { size: ["small"] },
    parts: {
      box: {
        base: { typed: "body" },
        when: { size: { small: { typed: "label" } } },
      },
    },
  });
  expect(cssOf(typed)).toContain("font-size: var(--fr-text-body);");
  expect(phoneLook(typed)("box", { size: "small" }).style).toEqual([
    entryText("body"),
    entryText("label"),
  ]);
});

it("shows a field is typed in from the field inside it, too", () => {
  const field = look({
    name: "probe",
    variants: { focus: ["typing"] },
    parts: {
      box: { base: {}, when: { focus: { typing: { opacity: "over" } } } },
    },
  });
  expect(cssOf(field)).toContain(
    ".ui-probe-box:where(.ui-probe-box--focus-typing:focus-within)",
  );
});

it("laps a part over the one before it alike on both sides", () => {
  const lapped = look({
    name: "lapped",
    variants: {},
    parts: { box: { base: { overlap: 1 } } },
  });
  expect(cssOf(lapped)).toContain(
    "margin-left: calc(var(--fr-spacing-1) * -1);",
  );
  expect(phoneLook(lapped)("box").style).toEqual([{ marginLeft: -space[1] }]);
});

it("hangs a part off true by the same turn on both sides", () => {
  const hung = look({
    name: "hung",
    variants: {},
    parts: { box: { base: { tilt: "left" } } },
  });
  expect(cssOf(hung)).toContain("rotate: -1.5deg;");
  expect(phoneLook(hung)("box").style).toEqual([
    { transform: [{ rotate: "-1.5deg" }] },
  ]);
});

it("rings a part clear of it, alike on both sides", () => {
  const ringed = look({
    name: "ringed",
    variants: {},
    parts: { box: { base: { ring: "event.amber" } } },
  });
  expect(cssOf(ringed)).toContain(
    "box-shadow: 0 0 0 2px var(--fr-color-pane), 0 0 0 4px var(--fr-color-event-amber);",
  );
  expect(phoneLook(ringed)("box").style).toEqual([
    {
      outlineStyle: "solid",
      outlineWidth: 2,
      outlineOffset: 2,
      outlineColor: eventTypeColor.amber,
    },
  ]);
});

describe("a mark in a row that is one link", () => {
  const css = (over: Style = {}) =>
    cssOf(
      look({
        name: "mark",
        variants: {},
        parts: {
          frame: { base: { width: "icon" } },
          badge: { base: { ...over, width: "dot" } },
        },
      }),
    );

  // A browser draws what is placed over what isn't, so a placed mark would
  // take the press from the link stretched under the row's words.
  it("is not placed on web, so a press on it is the row's", () => {
    expect(css()).not.toContain("position");
  });

  it("is placed where one of its parts lies over another", () => {
    expect(css({ position: "absolute" })).toContain(
      ".ui-mark-frame {\n    position: relative;",
    );
    expect(css({ position: "absolute" })).toContain("position: absolute;");
  });
});

describe("a line thicker than a hair", () => {
  it.each([
    ["line", 1],
    ["pen", 2],
  ] as const)("is as thick on both: %s", (borderWidth, points) => {
    const it = look({
      name: "edge",
      variants: {},
      parts: { box: { base: { borderWidth } } },
    });
    expect(cssOf(it)).toContain(`border-width: ${points}px`);
    expect(phoneLook(it)("box").style).toEqual([{ borderWidth: points }]);
  });
});

describe("a part in the chapter's color", () => {
  const lit = look({
    name: "lit",
    variants: {},
    parts: { box: { base: { backgroundColor: "accent.onPrimary" } } },
  });

  it("follows the chapter on web, and is the house gold's until a chapter's is given on the phone", () => {
    expect(cssOf(lit)).toContain(
      // Not the root's own variable, which is the house gold in every chapter.
      `background-color: var(--accent-on-primary, ${accent.onPrimary})`,
    );
    expect(phoneLook(lit)("box").style).toEqual([
      { backgroundColor: accent.onPrimary },
    ]);
    expect(
      phoneLook(lit, { ...accent, onPrimary: "#123456" })("box").style,
    ).toEqual([{ backgroundColor: "#123456" }]);
  });
});

/** Its drawing would be gold in every chapter. */
it("no phone drawing reads a look with the chapter's color through phoneLook", () => {
  const sources = import.meta.glob<string>("../*/*.{look.ts,phone.tsx}", {
    eager: true,
    query: "?raw",
    import: "default",
  });
  const inChapterColor = Object.keys(sources).filter(
    (path) => path.endsWith(".look.ts") && /"accent\./.test(sources[path]!),
  );
  expect(inChapterColor).not.toEqual([]);
  for (const path of inChapterColor) {
    const drawing = sources[path.replace(/look\.ts$/, "phone.tsx")];
    // The month grid is web's alone: the phone opens its own calendar.
    if (drawing === undefined) continue;
    expect(drawing, path).toContain("chapterLook(");
    expect(drawing, path).not.toContain("phoneLook(");
  }
});

describe("a part cut from paper", () => {
  const slip = look({
    name: "slip",
    variants: {},
    parts: {
      band: { base: { paper: "coral" } },
      colored: { base: { paper: "ticket.sky" } },
      theirs: { base: { paper: "person.blue" } },
      lying: { base: { shadow: "paper" } },
      lifted: { base: { shadow: "lift.onPage" } },
      edge: { base: { fill: "ticketStub.sky" } },
      line: { base: { stroke: "paper.ink" } },
    },
  });
  const css = cssOf(slip);
  const phone = phoneLook(slip);

  it("is lit from the top, and a ticket or a person's card from its near side, over a flat color the phone can fall back on", () => {
    expect(css).toContain(
      "background-image: var(--fr-background-image-paper-coral)",
    );
    expect(css).toContain(
      "background-image: var(--fr-background-image-paper-ticket-sky)",
    );
    expect(css).toContain(
      "background-image: var(--fr-background-image-paper-person-blue)",
    );
    expect(phone("band").style[0]).toMatchObject({
      backgroundColor: paper.coral,
      experimental_backgroundImage: `linear-gradient(180deg, ${paper.coral}, ${paper.coralEnd})`,
    });
    for (const [part, { near, far }] of [
      ["colored", ticketPaper.sky],
      ["theirs", person.blue],
    ] as const)
      expect(phone(part).style[0]).toMatchObject({
        backgroundColor: near,
        experimental_backgroundImage: `linear-gradient(90deg, ${near}, ${far})`,
      });
  });

  it("casts a shadow", () => {
    expect(css).toContain("box-shadow: var(--fr-shadow-paper)");
    expect(phone("lying").style[0]).toEqual(elevation("paper"));
    // A lifted layer's has the light along its top edge.
    expect(css).toContain("box-shadow: var(--fr-shadow-lift-on-page)");
    expect(phone("lifted").style[0]).toEqual({
      boxShadow: lifted("onPage").boxShadow,
    });
  });

  it("paints a drawing's shapes, which lay out nothing", () => {
    expect(css).toContain(
      ".ui-slip-edge {\n    fill: var(--fr-color-ticket-stub-sky);",
    );
    expect(css).toContain(
      ".ui-slip-line {\n    stroke: var(--fr-color-paper-ink);",
    );
    expect(css.match(/\.ui-slip-edge \{/g)).toHaveLength(1);
    expect(phone("edge").style).toEqual([{ fill: ticketPaper.sky.stub }]);
    expect(phone("line").style).toEqual([{ stroke: paper.ink }]);
  });
});

describe("a part of words", () => {
  const line = look({
    name: "line",
    variants: { state: ["unread"] },
    parts: {
      name: {
        base: { text: "bodyLarge", color: "textMuted" },
        when: { state: { unread: { textWeight: "bold", color: "text" } } },
      },
    },
  });
  const phone = phoneLook(line);

  it("is set in the whole role on both sides", () => {
    expect(cssOf(line)).toContain(
      `.ui-line-name {
    font-size: var(--fr-text-body-large);
    line-height: var(--fr-text-body-large--line-height);
    letter-spacing: var(--fr-text-body-large--letter-spacing);
    font-weight: var(--fr-text-body-large--font-weight);
    color: var(--fr-color-text-muted);
  }`,
    );
    expect(StyleSheet.flatten(phone("name").style)).toEqual({
      ...text("bodyLarge"),
      color: color.textMuted,
    });
  });

  it("changes its weight and nothing else of the role", () => {
    expect(cssOf(line)).toContain(
      `:where(.ui-line-name--state-unread) {
    font-weight: var(--fr-font-weight-bold);
    color: var(--fr-color-text);
  }`,
    );
    expect(
      StyleSheet.flatten(phone("name", { state: "unread" }).style),
    ).toEqual({
      ...text("bodyLarge"),
      fontFamily: font.bold,
      color: color.text,
    });
  });

  it("keeps its weight whichever of the two a style names first", () => {
    const loud = look({
      name: "loud",
      variants: {},
      parts: { name: { base: { textWeight: "bold", text: "body" } } },
    });
    const weights = cssOf(loud).match(/font-weight: .+;/g);
    expect(weights?.at(-1)).toBe("font-weight: var(--fr-font-weight-bold);");
    expect(StyleSheet.flatten(phoneLook(loud)("name").style)).toEqual({
      ...text("body"),
      fontFamily: font.bold,
    });
  });

  it("lays out as words, not as a column", () => {
    expect(cssOf(line)).not.toContain("display: flex");
    // Nor does one whose role is only its options'.
    const sized = look({
      name: "sized",
      variants: { size: ["small", "large"] },
      parts: {
        name: {
          base: { color: "text" },
          when: { size: { small: { text: "meta" }, large: { text: "body" } } },
        },
      },
    });
    expect(cssOf(sized)).not.toContain("display: flex");
  });
});

describe("which style wins", () => {
  const ticket = look({
    name: "ticket",
    variants: { size: ["small"], state: ["used", "off"] },
    parts: {
      stub: {
        base: { width: 1 },
        // Written out of order on purpose: `variants` decides.
        when: { state: { used: { width: 3 } }, size: { small: { width: 2 } } },
      },
    },
  });
  const phone = phoneLook(ticket);
  const web = webLook<typeof ticket>("ticket");

  it("is the last variant listed, over the part's own", () => {
    const style = phone("stub", { size: "small", state: "used" }).style;
    expect(StyleSheet.flatten(style)).toEqual({ width: space[3] });
    const css = cssOf(ticket);
    const at = [
      ".ui-ticket-stub {\n    width",
      ":where(.ui-ticket-stub--size-small)",
      ":where(.ui-ticket-stub--state-used)",
    ].map((selector) => css.indexOf(selector));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("wears a class for each pick, and the caller's place last", () => {
    expect(web("stub", { size: "small", state: "off" }, "fr:mt-2")).toBe(
      "ui-ticket-stub ui-ticket-stub--size-small ui-ticket-stub--state-off fr:mt-2",
    );
  });

  it("gives the same props for the same picks", () => {
    expect(phone("stub", { state: "used" })).toBe(
      phone("stub", { state: "used" }),
    );
  });
});

it("is as tall as a line of a role's words", () => {
  const bar = look({
    name: "bar",
    variants: {},
    parts: { box: { base: { height: "line.pageName" } } },
  });
  expect(cssOf(bar)).toContain(
    "height: var(--fr-text-page-name--line-height);",
  );
  expect(StyleSheet.flatten(phoneLook(bar)("box").style)).toEqual({
    height: text("pageName").lineHeight,
  });
});

it("refuses a value that isn't a token's name", () => {
  look({
    name: "wrong",
    variants: { state: ["used"] },
    parts: {
      box: {
        base: {
          // @ts-expect-error a raw colour
          backgroundColor: "#fff",
          // @ts-expect-error a size no token names
          width: 13,
        },
        when: {
          state: {
            // @ts-expect-error an option the variant doesn't list
            gone: {},
          },
        },
      },
    },
  });
});

describe("a control while it is used", () => {
  const control = look({
    name: "probe",
    variants: {
      hover: ["quiet"],
      lit: ["quiet"],
      press: ["quiet"],
      open: ["quiet"],
    },
    parts: {
      box: {
        base: { backgroundColor: "fillControl" },
        when: {
          hover: { quiet: { backgroundColor: "fillControlHover" } },
          lit: { quiet: { backgroundColor: "fillHover" } },
          press: { quiet: { backgroundColor: "fillControlPressed" } },
          open: { quiet: { backgroundColor: "fillActive" } },
        },
      },
    },
  });
  const css = cssOf(control);

  it("wears each option on web only in the browser's own state", () => {
    const can = ':not(:disabled, [aria-disabled="true"])';
    expect(css).toContain(
      `  @media (hover: hover) {\n    .ui-probe-box:where(.ui-probe-box--hover-quiet:hover${can}) {`,
    );
    // The one row of a list that the arrows or the pointer are on.
    expect(css).toContain(
      '.ui-probe-box:where(.ui-probe-box--lit-quiet:is([data-highlighted], [data-selected="true"])) {',
    );
    expect(css).toContain(
      `.ui-probe-box:where(.ui-probe-box--press-quiet:active${can}) {`,
    );
    expect(css).toContain(
      '.ui-probe-box:where(.ui-probe-box--open-quiet:is([data-state="open"], [aria-pressed="true"])) {',
    );
  });

  it("wears it on the phone when the drawing says so", () => {
    const ui = phoneLook(control);
    expect(StyleSheet.flatten(ui("box", { press: "quiet" }).style)).toEqual({
      backgroundColor: color.fillControlPressed,
    });
  });
});

describe("a box an option dims or clips, on the phone", () => {
  const card = look({
    name: "card",
    variants: { now: ["sending", "bare"] },
    parts: {
      dims: {
        base: { gap: 2 },
        when: { now: { sending: { opacity: "inFlight" } } },
      },
      clips: {
        base: { gap: 2 },
        when: { now: { bare: { overflow: "hidden" } } },
      },
      pads: { base: { gap: 2 }, when: { now: { sending: { paddingTop: 2 } } } },
      always: { base: { overflow: "hidden" } },
      words: {
        base: { text: "body" },
        when: { now: { sending: { opacity: "inFlight" } } },
      },
    },
  });
  const ui = phoneLook(card);

  it("keeps its own native view with the option on and off (#7504)", () => {
    for (const part of ["dims", "clips"] as const) {
      expect(ui(part)).toHaveProperty("collapsable", false);
      expect(ui(part, { now: "sending" })).toHaveProperty("collapsable", false);
    }
  });

  it("is the only part told to", () => {
    for (const part of ["pads", "always", "words"] as const) {
      expect(ui(part, { now: "sending" })).not.toHaveProperty("collapsable");
    }
  });
});
