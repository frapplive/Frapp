import { Text } from "react-native";
import { expect, it } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { linkPictureLook } from "./link-picture.look";
import { LinkPicture as PhonePicture } from "./link-picture.phone";
import { linkPictureStates } from "./link-picture.states";
import { LinkPicture as WebPicture } from "./link-picture.web";

it.each(Object.entries(linkPictureStates))(
  "%s looks alike on both",
  (_, { src }) => {
    const web = draw(WebPicture, { src, mark: "m" });
    const phone = draw(PhonePicture, { src, mark: <Text>m</Text> });
    const { onWeb, onPhone } = drawnAlike(linkPictureLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    // The mark only where there is no picture, not even one on its way.
    const mark = src === undefined ? "m" : "";
    expect(said(web)).toBe(mark);
    expect(said(phone)).toBe(mark);
    expect(web.findAllByType("img").map(({ props }) => props.src)).toEqual(
      src ? [src] : [],
    );
    expect(
      phone
        .findAllByType("ExpoImage" as never)
        .map(({ props }) => props.source),
    ).toEqual(src ? [{ uri: src }] : []);
  },
);
