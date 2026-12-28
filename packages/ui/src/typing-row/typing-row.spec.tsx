import { describe, expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { typingRowLook } from "./typing-row.look";
import { TypingRow as PhoneRow } from "./typing-row.phone";
import { typingRowStates } from "./typing-row.states";
import { TypingRow as WebRow } from "./typing-row.web";

describe.each(Object.entries(typingRowStates))("%s", (_, { props, draws }) => {
  it("looks and reads alike on both", () => {
    const web = draw(WebRow, props);
    const phone = draw(PhoneRow, props);
    const { onWeb, onPhone } = drawnAlike(typingRowLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(onWeb.map(([part]) => part)).toEqual(draws);
    const heard = words(web).filter((said) => said !== props.line?.spoken);
    expect(heard).toEqual(words(phone));
  });
});

it("tells a screen reader who, and stays for it to hear them stop", () => {
  const { props } = typingRowStates["two of them"]!;
  const row = draw(PhoneRow, props).findAll(
    (at) => at.props.accessibilityLiveRegion === "polite",
  )[0]!;
  expect(row.props.accessibilityLabel).toBe("Jordan and Maya are typing");
  const web = draw(WebRow, typingRowStates.nobody!.props);
  expect(web.findByProps({ "aria-live": "polite" })).toBeTruthy();
});
