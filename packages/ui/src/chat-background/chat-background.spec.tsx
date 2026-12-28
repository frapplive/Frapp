import type { ReactTestInstance } from "react-test-renderer";
import {
  CHAT_BACKGROUND_PHOTO_BLUR_PX,
  CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
} from "@repo/chat-core/chat-backgrounds";
import { describe, expect, it } from "vitest";
import { draw } from "../../testing/parts";
import { ChatBackground as PhoneBackground } from "./chat-background.phone";
import {
  chatBackgroundStates,
  photoBackground,
} from "./chat-background.states";
import { ChatBackground as WebBackground } from "./chat-background.web";

const PHOTO = photoBackground("https://example.test/house.jpg");

const webImage = (web: ReactTestInstance) =>
  String(
    web.findByProps({ "aria-hidden": "true" }).props.style.backgroundImage,
  );
const snowOnWeb = (web: ReactTestInstance) =>
  web.findAllByProps({ "data-slot": "chat-background-snowfall" });
const snowOnPhone = (phone: ReactTestInstance) =>
  phone.findAll(
    (node) =>
      (node.type as unknown) === "Animated.View" &&
      node.props.testID === "chat-background-snowfall",
  );

describe.each(Object.entries(chatBackgroundStates))("%s", (_, background) => {
  if (background.kind !== "paint") throw new Error("Every one is a paint.");
  const web = () => draw(WebBackground, { background });
  const phone = () => draw(PhoneBackground, { background });

  it("is the same paint on both, and takes no press", () => {
    const onWeb = web().findByProps({
      "data-chat-background": background.key,
    });
    expect(onWeb.props.className).toContain("fr:pointer-events-none");
    const [onPhone] = phone().findAllByProps({
      testID: `chat-background-${background.key}`,
    });
    expect(onPhone?.props.pointerEvents).toBe("none");
  });

  it("writes the chapter's letters on Letters alone, once they are known", () => {
    const written = background.key === "letters" && background.letters !== "";
    expect(
      webImage(web()).includes(
        encodeURIComponent(`>${background.letters}</text>`),
      ),
    ).toBe(written);
    const marks = phone().findAll(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.props.children === background.letters,
    );
    expect(marks.length > 0).toBe(written);
  });

  it("snows in the season alone", () => {
    const snows = background.key === "holiday" || background.key === "hanukkah";
    expect(snowOnWeb(web())).toHaveLength(snows ? 1 : 0);
    expect(snowOnPhone(phone())).toHaveLength(snows ? 1 : 0);
  });
});

it("draws nothing for plain", () => {
  for (const Background of [WebBackground, PhoneBackground])
    expect(draw(Background, { background: null }).children).toEqual([]);
});

it("blurs a photo under the same scrim on both", () => {
  const web = draw(WebBackground, { background: PHOTO });
  const image = web.findByProps({ "data-slot": "chat-background-image" });
  expect(image.props.style).toEqual({
    backgroundImage: 'url("https://example.test/house.jpg")',
    filter: `blur(${CHAT_BACKGROUND_PHOTO_BLUR_PX}px)`,
  });
  const scrim = web.findByProps({ "data-slot": "chat-background-scrim" });
  expect(scrim.props.style.opacity).toBe(CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA);

  const phone = draw(PhoneBackground, { background: PHOTO });
  const picture = phone.findByType("ExpoImage" as never);
  expect(picture.props).toMatchObject({
    source: { uri: "https://example.test/house.jpg" },
    blurRadius: CHAT_BACKGROUND_PHOTO_BLUR_PX,
  });
});
