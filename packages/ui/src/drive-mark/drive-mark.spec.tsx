import { describe, expect, it } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { driveMarkLook } from "./drive-mark.look";
import { DriveMark as PhoneMark } from "./drive-mark.phone";
import { driveMarkStates } from "./drive-mark.states";
import { DriveMark as WebMark } from "./drive-mark.web";

describe.each(Object.entries(driveMarkStates))("%s", (_, state) => {
  it("is the same mark on both, but for how its gap is made", () => {
    const web = draw(WebMark, state);
    const phone = draw(PhoneMark, state);
    const { onWeb, onPhone } = drawnAlike(
      driveMarkLook,
      web,
      phone,
      undefined,
      {
        by: "touch",
      },
    );
    expect(onWeb).toEqual(onPhone.filter(([part]) => part !== "gap"));
    expect(onPhone.map(([part]) => part)).toContain("gap");
    expect(web.findAll(({ props }) => !!props.style?.maskImage)).toHaveLength(
      1,
    );
    const lines = (root: typeof web) =>
      root
        .findAll(({ type, props }) => typeof type === "string" && !!props.d)
        .map(({ props }) => props.d);
    expect(lines(web)).toEqual(lines(phone));
  });
});

it("says each state by its shape as well as its color", () => {
  const signs = Object.values(driveMarkStates).map(
    (state) => draw(WebMark, state).findAllByType("path").at(-1)!.props.d,
  );
  expect(new Set(signs).size).toBe(signs.length);
});
