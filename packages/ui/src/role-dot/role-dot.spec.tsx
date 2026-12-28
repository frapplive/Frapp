import { expect, it } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { roleDotLook } from "./role-dot.look";
import { RoleDot as PhoneDot } from "./role-dot.phone";
import { roleDotStates } from "./role-dot.states";
import { RoleDot as WebDot } from "./role-dot.web";

it.each(Object.entries(roleDotStates))("draws %s alike", (_, state) => {
  const { onWeb, onPhone } = drawnAlike(
    roleDotLook,
    draw(WebDot, state),
    draw(PhoneDot, state),
  );
  expect(onWeb).toEqual(onPhone);
});
