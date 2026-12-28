import { Text } from "react-native";
import { expect, it } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { photoSquareLook } from "./photo-square.look";
import { PhotoSquare as PhoneSquare } from "./photo-square.phone";
import { photoSquareStates } from "./photo-square.states";
import { PhotoSquare as WebSquare } from "./photo-square.web";

it.each(Object.entries(photoSquareStates))(
  "%s looks alike on both, with what is drawn over it last",
  (_, state) => {
    const web = draw(WebSquare, {
      ...state,
      picture: <i>photo</i>,
      children: <b>picked</b>,
    });
    const phone = draw(PhoneSquare, {
      ...state,
      picture: <Text>photo</Text>,
      children: <Text>picked</Text>,
    });
    const { onWeb, onPhone } = drawnAlike(photoSquareLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect([said(web), said(phone)]).toEqual(["photopicked", "photopicked"]);
    expect(phone.findAllByType(PhoneSymbol)).toEqual([]);
  },
);

it("holds the place of an album with nothing in it", () => {
  const web = draw(WebSquare, { picture: null }).findByType(WebSymbol);
  const phone = draw(PhoneSquare, { picture: null }).findByType(PhoneSymbol);
  expect([web.props.name, phone.props.name]).toEqual(["photo", "photo"]);
});
