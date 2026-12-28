import { opacity } from "@repo/theme/phone";
import { expect, it } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { audienceLineLook } from "./audience-line.look";
import { AudienceLine as PhoneLine } from "./audience-line.phone";
import { audienceLineStates } from "./audience-line.states";
import { AudienceLine as WebLine } from "./audience-line.web";

it.each(Object.entries(audienceLineStates))(
  "%s looks alike on both, and is said as it comes",
  (_, state) => {
    const web = draw(WebLine, state);
    const phone = draw(PhoneLine, state);
    const { onWeb, onPhone } = drawnAlike(audienceLineLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect([said(web), said(phone)]).toEqual([state.children, state.children]);
    const locks = state.lock === false ? 0 : 1;
    expect(web.findAllByType(WebSymbol)).toHaveLength(locks);
    expect(phone.findAllByType(PhoneSymbol)).toHaveLength(locks);
    expect(web.findAllByProps({ role: "status" })).not.toEqual([]);
    expect(
      phone.findAllByProps({ accessibilityLiveRegion: "polite" }),
    ).not.toEqual([]);
  },
);

it("keeps its room before it says anything, unseen and unread", () => {
  const line = draw(PhoneLine, { unsaid: true, children: "Only officers" });
  expect(styleOnPhone(audienceLineLook, line, "line").opacity).toBe(
    opacity.hidden,
  );
  expect(
    line.findAllByProps({ accessibilityElementsHidden: true }),
  ).not.toEqual([]);
});
