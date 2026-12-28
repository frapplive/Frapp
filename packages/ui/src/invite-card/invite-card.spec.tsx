import { StyleSheet } from "react-native";
import { expect, it } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { inviteCardLook } from "./invite-card.look";
import { InviteCard as PhoneCard } from "./invite-card.phone";
import { inviteCardStates } from "./invite-card.states";
import { InviteCard as WebCard } from "./invite-card.web";

const state = inviteCardStates["from its founder"]!;

it("looks alike on both, and says who asks and where it leads", () => {
  const web = draw(WebCard, state);
  const phone = draw(PhoneCard, state);
  const { onWeb, onPhone } = drawnAlike(inviteCardLook, web, phone);
  expect(onWeb).toEqual(onPhone);
  const said = [state.house.letters[0]!.text, state.invited, state.site];
  expect(words(web)).toEqual(said);
  expect(words(phone)).toEqual(said);
});

it("lays the chapter's color under the picture and its letters over it", () => {
  const { house } = state;
  const [painted, lettered] = [house.paint[0]!, house.letters[0]!];
  const web = draw(WebCard, state)
    .findByProps({ "aria-hidden": "true" })
    .children.map((child) => (typeof child === "string" ? {} : child.props));
  expect(web.map(({ style }) => style)).toEqual([
    { ...painted.box, backgroundColor: painted.colour },
    { width: house.width, height: house.height },
    {
      ...lettered.box,
      color: lettered.colour,
      fontSize: lettered.box.height,
    },
  ]);
  const flag = draw(PhoneCard, state).findAll(
    ({ props }) => props.allowFontScaling === false,
  )[0]!;
  expect(StyleSheet.flatten(flag.props.style)).toMatchObject({
    ...lettered.box,
    color: lettered.colour,
    lineHeight: lettered.box.height,
  });
});
