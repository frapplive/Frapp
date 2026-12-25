import {
  color,
  eventTypeColor,
  font,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { StyleSheet } from "react-native";
import { describe, expect, it } from "vitest";
import { look, type Style } from "./look";
import { phoneLook } from "./phone";
import { webLook } from "./web";
import { cssOf } from "./web-css";

/** Every key a box can set: what it becomes on web, and on the phone. */
const KEYS: {
  [K in Exclude<keyof Style, "text" | "textWeight" | "color">]-?: [
    value: NonNullable<Style[K]>,
    css: string,
    phone: unknown,
  ];
} = {
  position: ["absolute", "position: absolute", "absolute"],
  top: [3, "top: var(--fr-spacing-3)", space[3]],
  bottom: [3, "bottom: var(--fr-spacing-3)", space[3]],
  left: [2, "left: var(--fr-spacing-2)", space[2]],
  marginTop: [1.5, "margin-top: var(--fr-spacing-1_5)", space[1.5]],
  paddingVertical: [3, "padding-block: var(--fr-spacing-3)", space[3]],
  paddingLeft: [6, "padding-left: var(--fr-spacing-6)", space[6]],
  paddingRight: [3.5, "padding-right: var(--fr-spacing-3_5)", space[3.5]],
  width: ["full", "width: 100%", "100%"],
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
  borderRadius: [
    "group",
    "border-radius: var(--fr-radius-group)",
    radius.group,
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
