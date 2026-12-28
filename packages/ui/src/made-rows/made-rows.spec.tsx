import { expect, it, vi } from "vitest";
import { draw, drawnAlike, partsOnWeb, words } from "../../testing/parts";
import { glyphLook } from "../glyph/glyph.look";
import { madeRowsLook } from "./made-rows.look";
import { MadeRows as PhoneRows } from "./made-rows.phone";
import { madeRowsStates } from "./made-rows.states";
import { MadeRows as WebRows } from "./made-rows.web";

// The phone's own voice, which there is none of here.
const say = vi.hoisted(() => vi.fn());
vi.mock("../says/says.phone", () => ({ useSays: say }));

it.each(Object.entries(madeRowsStates))(
  "%s: looks alike on both, and says each row whole",
  (_, state) => {
    const web = draw(WebRows, state);
    const phone = draw(PhoneRows, state);
    const { onWeb, onPhone } = drawnAlike(madeRowsLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(words(phone)).toEqual(state.rows.map((row) => row.words));
    for (const { spoken } of state.rows) {
      expect(words(web)).toContain(spoken);
      expect(
        phone.findAllByProps({ accessibilityLabel: spoken }).length,
      ).toBeGreaterThan(0);
    }
    const done = state.rows.filter((row) => row.state === "done").length;
    const ticks = partsOnWeb(glyphLook, web).filter((part) => part === "pen");
    expect(ticks).toHaveLength(done);
  },
);

it("stands at the words' side beside the house, and under it in the middle", () => {
  const list = (beside?: boolean) =>
    draw(WebRows, { rows: [], beside }).findByType("ul").props.className;
  expect(list()).not.toContain("--at-beside");
  expect(list(true)).toContain("--at-beside");
});

it("says each row on the phone as it changes", () => {
  say.mockClear();
  const { rows } = madeRowsStates["on its way"]!;
  draw(PhoneRows, { rows });
  expect(say.mock.calls).toEqual(rows.map(({ spoken }) => [spoken]));
});
