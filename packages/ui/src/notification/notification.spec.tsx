import { color } from "@repo/theme/tokens";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { notificationLook } from "./notification.look";
import { Notification as PhoneOne } from "./notification.phone";
import { notificationStates } from "./notification.states";
import { Notification as WebOne } from "./notification.web";

const CREST = "/crest.png";
const onPress = vi.fn();

describe.each(Object.entries(notificationStates))("%s", (_, item) => {
  it("looks alike on both, but for the room a finger needs", () => {
    const web = draw(WebOne, { item, crest: CREST, onPress });
    const phone = draw(PhoneOne, { item, crest: CREST, onPress });
    const { onWeb, onPhone } = drawnAlike(
      notificationLook,
      web,
      phone,
      undefined,
      { by: "touch", read: item.unread ? "no" : "yes" },
    );
    expect(onWeb).toEqual(onPhone);
    expect(said(phone)).toContain(item.title.split(" ").at(-1));
  });

  it("is a press where it does something, and says all of itself", () => {
    onPress.mockClear();
    draw(WebOne, { item, crest: CREST, onPress })
      .findByProps({ "aria-label": item.label })
      .props.onClick();
    const press = draw(PhoneOne, { item, crest: CREST, onPress }).findByType(
      Pressable,
    );
    expect(press.props.accessibilityLabel).toBe(item.label);
    press.props.onPress();
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it("is only read where it does nothing", () => {
    const web = draw(WebOne, { item, crest: CREST });
    expect(web.findAllByType("button")).toHaveLength(0);
    expect(said(web)).toContain(item.label);
    const press = draw(PhoneOne, { item, crest: CREST }).findByType(Pressable);
    expect(press.props.disabled).toBe(true);
    expect(press.props.accessibilityRole).toBe("text");
  });
});

it("is white and bold in the phone's list until it is read", () => {
  const title = (state: string) =>
    styleOnPhone(
      notificationLook,
      draw(PhoneOne, { item: notificationStates[state]!, crest: CREST }),
      "title",
    );
  expect(title("unread").color).toBe(color.text);
  expect(title("read").color).toBe(color.textMuted);
  expect(title("read").fontFamily).not.toBe(title("unread").fontFamily);
});
