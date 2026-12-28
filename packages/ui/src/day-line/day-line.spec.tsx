import { describe, expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { dayLineLook } from "./day-line.look";
import * as phone from "./day-line.phone";
import { dayLineStates } from "./day-line.states";
import * as web from "./day-line.web";

describe.each(Object.entries(dayLineStates))("%s", (_, label) => {
  it.each(["DayLine", "DayFloat"] as const)("%s is alike on both", (it) => {
    const onTheWeb = draw(web[it], { label });
    const onThePhone = draw(phone[it], { label });
    const { onWeb, onPhone } = drawnAlike(dayLineLook, onTheWeb, onThePhone);
    expect(onWeb).toEqual(onPhone);
    expect(words(onTheWeb)).toEqual([label]);
    expect(words(onThePhone)).toEqual([label]);
  });
});

it("draws and says where what is new starts alike on both", () => {
  const onTheWeb = draw(web.NewLine, {});
  const onThePhone = draw(phone.NewLine, {});
  const { onWeb, onPhone } = drawnAlike(dayLineLook, onTheWeb, onThePhone);
  expect(onWeb).toEqual(onPhone);
  expect(words(onTheWeb)).toEqual(words(onThePhone));
  const said = onTheWeb.findByProps({ role: "separator" }).props["aria-label"];
  expect(
    onThePhone.findAll((at) => at.props.accessibilityLabel === said),
  ).not.toHaveLength(0);
});
