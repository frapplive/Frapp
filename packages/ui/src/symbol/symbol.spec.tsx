import { color, size } from "@repo/theme/phone";
import { SYMBOL_PATHS } from "@repo/theme/symbol-paths";
import { SYMBOLS } from "@repo/theme/symbols";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import type { SymbolName, SymbolProps } from "./symbol.model";
import { symbolLook } from "./symbol.look";
import { Symbol as PhoneSymbol } from "./symbol.phone";
import { SYMBOL_STATES } from "./symbol.states";
import { Symbol as WebSymbol } from "./symbol.web";

describe.each(SYMBOL_STATES)("$state", ({ props, across }) => {
  it("is one line, the same on both, as large as its step", () => {
    const web = draw(WebSymbol, props);
    const phone = draw(PhoneSymbol, props);
    expect(partsOnWeb(symbolLook, web)).toEqual(["frame"]);
    expect(partsOnPhone(symbolLook, phone)).toEqual(["frame"]);
    expect(web.findByType("svg").props.className).toContain(
      `ui-symbol-frame--size-${props.size}`,
    );
    expect(styleOnPhone(symbolLook, phone, "frame")).toMatchObject({
      width: size[across],
      height: size[across],
    });
    const line = web.findByType("path").props.d as string;
    expect(line).toMatch(/^M/);
    expect(phone.findByType("Path" as never).props.d).toBe(line);
  });
});

it("draws what each name means, as a line in the color it is given", () => {
  for (const [name, icon] of Object.entries(SYMBOLS)) {
    const props = { name: name as SymbolName };
    const web = draw(WebSymbol, { ...props, className: "fr:text-ok" });
    expect(web.findByType("path").props.d, name).toBe(SYMBOL_PATHS[icon]);
    expect(web.findByType("svg").props, name).toMatchObject({
      stroke: "currentColor",
      strokeWidth: 2,
      className: "ui-symbol-frame fr:text-ok",
    });
    const phone = draw(PhoneSymbol, { ...props, tint: color.ok });
    expect(phone.findByType("Path" as never).props, name).toMatchObject({
      d: SYMBOL_PATHS[icon],
      stroke: color.ok,
      strokeWidth: 2,
    });
  }
});

it("fills a kept favorite, and an answer given, in its color", () => {
  const phone = (props: SymbolProps) =>
    draw(PhoneSymbol, { ...props, tint: color.ok }).findByType("Path" as never)
      .props.fill as string;
  const web = (props: SymbolProps) =>
    draw(WebSymbol, props).findByType("svg").props.fill as string;
  for (const props of [
    { name: "starred" },
    { name: "thumbsUp", filled: true },
  ] as const) {
    expect(phone(props)).toBe(color.ok);
    expect(web(props)).toBe("currentColor");
  }
  expect(phone({ name: "star" })).toBe("none");
  expect(web({ name: "star" })).toBe("none");
});

it("is as large as the control around it says, on web", () => {
  expect(
    draw(WebSymbol, { name: "close" }).findByType("svg").props.className,
  ).toBe("ui-symbol-frame");
});
