import { describe, expect, it } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { releaseLineLook } from "./release-line.look";
import { releaseLineDrawn } from "./release-line.model";
import { ReleaseLine as PhoneLine } from "./release-line.phone";
import { releaseLineStates } from "./release-line.states";
import { ReleaseLine as WebLine } from "./release-line.web";

describe.each(Object.entries(releaseLineStates))("%s", (_, state) => {
  it("looks alike on both, and says when it is new", () => {
    const { where } = releaseLineDrawn(state);
    const web = draw(WebLine, state);
    const phone = draw(PhoneLine, state);
    const { onWeb, onPhone } = drawnAlike(releaseLineLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(said(phone)).toBe(`${where}${state.change.line}`);
    const read = JSON.stringify([
      said(web),
      phone.findByProps({ accessible: true }).props.accessibilityLabel,
    ]);
    expect(read.match(/New: /g) ?? []).toHaveLength(state.fresh ? 2 : 0);
  });
});
