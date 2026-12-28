import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { messageNoticeLook } from "./message-notice.look";
import { MessageNotice as PhoneNotice } from "./message-notice.phone";
import { messageNoticeStates } from "./message-notice.states";
import { MessageNotice as WebNotice } from "./message-notice.web";

vi.mock("next/link", () => ({ default: "a" }));

describe.each(Object.entries(messageNoticeStates))(
  "%s",
  (_, { props, draws }) => {
    it("looks and reads alike on both", () => {
      const web = draw(WebNotice, props);
      const phone = draw(PhoneNotice, props);
      const { onWeb, onPhone } = drawnAlike(messageNoticeLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      expect(onWeb.map(([part]) => part)).toEqual(draws);
      expect(said(web)).toBe(said(phone));
    });
  },
);

it("goes where it says, and away at its X", () => {
  vi.stubGlobal("window", globalThis);
  const go = vi.fn();
  const gone = vi.fn();
  const props = {
    says: "Dues are due",
    goes: { label: "Jump", onPress: go },
    dismiss: { label: "Dismiss", onPress: gone },
  };
  const web = draw(WebNotice, props).findAllByType("button");
  const phone = draw(PhoneNotice, props).findAllByType(Pressable);
  act(() => {
    web.forEach((at) => at.props.onClick({}));
    phone.forEach((at) => at.props.onPress({}));
  });
  expect(go).toHaveBeenCalledTimes(2);
  expect(gone).toHaveBeenCalledTimes(2);
});
