import { size } from "@repo/theme/phone";
import { Text } from "react-native";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { AtInset } from "../edge/edge.phone";
import { saidCardLook } from "./said-card.look";
import { SaidCard as PhoneCard } from "./said-card.phone";
import { saidCardStates } from "./said-card.states";
import { SaidCard as WebCard } from "./said-card.web";

describe.each(Object.entries(saidCardStates))("%s", (_, state) => {
  it("says the same on both, on each app's own surface", () => {
    const web = draw(WebCard, { ...state, children: <b>Edit</b> });
    const phone = draw(PhoneCard, { ...state, children: <Text>Edit</Text> });
    const { onWeb, onPhone } = drawnAlike(saidCardLook, web, phone, undefined, {
      by: "touch",
    });
    expect(onWeb).toEqual(onPhone);
    const quoted = state.quote ? `“${state.quote}”` : "";
    expect(said(web)).toBe(
      `${state.title}${quoted}${state.meta ?? ""}${state.detail ?? ""}Edit`,
    );
    expect(said(phone)).toBe(said(web));
    expect(web.findByType("section").props["aria-label"]).toBe(state.title);
    expect(
      phone.findAllByProps({ accessibilityLabel: state.title }).length,
    ).toBeGreaterThan(0);
  });
});

it("stands at the phone's inset, once", () => {
  const card = <PhoneCard title="Your excuse" quote="I have an exam." />;
  const within = (drawn: ReturnType<typeof draw>) =>
    styleOnPhone(saidCardLook, drawn, "frame").marginHorizontal;
  expect(within(draw(() => card, {}))).toBe(size.screenInset);
  expect(within(draw(AtInset, { children: card }))).toBe(0);
});
