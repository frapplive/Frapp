import { StyleSheet } from "react-native";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { editBadgeLook } from "./edit-badge.look";
import { EditBadge as PhoneBadge } from "./edit-badge.phone";
import { editBadgeStates } from "./edit-badge.states";
import { EditBadge as WebBadge } from "./edit-badge.web";

/** How far it hangs over the bottom right corner, on each app. */
const HANGS = {
  accent: { classes: ["fr:right-0", "fr:bottom-0"], by: 0 },
  paper: { classes: ["fr:-right-1.5", "fr:-bottom-1.5"], by: -6 },
};
const ui = phoneLook(editBadgeLook);

describe.each(Object.entries(editBadgeStates))("%s", (_, state) => {
  it("looks alike on both, and is a pencil a screen reader never hears", () => {
    const web = draw(WebBadge, state);
    const phone = draw(PhoneBadge, state);
    const { onWeb, onPhone } = drawnAlike(editBadgeLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(web.findAllByType("path").length).toBeGreaterThan(0);
    expect(web.findByType("span").props["aria-hidden"]).toBe("true");
  });

  it("sits on the bottom right corner, its pencil in its own ink", () => {
    const { classes, by } = HANGS[state.as];
    const worn = draw(WebBadge, state).findByType("span").props.className;
    expect(String(worn).split(" ")).toEqual(expect.arrayContaining(classes));

    const phone = draw(PhoneBadge, state);
    const [frame] = phone.findAll(
      ({ props }) => props.testID === "edit-badge.frame",
    );
    expect(StyleSheet.flatten(frame!.props.style)).toMatchObject({
      right: by,
      bottom: by,
    });
    expect(phone.findByType(Symbol).props.tint).toBe(
      colorsOf(ui("frame", state)).color,
    );
  });
});
