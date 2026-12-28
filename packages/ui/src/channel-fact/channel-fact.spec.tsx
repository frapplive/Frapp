import { View } from "react-native";
import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { channelFactLook } from "./channel-fact.look";
import { ChannelFact as PhoneRow } from "./channel-fact.phone";
import { channelFactStates } from "./channel-fact.states";
import { ChannelFact as WebRow } from "./channel-fact.web";

describe.each(Object.entries(channelFactStates))("%s", (_, state) => {
  it("says the same on both", () => {
    const web = draw(WebRow, state);
    const phone = draw(PhoneRow, state);
    expect(words(web)).toEqual(words(phone));
    expect(partsOnWeb(channelFactLook, web)).toEqual(
      expect.arrayContaining(partsOnPhone(channelFactLook, phone)),
    );
  });
});

it("is heard as one line where it only reads", () => {
  const label = (props: Parameters<typeof PhoneRow>[0]) =>
    draw(PhoneRow, props).findAllByType(View)[0]!.props.accessibilityLabel;
  expect(label(channelFactStates["an answer in words"]!)).toBe(
    "Description, Plans for the week",
  );
  expect(label({ label: "Posts", spoken: "Everyone" })).toBe("Posts, Everyone");
  expect(label(channelFactStates["answered by a control"]!)).toBeUndefined();
});
