import { createElement } from "react";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { HoverWords } from "../hover-word/hover-word.web";
import { AboutMark as PhoneMark } from "../word-mark/word-mark.phone";
import { AboutMark as WebMark } from "../word-mark/word-mark.web";
import { factLook } from "./fact.look";
import { factSaid } from "./fact.model";
import {
  Fact as PhoneFact,
  FactBars as PhoneBars,
  FactRow as PhoneRow,
} from "./fact.phone";
import { factStates } from "./fact.states";
import {
  Fact as WebFact,
  FactBars as WebBars,
  FactRow as WebRow,
} from "./fact.web";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("../haptics/haptics.phone", () => ({ commitHaptic: vi.fn() }));
vi.mock("../copy-button/copy-button.web", () => ({ CopyButton: () => null }));
vi.mock("../row/row.phone", () => ({ RowArrow: () => null }));
vi.mock("../row/row.web", () => ({ RowArrow: () => null }));
vi.stubGlobal("window", globalThis);

describe.each(Object.entries(factStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(factLook, draw(WebFact, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(factLook, draw(PhoneFact, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    const said = (Fact: typeof WebFact) =>
      words(draw(Fact, props)).join("").replace("\u200b", "");
    expect(said(PhoneFact)).toBe(said(WebFact));
  });
});

it("breaks an address before its @, but never in words that can be copied", () => {
  const email = factStates["an email, on a card"]!.props;
  const said = (selectable: boolean) =>
    words(draw(PhoneFact, { ...email, selectable }));
  expect(said(false)).toContain("sam\u200b@example.com");
  expect(said(true)).toContain("sam@example.com");
});

describe("a fact and its press", () => {
  const fact = { label: "Phone", value: "(518) 555-0142" };

  it("says the fact and what is beside it, and does what it does", () => {
    const said = { ...fact, word: "3rd of 47", onPress: vi.fn() };
    const web = draw(HoverWords, {
      children: createElement(WebRow, said),
    }).findByType("button");
    const phone = draw(PhoneRow, said).findByType(Pressable);
    expect(web.props["aria-label"]).toBe("Phone: (518) 555-0142, 3rd of 47");
    expect(phone.props.accessibilityLabel).toBe(
      "Phone, (518) 555-0142, 3rd of 47",
    );
    web.props.onClick();
    phone.props.onPress();
    expect(said.onPress).toHaveBeenCalledTimes(2);
  });

  it("reads Add where there is nothing yet, on both", () => {
    const missing = { label: "Phone", value: null, onPress: vi.fn() };
    const web = draw(WebRow, missing);
    const phone = draw(PhoneRow, missing);
    expect(words(web)).toContain(factSaid(null));
    expect(web.findByType(WebFact).props.is).toBe("missing");
    expect(phone.findByType(PhoneFact).props.is).toBe("missing");
  });

  it("is only read with nothing to press, and a link where it has one", () => {
    expect(draw(WebRow, fact).findAllByType("button")).toHaveLength(0);
    expect(draw(PhoneRow, fact).findAllByType(Pressable)).toHaveLength(0);
    const href = "mailto:sam@example.edu";
    expect(draw(WebRow, { ...fact, href }).findByType("a").props.href).toBe(
      href,
    );
  });

  it("marks who can't see it, in the same symbol and word on both", () => {
    const mark = { symbol: "hidden", word: "Only officers see this" } as const;
    const marks = (root: ReturnType<typeof draw>, of: typeof WebMark) =>
      root.findAllByType(of).map(({ props }) => [props.mark, props.word]);
    const web = draw(HoverWords, {
      children: createElement(WebRow, { ...fact, mark }),
    });
    expect(marks(web, WebMark)).toEqual([["hidden", mark.word]]);
    expect(
      marks(draw(PhoneRow, { ...fact, mark }), PhoneMark as typeof WebMark),
    ).toEqual([["hidden", mark.word]]);
  });
});

it("loads in the rows the facts will stand in", () => {
  const { onWeb, onPhone } = drawnAlike(
    factLook,
    draw(WebBars, {}),
    draw(PhoneBars, {}),
  );
  expect(onWeb).toEqual(onPhone);
  const fact = { label: "Pledge class", value: "Fall 2025" };
  const real = drawnAlike(factLook, draw(WebFact, fact), draw(PhoneFact, fact));
  const row = real.onPhone.filter(([part]) => part === "frame");
  expect(onPhone).toEqual([...row, ...row, ...row]);
});
